package com.playhub.aos.runtime

import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Process
import android.util.Log
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.TextView
import android.widget.Toast
import java.util.concurrent.atomic.AtomicInteger

/**
 * Isolated HTML5/JS Legacy Game Runtime (:web_runtime) for existing PlayHub Web games.
 */
class WebGameActivity : Activity() {

    companion object {
        private const val TAG = "PlayHubWebGame"
        private val activeInstances = AtomicInteger(0)
        const val EXTRA_GAME_ID = "playhub.web.game_id"
        const val EXTRA_GAME_TITLE = "playhub.web.game_title"
        const val EXTRA_GAME_URL = "playhub.web.game_url"
        const val EXTRA_ROOM_CODE = "playhub.web.room_code"
        const val EXTRA_MATCH_ROOM_ID = "playhub.web.match_room_id"

        fun createIntent(
            context: Context,
            gameId: String,
            gameTitle: String,
            url: String,
            roomCode: String? = null,
            matchRoomId: String? = null
        ): Intent =
            Intent(context, WebGameActivity::class.java).apply {
                putExtra(EXTRA_GAME_ID, gameId)
                putExtra(EXTRA_GAME_TITLE, gameTitle)
                putExtra(EXTRA_GAME_URL, url)
                if (!roomCode.isNullOrBlank()) putExtra(EXTRA_ROOM_CODE, roomCode)
                if (!matchRoomId.isNullOrBlank()) putExtra(EXTRA_MATCH_ROOM_ID, matchRoomId)
            }
    }

    private lateinit var webView: WebView

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        activeInstances.incrementAndGet()
        super.onCreate(savedInstanceState)
        val gameId = intent.getStringExtra(EXTRA_GAME_ID) ?: "web-game"
        val gameTitle = intent.getStringExtra(EXTRA_GAME_TITLE) ?: gameId
        val rawGameUrl = intent.getStringExtra(EXTRA_GAME_URL) ?: "about:blank"
        val allowedHost = runCatching { Uri.parse(rawGameUrl).host?.lowercase() }.getOrNull()
        val roomCode = intent.getStringExtra(EXTRA_ROOM_CODE).orEmpty()
        val matchRoomId = intent.getStringExtra(EXTRA_MATCH_ROOM_ID).orEmpty()
        val gameUrl = if (roomCode.isNotBlank() || matchRoomId.isNotBlank()) {
            val sep = if (rawGameUrl.contains("?")) "&" else "?"
            "${rawGameUrl}${sep}room=${Uri.encode(roomCode)}&matchRoom=${Uri.encode(matchRoomId)}&platform=android"
        } else rawGameUrl

        val root = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
        webView = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.useWideViewPort = true
            settings.loadWithOverviewMode = true
            settings.setSupportZoom(false)
            settings.builtInZoomControls = false
            settings.displayZoomControls = false
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            isFocusable = true
            isFocusableInTouchMode = true
            webChromeClient = WebChromeClient()
            addJavascriptInterface(PlayHubJsBridge(gameId), "PlayHubNative")
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                    val target = request?.url ?: return true
                    val scheme = target.scheme?.lowercase()
                    val host = target.host?.lowercase()
                    // Allow same-origin in-game reloads/navigation while blocking external links
                    val sameHost = allowedHost != null && host == allowedHost && (scheme == "https" || scheme == "http")
                    return !sameHost
                }

                override fun onRenderProcessGone(view: WebView?, detail: RenderProcessGoneDetail?): Boolean {
                    val didCrash = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) detail?.didCrash() == true else true
                    Log.w(TAG, "WebView render process gone for game=$gameId didCrash=$didCrash")
                    runCatching {
                        (view?.parent as? ViewGroup)?.removeView(view)
                        view?.destroy()
                    }
                    if (!isFinishing && !isDestroyed) {
                        Toast.makeText(
                            this@WebGameActivity,
                            "웹 게임 렌더러가 재시작되어 허브로 돌아갑니다.",
                            Toast.LENGTH_SHORT
                        ).show()
                        finish()
                    }
                    return true
                }
            }
            loadUrl(gameUrl)
        }
        root.addView(
            webView,
            FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        )

        val dp = resources.displayMetrics.density
        val overlayBtn = TextView(this).apply {
            text = if (roomCode.isNotBlank()) "▶ Hub · $roomCode" else "▶ Hub"
            textSize = 12f
            setTextColor(Color.WHITE)
            setPadding((12 * dp).toInt(), (7 * dp).toInt(), (12 * dp).toInt(), (7 * dp).toInt())
            background = GradientDrawable().apply {
                setColor(Color.argb(190, 17, 24, 39))
                cornerRadius = 18 * dp
                setStroke((1 * dp).toInt(), Color.argb(160, 56, 189, 248))
            }
            setOnClickListener {
                AlertDialog.Builder(this@WebGameActivity, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                    .setTitle("Play Hub · $gameTitle")
                    .setItems(arrayOf("새로고침", "허브로 나가기 (Leave)")) { _, which ->
                        if (which == 0) webView.reload()
                        else leaveCleanly()
                    }
                    .setNegativeButton("계속 플레이", null)
                    .show()
            }
        }
        root.addView(
            overlayBtn,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.TOP or Gravity.START
            ).apply {
                topMargin = (14 * dp).toInt()
                leftMargin = (14 * dp).toInt()
            }
        )
        setContentView(root)
        applyImmersiveFullscreen()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) applyImmersiveFullscreen()
    }

    private fun applyImmersiveFullscreen() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.attributes = window.attributes.apply {
                layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false)
            window.insetsController?.let { controller ->
                controller.hide(WindowInsets.Type.statusBars() or WindowInsets.Type.navigationBars())
                controller.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
        } else {
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = (
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    or View.SYSTEM_UI_FLAG_FULLSCREEN
                )
        }
    }

    private fun leaveCleanly() {
        runCatching { webView.destroy() }
        finish()
    }

    override fun onDestroy() {
        val remaining = activeInstances.decrementAndGet().coerceAtLeast(0)
        if (remaining == 0) activeInstances.set(0)
        runCatching { webView.destroy() }
        super.onDestroy()
        if (isFinishing && activeInstances.get() <= 0) {
            Process.killProcess(Process.myPid())
        }
    }

    class PlayHubJsBridge(private val gameId: String) {
        @JavascriptInterface
        fun getGameId(): String = gameId
    }
}
