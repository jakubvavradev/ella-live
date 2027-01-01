package cz.jakub.ellalive
import android.app.PendingIntent; import android.appwidget.*; import android.content.*; import android.graphics.*; import android.os.Bundle; import android.widget.RemoteViews; import androidx.work.*; import org.json.JSONObject; import java.time.*; import java.time.temporal.ChronoUnit; import java.util.concurrent.TimeUnit; import kotlin.math.*

class EllaWidget : AppWidgetProvider() {
    override fun onUpdate(c: Context, m: AppWidgetManager, ids: IntArray) { Refresh.now(c) }
    override fun onAppWidgetOptionsChanged(c: Context, m: AppWidgetManager, id: Int, o: Bundle) { Refresh.now(c) }
    companion object {
        fun all(c: Context, l: Live?) { val m = AppWidgetManager.getInstance(c); m.getAppWidgetIds(ComponentName(c, EllaWidget::class.java)).forEach { draw(c, m, it, l) } }
        private fun draw(c: Context, m: AppWidgetManager, id: Int, l: Live?) {
            val o = m.getAppWidgetOptions(id); val land = c.resources.configuration.orientation == 2; val d = c.resources.displayMetrics.density
            val w = o.getInt(if (land) AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH else AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH).let { if (it < 60) 300 else it }; val h = o.getInt(if (land) AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT else AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT).let { if (it < 40) 150 else it }
            val s = min(d, sqrt(1_400_000f / (w * h))); val (b, text) = Art.render(c, w, h, s, l, LocalDate.now())
            val v = RemoteViews(c.packageName, R.layout.widget); v.setImageViewBitmap(R.id.img, b); v.setContentDescription(R.id.img, text)
            v.setOnClickPendingIntent(android.R.id.background, PendingIntent.getActivity(c, 0, Intent(c, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)); m.updateAppWidget(id, v)
        }
    }
}
/** Draws the whole widget, so it looks the same at every size on the phone and the tablet. */
object Art {
    private const val PA = 0xffff7a00.toInt(); private const val INK = 0xffeef1f5.toInt(); private const val DIM = 0xffb3bdca.toInt()
    private val MON = listOf("ledna", "února", "března", "dubna", "května", "června", "července", "srpna", "září", "října", "listopadu", "prosince")
    fun range(a: LocalDate, b: LocalDate) = if (a.month == b.month) "${a.dayOfMonth}.–${b.dayOfMonth}. ${MON[b.monthValue - 1]}" else "${a.dayOfMonth}. ${a.monthValue}. – ${b.dayOfMonth}. ${b.monthValue}."
    fun days(n: Long) = when { n <= 0 -> "Tento víkend"; n == 1L -> "Zítra"; n < 5 -> "Za $n dny"; else -> "Za $n dní" }
    fun render(c: Context, w: Int, h: Int, s: Float, l: Live?, today: LocalDate): Pair<Bitmap, String> {
        val b = Bitmap.createBitmap((w * s).toInt(), (h * s).toInt(), Bitmap.Config.ARGB_8888); val g = Canvas(b); g.scale(s, s); g.drawColor(0xff121821.toInt()); val W = w.toFloat(); val H = h.toFloat(); val p = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
        val face = { wt: Int -> if (android.os.Build.VERSION.SDK_INT >= 28) Typeface.create(Typeface.create("sans-serif-condensed", Typeface.NORMAL), wt, false) else Typeface.create("sans-serif-condensed", Typeface.BOLD) }
        fun t(x: Float, y: Float, z: Float, col: Int, str: String, wt: Int = 600, maxW: Float = W - x - 14) { p.shader = null; p.style = Paint.Style.FILL; p.color = col; p.typeface = face(wt); p.textSize = z; while (p.measureText(str) > maxW && p.textSize > 9) p.textSize -= .5f; g.drawText(str, x, y, p) }
        val small = H < 100; val k = (min(H / 150f, W / 250f)).coerceIn(.62f, 1.7f)
        if (l != null) {
            val r = Feed.races(c).filter { it.f1a }.minByOrNull { abs(ChronoUnit.DAYS.between(it.from, today)) }!!; if (W > 210) track(c, g, p, r.id, RectF(W * .56f, 14f, W - 14, H - 14))
            val top = if (l.flag.isNotEmpty()) l.flag else "Živě"; t(16f, 12 + 15 * k, 15 * k, if (l.done) DIM else PA, "$top, ${r.name}", 700, if (W > 210) W * .47f else W - 30)
            t(14f, 12 + 15 * k + 62 * k, 70 * k, INK, "P${l.pos}", 800); val lw = if (W > 210) W * .47f else W - 30
            if (!small) { t(16f, 98 * k + 12, 16 * k, INK, if (l.state.isNotEmpty()) "Ella ${l.state}" else if (l.pos == 1) "Ella vede" else "${l.gap} na první" + (if (l.laps.isNotEmpty() && l.race) ", kolo ${l.laps}" else ""), 600, lw); t(16f, 118 * k + 12, 14 * k, DIM, listOf(l.ahead.takeIf { it.isNotEmpty() }?.let { "před ní $it" }, l.behind.takeIf { it.isNotEmpty() }?.let { "za ní $it" }).filterNotNull().joinToString(", "), 500, lw) }
            return b to "Ella Häkkinen je na ${l.pos}. místě, $top"
        }
        val wide = W / H > 1.5f; val car = BitmapFactory.decodeResource(c.resources, if (wide) R.drawable.wide else R.drawable.car, BitmapFactory.Options().apply { inScaled = false })
        if (wide) { // text on the left, the car on the right
            val iw = W * .88f; val ih = iw * car.height / car.width; val x = W * .22f; val y = (H * .54f - ih * .57f).coerceIn(min(0f, H - ih), 0f); g.drawBitmap(car, null, RectF(x, y, x + iw, y + ih), p)
            p.shader = LinearGradient(x, 0f, W * .68f, 0f, intArrayOf(0xff121821.toInt(), 0xd0121821.toInt(), 0x00121821), floatArrayOf(0f, .45f, 1f), Shader.TileMode.CLAMP); g.drawRect(0f, 0f, W, H, p)
        } else { val z = max(W / car.width, H / car.height); val dx = (W - car.width * z) * .5f; g.drawBitmap(car, null, RectF(dx, H - car.height * z, dx + car.width * z, H), p)
            p.shader = LinearGradient(0f, 0f, 0f, H, intArrayOf(0xe60c1017.toInt(), 0xa60c1017.toInt(), 0x000c1017), floatArrayOf(0f, .42f, .78f), Shader.TileMode.CLAMP); g.drawRect(0f, 0f, W, H, p) }
        p.shader = null; car.recycle(); val tw = if (wide) W * .42f else W - 30
        val r = Feed.next(c, today) ?: run { t(16f, 30 * k + 6, 24 * k, INK, "Sezona skončila", 700); return b to "Sezona skončila" }; val n = ChronoUnit.DAYS.between(today, r.from)
        t(16f, 10 + 27 * k, 29 * k, INK, days(n), 800, tw); t(16f, 10 + 48 * k, 17 * k, PA, r.name + if (r.f1a) ", F1 ACADEMY" else ", zimní série", 700, tw); if (!small) t(16f, 10 + 66 * k, 14 * k, INK, range(r.from, r.to) + if (r.tentative) " (předběžně)" else "", 500, tw)
        return b to "Příští závod: ${r.name}, ${range(r.from, r.to)}. ${days(n)}."
    }
    /** The circuit seen from an angle, as a raised model. */
    private fun track(c: Context, g: Canvas, p: Paint, id: String, box: RectF) {
        val a = JSONObject(c.assets.open("www/mini.json").bufferedReader().readText()).getJSONArray(id); val n = a.length() / 3; val an = .5; val x = FloatArray(n); val y = FloatArray(n); val u = FloatArray(n)
        for (i in 0 until n) { val X = a.getDouble(i * 3); val Y = a.getDouble(i * 3 + 1); val Z = a.getDouble(i * 3 + 2); x[i] = (X * cos(an) - Z * sin(an)).toFloat(); y[i] = ((X * sin(an) + Z * cos(an)) * .62).toFloat(); u[i] = Y.toFloat() }
        val x0 = x.min(); val x1 = x.max(); val y0 = y.min(); val y1 = y.max(); val s = min(box.width() / (x1 - x0), (box.height() - 10) / (y1 - y0)); val ox = box.right - (x1 - x0) * s; val oy = box.top + (box.height() - (y1 - y0) * s) / 2
        for (k in 0..1) { val q = Path(); for (i in 0..n) { val j = i % n; val px = ox + (x[j] - x0) * s; val py = oy + (y[j] - y0) * s + if (k == 0) 7f else -min(8f, u[j] * s * 2); if (i == 0) q.moveTo(px, py) else q.lineTo(px, py) }; p.style = Paint.Style.STROKE; p.strokeJoin = Paint.Join.ROUND; p.strokeWidth = if (k == 0) 7f else 4.5f; p.color = if (k == 0) 0xff2a3442.toInt() else PA; g.drawPath(q, p) }; p.style = Paint.Style.FILL
    }
}
class Refresh(c: Context, p: WorkerParameters) : Worker(c, p) {
    override fun doWork(): Result {
        val c = applicationContext; if (AppWidgetManager.getInstance(c).getAppWidgetIds(ComponentName(c, EllaWidget::class.java)).isEmpty()) return Result.success()
        if (!Feed.weekend(c)) { EllaWidget.all(c, null); return Result.success() }
        val l = Feed.snapshot()?.let { Feed.parse(it) }; EllaWidget.all(c, l); queue(c, if (l != null && !l.done) 45 else 600); return Result.success()
    }
    companion object {
        private fun queue(c: Context, s: Long) { WorkManager.getInstance(c).enqueueUniqueWork("live", ExistingWorkPolicy.APPEND_OR_REPLACE, OneTimeWorkRequestBuilder<Refresh>().setInitialDelay(s, TimeUnit.SECONDS).setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()).build()) }
        /** Outside race weekends nothing is queued (WorkManager switching itself off would retrigger the widget). */
        fun now(c: Context) { if (!Feed.weekend(c)) { EllaWidget.all(c, null); return }; WorkManager.getInstance(c).enqueueUniqueWork("live", ExistingWorkPolicy.REPLACE, OneTimeWorkRequestBuilder<Refresh>().build()) }
    }
}
