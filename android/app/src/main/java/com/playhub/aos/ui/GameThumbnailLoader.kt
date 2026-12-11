package com.playhub.aos.ui

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.os.Handler
import android.os.Looper
import android.util.LruCache
import android.widget.ImageView
import org.w3c.dom.Element
import org.w3c.dom.Node
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.lang.ref.WeakReference
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import javax.xml.parsers.DocumentBuilderFactory
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Zero-dependency game cover thumbnail loader for PlayHub Android.
 *
 * Features:
 * - L1 in-memory LRU cache (8–24 MiB) + L2 disk cache (`cacheDir/game_thumbs`, 40 MiB cap, 7d TTL)
 * - In-flight request deduplication (same game shown in multiple Home carousels fetches only once)
 * - Native raster decoding (PNG/JPG/WebP) with power-of-2 downsampling (`inSampleSize`)
 * - Pure-Android lightweight SVG rasterizer (`MiniSvgParser` + Canvas) for Forge Godot `cover.svg` assets
 * - Stale-view tag guard so recycled/rebuilt ImageViews never render mismatched artwork
 */
class GameThumbnailLoader(context: Context) {

    private val appContext = context.applicationContext
    private val cacheDir = File(appContext.cacheDir, "game_thumbs").apply { mkdirs() }
    private val mainHandler = Handler(Looper.getMainLooper())
    private val workerPool = Executors.newFixedThreadPool(4)

    private val maxMemKb = ((Runtime.getRuntime().maxMemory() / 1024L) / 8L).toInt().coerceIn(8 * 1024, 24 * 1024)
    private val memoryCache = object : LruCache<String, Bitmap>(maxMemKb) {
        override fun sizeOf(key: String, value: Bitmap): Int = max(1, value.byteCount / 1024)
    }

    private data class PendingTarget(
        val viewRef: WeakReference<ImageView>,
        val onLoaded: ((Boolean) -> Unit)?
    )

    private val inFlightLock = Any()
    private val inFlight = HashMap<String, MutableList<PendingTarget>>()
    private val failedTimestamps = ConcurrentHashMap<String, Long>()

    fun load(
        url: String?,
        imageView: ImageView,
        reqWidthPx: Int,
        reqHeightPx: Int,
        onLoaded: ((Boolean) -> Unit)? = null
    ) {
        val cleanUrl = url?.trim().orEmpty()
        if (cleanUrl.isEmpty() || (!cleanUrl.startsWith("http://") && !cleanUrl.startsWith("https://"))) {
            imageView.tag = null
            imageView.setImageDrawable(null)
            onLoaded?.invoke(false)
            return
        }

        val targetW = reqWidthPx.coerceIn(120, 1080)
        val targetH = reqHeightPx.coerceIn(80, 720)
        val cacheKey = "$cleanUrl|${targetW}x${targetH}"
        imageView.tag = cacheKey

        memoryCache.get(cacheKey)?.let { cached ->
            if (!cached.isRecycled) {
                imageView.setImageBitmap(cached)
                onLoaded?.invoke(true)
                return
            }
        }

        val lastFail = failedTimestamps[cleanUrl]
        if (lastFail != null && System.currentTimeMillis() - lastFail < NEGATIVE_TTL_MS) {
            onLoaded?.invoke(false)
            return
        }

        val shouldStart = synchronized(inFlightLock) {
            val list = inFlight[cacheKey]
            if (list != null) {
                list.add(PendingTarget(WeakReference(imageView), onLoaded))
                false
            } else {
                inFlight[cacheKey] = mutableListOf(PendingTarget(WeakReference(imageView), onLoaded))
                true
            }
        }
        if (!shouldStart) return

        runCatching {
            workerPool.execute {
                val bitmap = runCatching { fetchAndDecode(cleanUrl, targetW, targetH) }.getOrNull()
                if (bitmap != null) {
                    memoryCache.put(cacheKey, bitmap)
                    failedTimestamps.remove(cleanUrl)
                } else {
                    failedTimestamps[cleanUrl] = System.currentTimeMillis()
                }
                val targets = synchronized(inFlightLock) {
                    inFlight.remove(cacheKey).orEmpty()
                }
                mainHandler.post {
                    for (t in targets) {
                        val v = t.viewRef.get() ?: continue
                        if (v.tag != cacheKey) continue
                        if (bitmap != null && !bitmap.isRecycled) {
                            v.setImageBitmap(bitmap)
                            t.onLoaded?.invoke(true)
                        } else {
                            t.onLoaded?.invoke(false)
                        }
                    }
                }
            }
        }.onFailure {
            synchronized(inFlightLock) { inFlight.remove(cacheKey) }
        }
    }

