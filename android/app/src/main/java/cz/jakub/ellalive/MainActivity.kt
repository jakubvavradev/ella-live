package cz.jakub.ellalive
import android.app.*; import android.graphics.BitmapFactory; import android.os.*; import android.view.*; import android.webkit.*; import android.widget.Toast; import android.content.Intent
import android.content.pm.PackageManager; import org.json.JSONObject
import androidx.webkit.WebViewAssetLoader; import kotlin.concurrent.thread
class MainActivity : Activity() {
    private lateinit var w: WebView
    override fun onCreate(b: Bundle?) {
        super.onCreate(b); window.attributes.layoutInDisplayCutoutMode = if (Build.VERSION.SDK_INT >= 28) WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES else 0
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); w = WebView(this); setContentView(w)
        @Suppress("DEPRECATION") w.setOnApplyWindowInsetsListener { _, i -> val d = resources.displayMetrics.density; top = (i.systemWindowInsetTop / d).toInt(); bottom = (i.systemWindowInsetBottom / d).toInt(); insets(); i }
        if (Build.VERSION.SDK_INT >= 30) window.setDecorFitsSystemWindows(false)
        val l = WebViewAssetLoader.Builder().addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(this)).build()
        w.settings.javaScriptEnabled = true; w.settings.domStorageEnabled = true; w.setBackgroundColor(0xff0c1017.toInt())
        w.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(v: WebView, r: WebResourceRequest) = l.shouldInterceptRequest(r.url)
            override fun onPageFinished(v: WebView, u: String) = insets()
            override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest): Boolean { if (r.url.host == "appassets.androidplatform.net") return false; if (r.url.scheme == "https") runCatching { startActivity(Intent(Intent.ACTION_VIEW, r.url)) }; return true }
        }
        w.addJavascriptInterface(Bridge(), "Native"); w.loadUrl("https://appassets.androidplatform.net/www/index.html" + (intent.getStringExtra("hash") ?: "")); Refresh.now(this)
    }
    private var top = 0; private var bottom = 0
    private fun insets() = w.evaluateJavascript("document.documentElement.style.setProperty('--st','${top}px');document.documentElement.style.setProperty('--sb','${bottom}px')", null)
    private fun js(code: String) = runOnUiThread { w.evaluateJavascript(code, null) }
    private fun say(t: String) = runOnUiThread { Toast.makeText(this, t, Toast.LENGTH_SHORT).show() }
    private var pending = "[]"; @Volatile private var busy = false
    private fun state(t: String) = js("updateState(${JSONObject.quote(t)})")
    override fun onRequestPermissionsResult(code: Int, p: Array<String>, r: IntArray) { super.onRequestPermissionsResult(code, p, r); if (r.firstOrNull() == PackageManager.PERMISSION_GRANTED) Remind.set(this, pending) else { js("remindDenied()"); say("Upozornění jsou vypnutá v nastavení telefonu") } }
    inner class Bridge {
        /** Only the pages named in Feed.page can be read. */
        @JavascriptInterface fun load(id: Int, key: String) { thread { val t = Feed.page(key); js("extDone($id, ${t?.let { JSONObject.quote(it) } ?: "null"})") } }
        @JavascriptInterface fun remind(list: String) = runOnUiThread {
            if (list != "[]" && Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) { pending = list; requestPermissions(arrayOf("android.permission.POST_NOTIFICATIONS"), 1) } else Remind.set(this@MainActivity, list) }
        /** Downloads a release of this app and hands it to the system installer, which checks that the signature is the same. */
        @JavascriptInterface fun update(url: String) { if (!url.startsWith("https://github.com/jakubvavradev/ella-live/releases/download/") || busy) return; busy = true; state("Stahuji…"); thread {
            val f = java.io.File(cacheDir, "update/ella-live.apk"); val ok = runCatching { f.parentFile!!.mkdirs(); Feed.download(url, f) }.isSuccess; busy = false
            if (!ok) state("Stažení se nepovedlo, zkus to znovu.") else { state("Staženo, potvrď instalaci."); runOnUiThread { runCatching { startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(androidx.core.content.FileProvider.getUriForFile(this@MainActivity, "$packageName.files", f), "application/vnd.android.package-archive").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)) }.onFailure { state("Instalaci se nepodařilo otevřít.") } } } } }
        @JavascriptInterface fun wallpaper(which: String, where: String) { val f = when (which) { "fotka" -> "wallfoto.jpg"; "s21", "sauto", "sdetail" -> "www/wall/$which.jpg"; else -> "wall.jpg" }; thread {
            val ok = runCatching { assets.open(f).use { WallpaperManager.getInstance(this@MainActivity).setStream(it, null, true, if (where == "lock") WallpaperManager.FLAG_LOCK else WallpaperManager.FLAG_SYSTEM) } }.isSuccess
            say(if (ok) "Tapeta je nastavená" else "Tapetu se nepodařilo nastavit") } }
    }
    override fun onPause() { super.onPause(); w.onPause() }
    override fun onResume() { super.onResume(); w.onResume() }
    override fun onDestroy() { w.destroy(); super.onDestroy() }
}
