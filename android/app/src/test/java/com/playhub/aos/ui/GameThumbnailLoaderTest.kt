package com.playhub.aos.ui

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class GameThumbnailLoaderTest {

    @Test
    fun computesPowerOfTwoInSampleSize() {
        assertEquals(1, GameThumbnailLoader.computeInSampleSize(400, 240, 400, 240))
        assertEquals(1, GameThumbnailLoader.computeInSampleSize(640, 400, 480, 300))
        assertEquals(2, GameThumbnailLoader.computeInSampleSize(1280, 800, 480, 300))
        assertEquals(4, GameThumbnailLoader.computeInSampleSize(2560, 1600, 480, 300))
    }

    @Test
    fun detectsSvgPayloadsByExtensionHeaderAndBytes() {
        val svgBytes = "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 640 400\"></svg>".toByteArray()
        val pngHeader = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A)

        assertTrue(GameThumbnailLoader.isSvgPayload("https://hub.example/games/a/cover.svg", null, ByteArray(0)))
        assertTrue(GameThumbnailLoader.isSvgPayload("https://hub.example/games/a/cover.svg?v=2", null, ByteArray(0)))
        assertTrue(GameThumbnailLoader.isSvgPayload("https://hub.example/img/1", "image/svg+xml; charset=utf-8", ByteArray(0)))
        assertTrue(GameThumbnailLoader.isSvgPayload("https://hub.example/img/1", "application/octet-stream", svgBytes))
        assertFalse(GameThumbnailLoader.isSvgPayload("https://hub.example/games/a/cover.png", "image/png", pngHeader))
    }

    @Test
    fun parsesForgeCoverSvgWithGradientShapesAndTexts() {
        val sampleSvg = """
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400" role="img" aria-label="BrawlLabs">
              <defs>
                <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stop-color="#102a24"/>
                  <stop offset="100%" stop-color="#1f5747"/>
                </linearGradient>
              </defs>
              <rect width="640" height="400" fill="url(#bg)"/>
              <circle cx="520" cy="96" r="120" fill="#d8f08a" fill-opacity="0.12"/>
              <rect x="44" y="42" width="168" height="32" rx="16" fill="#d8f08a" fill-opacity="0.18" stroke="#d8f08a" stroke-opacity="0.45"/>
              <text x="128" y="63" text-anchor="middle" font-family="system-ui,sans-serif" font-size="14" font-weight="700" fill="#d8f08a">PLAYFORGE · 2D</text>
              <text x="44" y="218" font-family="system-ui,sans-serif" font-size="44" font-weight="800" fill="#ffffff">BrawlLabs</text>
            </svg>
        """.trimIndent()

        val parsed = GameThumbnailLoader.parseSvgDocument(sampleSvg.toByteArray(Charsets.UTF_8))
        assertNotNull(parsed)
        assertEquals(640f, parsed!!.viewBoxWidth, 0.01f)
        assertEquals(400f, parsed.viewBoxHeight, 0.01f)

        val bg = parsed.gradients["bg"]
        assertNotNull(bg)
        assertEquals(2, bg!!.stops.size)
        assertEquals(0xFF102A24.toInt(), bg.stops[0].color)
        assertEquals(0xFF1F5747.toInt(), bg.stops[1].color)

        val rects = parsed.elements.filterIsInstance<GameThumbnailLoader.Companion.SvgElement.Rect>()
        assertEquals(2, rects.size)
        assertEquals("url(#bg)", rects[0].fill)
        assertEquals(16f, rects[1].rx, 0.01f)
        assertEquals(16f, rects[1].ry, 0.01f)

        val texts = parsed.elements.filterIsInstance<GameThumbnailLoader.Companion.SvgElement.Text>()
        assertEquals(2, texts.size)
        assertEquals("PLAYFORGE · 2D", texts[0].content)
        assertEquals("middle", texts[0].textAnchor)
        assertEquals("BrawlLabs", texts[1].content)
        assertEquals(800, texts[1].fontWeight)
    }

    @Test
    fun rejectsUnsafeDoctypeSvgPayloads() {
        val malicious = """
            <!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text>&xxe;</text></svg>
        """.trimIndent()
        assertNull(GameThumbnailLoader.parseSvgDocument(malicious.toByteArray(Charsets.UTF_8)))
    }

    @Test
    fun parsesHexAndNamedColorsWithAlpha() {
        assertEquals(0xFFFFFFFF.toInt(), GameThumbnailLoader.parseSvgColor("#fff"))
        assertEquals(0xFF102A24.toInt(), GameThumbnailLoader.parseSvgColor("#102a24"))
        assertEquals(0xFFFFFFFF.toInt(), GameThumbnailLoader.parseSvgColor("white"))
        assertNull(GameThumbnailLoader.parseSvgColor("none"))
        val halfAlpha = GameThumbnailLoader.applyAlpha(0xFF102A24.toInt(), 0.5f)
        assertEquals(0x80, (halfAlpha ushr 24) and 0xFF)
        assertEquals(0x102A24, halfAlpha and 0x00FFFFFF)
    }
}