    fun clearMemoryCache() {
        memoryCache.evictAll()
        failedTimestamps.clear()
    }

    fun shutdown() {
        workerPool.shutdownNow()
        synchronized(inFlightLock) { inFlight.clear() }
    }

    private data class FetchedPayload(val bytes: ByteArray, val contentType: String?)

    private fun fetchAndDecode(url: String, reqWidthPx: Int, reqHeightPx: Int): Bitmap? {
        val payload = readDiskCache(url) ?: downloadAndCache(url) ?: return null
        if (payload.bytes.isEmpty()) return null
        return if (isSvgPayload(url, payload.contentType, payload.bytes)) {
            renderSvgToBitmap(payload.bytes, reqWidthPx, reqHeightPx)
        } else {
            decodeRasterBitmap(payload.bytes, reqWidthPx, reqHeightPx)
        }
    }

    private fun cacheFileFor(url: String): File = File(cacheDir, "${sha256Hex(url)}.bin")

    private fun readDiskCache(url: String): FetchedPayload? {
        val file = cacheFileFor(url)
        if (!file.isFile) return null
        val age = System.currentTimeMillis() - file.lastModified()
        if (age > DISK_TTL_MS || file.length() <= 0L || file.length() > MAX_IMAGE_BYTES) {
            return null
        }
        return runCatching { FetchedPayload(file.readBytes(), null) }.getOrNull()
    }

