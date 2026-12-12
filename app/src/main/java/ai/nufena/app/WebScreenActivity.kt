package ai.nufena.app

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.view.View
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.TextView

/**
 * The one screen the app does not draw: pages a provider hosts itself, and the live picture of the
 * machine, which is a canvas fed by the server. Everything else in Nufena is drawn by the app.
 */
class WebScreenActivity : Activity() {

    companion object {
        private const val UA =
            "Mozilla/5.0 (Linux; Android 11; Pixel 5) AppleWebKit/537.36 " +
                "(KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36"

        fun open(ctx: Context, title: String, url: String) {
            val i = Intent(ctx, WebScreenActivity::class.java)
            i.putExtra("title", title)
            i.putExtra("url", url)
            ctx.startActivity(i)
        }
    }

    private lateinit var web: WebView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_web)
        val title = intent.getStringExtra("title") ?: "Nufena"
        val url = intent.getStringExtra("url") ?: return
        findViewById<TextView>(R.id.title).text = title
        findViewById<TextView>(R.id.closeBtn).setOnClickListener { finish() }

        val progress = findViewById<View>(R.id.progress)
        web = findViewById(R.id.web)
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.settings.userAgentString = UA
        web.settings.loadWithOverviewMode = true
        web.settings.useWideViewPort = true
        web.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                progress.visibility = View.GONE
            }
        }
        web.loadUrl(url)
    }

    override fun onBackPressed() {
        if (this::web.isInitialized && web.canGoBack()) web.goBack() else super.onBackPressed()
    }

    override fun onDestroy() {
        if (this::web.isInitialized) {
            web.stopLoading()
            web.destroy()
        }
        super.onDestroy()
    }
}