    private fun downloadAndCache(initialUrl: String): FetchedPayload? {
        var currentUrl = initialUrl
        var redirects = 0
        while (redirects <= 3) {
            val conn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                instanceFollowRedirects = false
                connectTimeout = 5_000
                readTimeout = 8_000
                setRequestProperty("Accept", "image/webp,image/png,image/jpeg,image/svg+xml,*/*")
            }
            try {
                val code = conn.responseCode
                if (code in 301..308) {
                    val loc = conn.getHeaderField("Location")?.trim().orEmpty()
                    if (loc.isEmpty()) return null
                    currentUrl = URL(URL(currentUrl), loc).toString()
                    redirects++
                    continue
                }
                if (code !in 200..299) return null
                val contentType = conn.contentType
                val out = ByteArrayOutputStream()
                conn.inputStream.use { input ->
                    val buf = ByteArray(16 * 1024)
                    var total = 0
                    while (true) {
                        val n = input.read(buf)
                        if (n <= 0) break
                        total += n
                        if (total > MAX_IMAGE_BYTES) return null
                        out.write(buf, 0, n)
                    }
                }
                val bytes = out.toByteArray()
                if (bytes.isNotEmpty()) {
                    writeDiskCache(initialUrl, bytes)
                }
                return FetchedPayload(bytes, contentType)
            } finally {
                conn.disconnect()
            }
        }
        return null
    }

    private fun writeDiskCache(url: String, bytes: ByteArray) {
        runCatching {
            if (!cacheDir.exists()) cacheDir.mkdirs()
            val target = cacheFileFor(url)
            val tmp = File(cacheDir, "${target.name}.tmp")
            tmp.writeBytes(bytes)
            if (!tmp.renameTo(target)) {
                target.writeBytes(bytes)
                tmp.delete()
            }
            pruneDiskCacheIfNeeded()
        }
    }

    private fun pruneDiskCacheIfNeeded() {
        val files = cacheDir.listFiles()?.filter { it.isFile && it.name.endsWith(".bin") } ?: return
        var total = files.sumOf { it.length() }
        if (total <= MAX_DISK_CACHE_BYTES) return
        val sorted = files.sortedBy { it.lastModified() }
        for (f in sorted) {
            if (total <= MAX_DISK_CACHE_BYTES * 3 / 4) break
            val len = f.length()
            if (f.delete()) total -= len
        }
    }

    private fun decodeRasterBitmap(bytes: ByteArray, reqWidthPx: Int, reqHeightPx: Int): Bitmap? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
        val opts = BitmapFactory.Options().apply {
            inSampleSize = computeInSampleSize(bounds.outWidth, bounds.outHeight, reqWidthPx, reqHeightPx)
            inPreferredConfig = Bitmap.Config.ARGB_8888
        }
        return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opts)
    }

    private fun renderSvgToBitmap(bytes: ByteArray, reqWidthPx: Int, reqHeightPx: Int): Bitmap? {
        val doc = parseSvgDocument(bytes) ?: return null
        val aspect = doc.viewBoxHeight / doc.viewBoxWidth
        val outW = max(reqWidthPx, 360).coerceAtMost(960)
        val outH = max(reqHeightPx, (outW * aspect).roundToInt()).coerceIn(160, 720)
        val bmp = Bitmap.createBitmap(outW, outH, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)

        // Uniform center-crop scaling of SVG viewBox onto target bitmap
        val scale = max(outW.toFloat() / doc.viewBoxWidth, outH.toFloat() / doc.viewBoxHeight)
        val dx = (outW - doc.viewBoxWidth * scale) * 0.5f - doc.viewBoxMinX * scale
        val dy = (outH - doc.viewBoxHeight * scale) * 0.5f - doc.viewBoxMinY * scale
        canvas.save()
        canvas.translate(dx, dy)
        canvas.scale(scale, scale)

        val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
        val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
        val textPaint = Paint(Paint.ANTI_ALIAS_FLAG)

        fun applyPaintFill(paint: Paint, fillRef: String?, opacity: Float, bounds: RectF): Boolean {
            if (fillRef.isNullOrBlank() || fillRef.equals("none", ignoreCase = true)) return false
            paint.shader = null
            val gradId = extractUrlId(fillRef)
            if (gradId != null) {
                val grad = doc.gradients[gradId] ?: return false
                if (grad.stops.isEmpty()) return false
                val colors = grad.stops.map { applyAlpha(it.color, it.opacity * opacity) }.toIntArray()
                val positions = grad.stops.map { it.offset }.toFloatArray()
                val x0 = bounds.left + grad.x1 * bounds.width()
                val y0 = bounds.top + grad.y1 * bounds.height()
                val x1 = bounds.left + grad.x2 * bounds.width()
                val y1 = bounds.top + grad.y2 * bounds.height()
                paint.shader = LinearGradient(x0, y0, x1, y1, colors, positions, Shader.TileMode.CLAMP)
                paint.alpha = 255
                return true
            }
            val parsed = parseSvgColor(fillRef) ?: return false
            paint.color = applyAlpha(parsed, opacity)
            return true
        }

        fun applyPaintStroke(paint: Paint, strokeRef: String?, width: Float, opacity: Float): Boolean {
            if (strokeRef.isNullOrBlank() || strokeRef.equals("none", ignoreCase = true)) return false
            val parsed = parseSvgColor(strokeRef) ?: return false
            paint.shader = null
            paint.color = applyAlpha(parsed, opacity)
            paint.strokeWidth = width.coerceAtLeast(0.5f)
            return true
        }

        for (el in doc.elements) {
            when (el) {
                is SvgElement.Rect -> {
                    val rect = RectF(el.x, el.y, el.x + el.width, el.y + el.height)
                    if (applyPaintFill(fillPaint, el.fill, el.fillOpacity * el.opacity, rect)) {
                        if (el.rx > 0f || el.ry > 0f) {
                            canvas.drawRoundRect(rect, el.rx, el.ry, fillPaint)
                        } else {
                            canvas.drawRect(rect, fillPaint)
                        }
                    }
                    if (applyPaintStroke(strokePaint, el.stroke, el.strokeWidth, el.strokeOpacity * el.opacity)) {
                        if (el.rx > 0f || el.ry > 0f) {
                            canvas.drawRoundRect(rect, el.rx, el.ry, strokePaint)
                        } else {
                            canvas.drawRect(rect, strokePaint)
                        }
                    }
                }
                is SvgElement.Circle -> {
                    val bounds = RectF(el.cx - el.r, el.cy - el.r, el.cx + el.r, el.cy + el.r)
                    if (applyPaintFill(fillPaint, el.fill, el.fillOpacity * el.opacity, bounds)) {
                        canvas.drawCircle(el.cx, el.cy, el.r, fillPaint)
                    }
                    if (applyPaintStroke(strokePaint, el.stroke, el.strokeWidth, el.strokeOpacity * el.opacity)) {
                        canvas.drawCircle(el.cx, el.cy, el.r, strokePaint)
                    }
                }
                is SvgElement.Ellipse -> {
                    val bounds = RectF(el.cx - el.rx, el.cy - el.ry, el.cx + el.rx, el.cy + el.ry)
                    if (applyPaintFill(fillPaint, el.fill, el.fillOpacity * el.opacity, bounds)) {
                        canvas.drawOval(bounds, fillPaint)
                    }
                    if (applyPaintStroke(strokePaint, el.stroke, el.strokeWidth, el.strokeOpacity * el.opacity)) {
                        canvas.drawOval(bounds, strokePaint)
                    }
                }
                is SvgElement.Line -> {
                    if (applyPaintStroke(strokePaint, el.stroke, el.strokeWidth, el.strokeOpacity * el.opacity)) {
                        canvas.drawLine(el.x1, el.y1, el.x2, el.y2, strokePaint)
                    }
                }
                is SvgElement.Poly -> {
                    if (el.points.size >= 4) {
                        val path = Path()
                        var minX = Float.MAX_VALUE
                        var minY = Float.MAX_VALUE
                        var maxX = Float.MIN_VALUE
                        var maxY = Float.MIN_VALUE
                        path.moveTo(el.points[0], el.points[1])
                        var i = 0
                        while (i + 1 < el.points.size) {
                            val px = el.points[i]
                            val py = el.points[i + 1]
                            if (i > 0) path.lineTo(px, py)
                            if (px < minX) minX = px
                            if (py < minY) minY = py
                            if (px > maxX) maxX = px
                            if (py > maxY) maxY = py
                            i += 2
                        }
                        if (el.closed) path.close()
                        val bounds = RectF(minX, minY, maxX, maxY)
                        if (el.closed && applyPaintFill(fillPaint, el.fill, el.fillOpacity * el.opacity, bounds)) {
                            canvas.drawPath(path, fillPaint)
                        }
                        if (applyPaintStroke(strokePaint, el.stroke, el.strokeWidth, el.strokeOpacity * el.opacity)) {
                            canvas.drawPath(path, strokePaint)
                        }
                    }
                }
                is SvgElement.Text -> {
                    val color = parseSvgColor(el.fill ?: "#FFFFFF") ?: Color.WHITE
                    textPaint.color = applyAlpha(color, el.fillOpacity * el.opacity)
                    textPaint.textAlign = when (el.textAnchor.lowercase(Locale.ROOT)) {
                        "middle" -> Paint.Align.CENTER
                        "end" -> Paint.Align.RIGHT
                        else -> Paint.Align.LEFT
                    }
                    val isMono = el.fontFamily.contains("mono", ignoreCase = true)
                    val isBold = el.fontWeight >= 600
                    textPaint.typeface = when {
                        isMono && isBold -> Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
                        isMono -> Typeface.MONOSPACE
                        isBold -> Typeface.DEFAULT_BOLD
                        else -> Typeface.SANS_SERIF
                    }
                    var size = el.fontSize
                    textPaint.textSize = size
                    val maxWidth = when (textPaint.textAlign) {
                        Paint.Align.LEFT -> (doc.viewBoxMinX + doc.viewBoxWidth - el.x - 24f).coerceAtLeast(120f)
                        Paint.Align.RIGHT -> (el.x - doc.viewBoxMinX - 24f).coerceAtLeast(120f)
                        Paint.Align.CENTER -> (doc.viewBoxWidth - 48f).coerceAtLeast(120f)
                    }
                    val measured = textPaint.measureText(el.content)
                    if (measured > maxWidth && measured > 0f) {
                        size = (size * (maxWidth / measured)).coerceAtLeast(11f)
                        textPaint.textSize = size
                    }
                    canvas.drawText(el.content, el.x, el.y, textPaint)
                }
            }
        }

        canvas.restore()
        return bmp
    }

    companion object {
        private const val MAX_IMAGE_BYTES = 6 * 1024 * 1024
        private const val MAX_DISK_CACHE_BYTES = 40L * 1024L * 1024L
        private const val DISK_TTL_MS = 7L * 24L * 60L * 60L * 1000L
        private const val NEGATIVE_TTL_MS = 20_000L

        internal data class SvgStop(val offset: Float, val color: Int, val opacity: Float)

        internal data class SvgLinearGradient(
            val id: String,
            val x1: Float,
            val y1: Float,
            val x2: Float,
            val y2: Float,
            val stops: List<SvgStop>
        )

        internal sealed class SvgElement {
            data class Rect(
                val x: Float,
                val y: Float,
                val width: Float,
                val height: Float,
                val rx: Float,
                val ry: Float,
                val fill: String?,
                val fillOpacity: Float,
                val stroke: String?,
                val strokeWidth: Float,
                val strokeOpacity: Float,
                val opacity: Float
            ) : SvgElement()

            data class Circle(
                val cx: Float,
                val cy: Float,
                val r: Float,
                val fill: String?,
                val fillOpacity: Float,
                val stroke: String?,
                val strokeWidth: Float,
                val strokeOpacity: Float,
                val opacity: Float
            ) : SvgElement()

            data class Ellipse(
                val cx: Float,
                val cy: Float,
                val rx: Float,
                val ry: Float,
                val fill: String?,
                val fillOpacity: Float,
                val stroke: String?,
                val strokeWidth: Float,
                val strokeOpacity: Float,
                val opacity: Float
            ) : SvgElement()

            data class Line(
                val x1: Float,
                val y1: Float,
                val x2: Float,
                val y2: Float,
                val stroke: String?,
                val strokeWidth: Float,
                val strokeOpacity: Float,
                val opacity: Float
            ) : SvgElement()

            data class Poly(
                val points: FloatArray,
                val closed: Boolean,
                val fill: String?,
                val fillOpacity: Float,
                val stroke: String?,
                val strokeWidth: Float,
                val strokeOpacity: Float,
                val opacity: Float
            ) : SvgElement()

            data class Text(
                val x: Float,
                val y: Float,
                val content: String,
                val fontSize: Float,
                val fontWeight: Int,
                val fontFamily: String,
                val textAnchor: String,
                val fill: String?,
                val fillOpacity: Float,
                val opacity: Float
            ) : SvgElement()
        }

        internal data class ParsedSvg(
            val viewBoxMinX: Float,
            val viewBoxMinY: Float,
            val viewBoxWidth: Float,
            val viewBoxHeight: Float,
            val gradients: Map<String, SvgLinearGradient>,
            val elements: List<SvgElement>
        )

        internal fun computeInSampleSize(srcWidth: Int, srcHeight: Int, reqWidth: Int, reqHeight: Int): Int {
            if (srcWidth <= 0 || srcHeight <= 0 || reqWidth <= 0 || reqHeight <= 0) return 1
            var inSampleSize = 1
            if (srcHeight > reqHeight || srcWidth > reqWidth) {
                val halfHeight = srcHeight / 2
                val halfWidth = srcWidth / 2
                while ((halfHeight / inSampleSize) >= reqHeight && (halfWidth / inSampleSize) >= reqWidth) {
                    inSampleSize *= 2
                }
            }
            return inSampleSize.coerceAtLeast(1)
        }

        internal fun isSvgPayload(url: String, contentType: String?, bytes: ByteArray): Boolean {
            val cleanPath = url.substringBefore('?').substringBefore('#').lowercase(Locale.ROOT)
            if (cleanPath.endsWith(".svg")) return true
            if (contentType?.contains("svg", ignoreCase = true) == true) return true
            val headLen = min(bytes.size, 256)
            val head = String(bytes, 0, headLen, Charsets.UTF_8).trimStart()
            return head.startsWith("<svg", ignoreCase = true) ||
                (head.startsWith("<?xml", ignoreCase = true) && head.contains("<svg", ignoreCase = true))
        }

        internal fun parseSvgColor(raw: String?): Int? {
            val s = raw?.trim().orEmpty()
            if (s.isEmpty() || s.equals("none", ignoreCase = true)) return null
            if (s.startsWith("#")) {
                val hex = s.substring(1)
                return when (hex.length) {
                    3 -> {
                        val r = hex[0].digitToIntOrNull(16) ?: return null
                        val g = hex[1].digitToIntOrNull(16) ?: return null
                        val b = hex[2].digitToIntOrNull(16) ?: return null
                        (0xFF shl 24) or ((r * 17) shl 16) or ((g * 17) shl 8) or (b * 17)
                    }
                    6 -> {
                        val rgb = hex.toIntOrNull(16) ?: return null
                        (0xFF shl 24) or rgb
                    }
                    8 -> hex.toLongOrNull(16)?.toInt()
                    else -> null
                }
            }
            return when (s.lowercase(Locale.ROOT)) {
                "white" -> 0xFFFFFFFF.toInt()
                "black" -> 0xFF000000.toInt()
                "transparent" -> 0x00000000
                else -> null
            }
        }

        internal fun applyAlpha(argb: Int, opacity: Float): Int {
            val clamped = opacity.coerceIn(0f, 1f)
            val origA = (argb ushr 24) and 0xFF
            val newA = (origA * clamped).roundToInt().coerceIn(0, 255)
            return (newA shl 24) or (argb and 0x00FFFFFF)
        }

        internal fun extractUrlId(value: String): String? {
            val trimmed = value.trim()
            if (!trimmed.startsWith("url(", ignoreCase = true) || !trimmed.endsWith(")")) return null
            val inner = trimmed.substring(4, trimmed.length - 1).trim().trim('\'', '"')
            return if (inner.startsWith("#") && inner.length > 1) inner.substring(1) else null
        }

        internal fun parseFraction(raw: String?, defaultVal: Float): Float {
            val s = raw?.trim().orEmpty()
            if (s.isEmpty()) return defaultVal
            return if (s.endsWith("%")) {
                (s.dropLast(1).toFloatOrNull() ?: (defaultVal * 100f)) / 100f
            } else {
                s.toFloatOrNull() ?: defaultVal
            }
        }

        private fun parseNumber(raw: String?, defaultVal: Float = 0f): Float {
            val s = raw?.trim().orEmpty().removeSuffix("px")
            return s.toFloatOrNull() ?: defaultVal
        }

        private fun parseFontWeight(raw: String?): Int {
            val s = raw?.trim().orEmpty().lowercase(Locale.ROOT)
            return when (s) {
                "bold", "bolder" -> 700
                "normal", "" -> 400
                else -> s.toIntOrNull() ?: 400
            }
        }

        internal fun parseSvgDocument(bytes: ByteArray): ParsedSvg? {
            val text = String(bytes, Charsets.UTF_8)
            // Reject unsafe XML constructs (DTD / entity expansion)
            if (text.contains("<!DOCTYPE", ignoreCase = true) || text.contains("<!ENTITY", ignoreCase = true)) {
                return null
            }
            val factory = DocumentBuilderFactory.newInstance().apply {
                isNamespaceAware = false
                isValidating = false
                runCatching { setFeature("http://apache.org/xml/features/disallow-doctype-decl", true) }
                runCatching { setFeature("http://xml.org/sax/features/external-general-entities", false) }
                runCatching { setFeature("http://xml.org/sax/features/external-parameter-entities", false) }
            }
            val doc = runCatching {
                factory.newDocumentBuilder().parse(ByteArrayInputStream(bytes))
            }.getOrNull() ?: return null

            val root = doc.documentElement ?: return null
            if (!root.tagName.equals("svg", ignoreCase = true)) return null

            var vbMinX = 0f
            var vbMinY = 0f
            var vbW = parseNumber(root.getAttribute("width"), 640f)
            var vbH = parseNumber(root.getAttribute("height"), 400f)
            val vbRaw = root.getAttribute("viewBox").trim()
            if (vbRaw.isNotEmpty()) {
                val parts = vbRaw.split(Regex("[\\s,]+")).mapNotNull { it.toFloatOrNull() }
                if (parts.size == 4 && parts[2] > 0f && parts[3] > 0f) {
                    vbMinX = parts[0]
                    vbMinY = parts[1]
                    vbW = parts[2]
                    vbH = parts[3]
                }
            }
            if (vbW <= 0f || vbH <= 0f) return null

            val gradients = LinkedHashMap<String, SvgLinearGradient>()
            val elements = ArrayList<SvgElement>()

            fun parseGradient(el: Element) {
                val id = el.getAttribute("id").trim()
                if (id.isEmpty()) return
                val x1 = parseFraction(el.getAttribute("x1"), 0f)
                val y1 = parseFraction(el.getAttribute("y1"), 0f)
                val x2 = parseFraction(el.getAttribute("x2"), 1f)
                val y2 = parseFraction(el.getAttribute("y2"), 0f)
                val stops = ArrayList<SvgStop>()
                val children = el.childNodes
                for (i in 0 until children.length) {
                    val child = children.item(i) as? Element ?: continue
                    if (child.tagName.equals("stop", ignoreCase = true)) {
                        val offset = parseFraction(child.getAttribute("offset"), 0f).coerceIn(0f, 1f)
                        val color = parseSvgColor(child.getAttribute("stop-color")) ?: 0xFF000000.toInt()
                        val stopOpacity = parseNumber(child.getAttribute("stop-opacity"), 1f).coerceIn(0f, 1f)
                        stops.add(SvgStop(offset, color, stopOpacity))
                    }
                }
                if (stops.isNotEmpty()) {
                    gradients[id] = SvgLinearGradient(id, x1, y1, x2, y2, stops)
                }
            }

            fun walk(node: Node, inheritedOpacity: Float, inheritedFill: String?) {
                val children = node.childNodes
                for (i in 0 until children.length) {
                    val el = children.item(i) as? Element ?: continue
                    val tag = el.tagName.lowercase(Locale.ROOT)
                    val selfOpacity = parseNumber(el.getAttribute("opacity"), 1f).coerceIn(0f, 1f) * inheritedOpacity
                    val attrFill = el.getAttribute("fill").trim().ifEmpty { null }
                    val effectiveFill = attrFill ?: inheritedFill
                    val fillOpacity = parseNumber(el.getAttribute("fill-opacity"), 1f).coerceIn(0f, 1f)
                    val stroke = el.getAttribute("stroke").trim().ifEmpty { null }
                    val strokeWidth = parseNumber(el.getAttribute("stroke-width"), 1f)
                    val strokeOpacity = parseNumber(el.getAttribute("stroke-opacity"), 1f).coerceIn(0f, 1f)

                    when (tag) {
                        "defs" -> walk(el, selfOpacity, effectiveFill)
                        "lineargradient" -> parseGradient(el)
                        "g" -> walk(el, selfOpacity, effectiveFill)
                        "rect" -> {
                            val w = parseNumber(el.getAttribute("width"), 0f)
                            val h = parseNumber(el.getAttribute("height"), 0f)
                            if (w > 0f && h > 0f) {
                                val rxAttr = el.getAttribute("rx").trim()
                                val ryAttr = el.getAttribute("ry").trim()
                                val rx = parseNumber(rxAttr, parseNumber(ryAttr, 0f))
                                val ry = parseNumber(ryAttr, rx)
                                elements.add(
                                    SvgElement.Rect(
                                        x = parseNumber(el.getAttribute("x"), 0f),
                                        y = parseNumber(el.getAttribute("y"), 0f),
                                        width = w,
                                        height = h,
                                        rx = rx,
                                        ry = ry,
                                        fill = effectiveFill ?: "#000000",
                                        fillOpacity = fillOpacity,
                                        stroke = stroke,
                                        strokeWidth = strokeWidth,
                                        strokeOpacity = strokeOpacity,
                                        opacity = selfOpacity
                                    )
                                )
                            }
                        }
                        "circle" -> {
                            val r = parseNumber(el.getAttribute("r"), 0f)
                            if (r > 0f) {
                                elements.add(
                                    SvgElement.Circle(
                                        cx = parseNumber(el.getAttribute("cx"), 0f),
                                        cy = parseNumber(el.getAttribute("cy"), 0f),
                                        r = r,
                                        fill = effectiveFill ?: "#000000",
                                        fillOpacity = fillOpacity,
                                        stroke = stroke,
                                        strokeWidth = strokeWidth,
                                        strokeOpacity = strokeOpacity,
                                        opacity = selfOpacity
                                    )
                                )
                            }
                        }
                        "ellipse" -> {
                            val rx = parseNumber(el.getAttribute("rx"), 0f)
                            val ry = parseNumber(el.getAttribute("ry"), 0f)
                            if (rx > 0f && ry > 0f) {
                                elements.add(
                                    SvgElement.Ellipse(
                                        cx = parseNumber(el.getAttribute("cx"), 0f),
                                        cy = parseNumber(el.getAttribute("cy"), 0f),
                                        rx = rx,
                                        ry = ry,
                                        fill = effectiveFill ?: "#000000",
                                        fillOpacity = fillOpacity,
                                        stroke = stroke,
                                        strokeWidth = strokeWidth,
                                        strokeOpacity = strokeOpacity,
                                        opacity = selfOpacity
                                    )
                                )
                            }
                        }
                        "line" -> {
                            elements.add(
                                SvgElement.Line(
                                    x1 = parseNumber(el.getAttribute("x1"), 0f),
                                    y1 = parseNumber(el.getAttribute("y1"), 0f),
                                    x2 = parseNumber(el.getAttribute("x2"), 0f),
                                    y2 = parseNumber(el.getAttribute("y2"), 0f),
                                    stroke = stroke,
                                    strokeWidth = strokeWidth,
                                    strokeOpacity = strokeOpacity,
                                    opacity = selfOpacity
                                )
                            )
                        }
                        "polygon", "polyline" -> {
                            val nums = el.getAttribute("points").trim()
                                .split(Regex("[\\s,]+"))
                                .mapNotNull { it.toFloatOrNull() }
                            if (nums.size >= 4) {
                                elements.add(
                                    SvgElement.Poly(
                                        points = nums.toFloatArray(),
                                        closed = tag == "polygon",
                                        fill = if (tag == "polygon") (effectiveFill ?: "#000000") else null,
                                        fillOpacity = fillOpacity,
                                        stroke = stroke,
                                        strokeWidth = strokeWidth,
                                        strokeOpacity = strokeOpacity,
                                        opacity = selfOpacity
                                    )
                                )
                            }
                        }
                        "text" -> {
                            val content = el.textContent?.trim().orEmpty()
                            if (content.isNotEmpty()) {
                                elements.add(
                                    SvgElement.Text(
                                        x = parseNumber(el.getAttribute("x"), 0f),
                                        y = parseNumber(el.getAttribute("y"), 0f),
                                        content = content,
                                        fontSize = parseNumber(el.getAttribute("font-size"), 16f),
                                        fontWeight = parseFontWeight(el.getAttribute("font-weight")),
                                        fontFamily = el.getAttribute("font-family").trim(),
                                        textAnchor = el.getAttribute("text-anchor").trim().ifEmpty { "start" },
                                        fill = effectiveFill ?: "#FFFFFF",
                                        fillOpacity = fillOpacity,
                                        opacity = selfOpacity
                                    )
                                )
                            }
                        }
                    }
                }
            }

            walk(root, 1f, null)
            return ParsedSvg(vbMinX, vbMinY, vbW, vbH, gradients, elements)
        }

        private fun sha256Hex(input: String): String {
            val md = MessageDigest.getInstance("SHA-256")
            return md.digest(input.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }
        }
    }
}
