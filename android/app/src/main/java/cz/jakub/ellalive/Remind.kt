package cz.jakub.ellalive
import android.app.*; import android.content.*; import android.net.Uri; import android.os.Build; import androidx.work.*; import org.json.*; import java.time.*; import java.time.format.DateTimeFormatter; import java.util.concurrent.TimeUnit
class Note(val at: Long, val title: String, val body: String, val url: String)
/** Race notifications. The rules are the same as in web/src/remind.js. */
class Remind : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        if (i.action == Intent.ACTION_BOOT_COMPLETED || i.action == Intent.ACTION_MY_PACKAGE_REPLACED) { daily(c); return arm(c) }
        val p = prefs(c); if (!p.getBoolean("on", false)) return; val now = System.currentTimeMillis(); val last = p.getLong("last", 0)
        plan(c).filter { it.at in (maxOf(last, now - 20 * 60_000L) + 1)..now }.forEach { show(c, it) }; p.edit().putLong("last", now).apply(); arm(c)
    }
    companion object {
        private fun prefs(c: Context) = c.getSharedPreferences("remind", 0)
        fun set(c: Context, on: Boolean) { prefs(c).edit().putBoolean("on", on).apply(); arm(c); daily(c); if (on) WorkManager.getInstance(c).enqueueUniqueWork("plan-now", ExistingWorkPolicy.KEEP, OneTimeWorkRequestBuilder<Plan>().setConstraints(net).build()) }
        private val net = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
        private fun daily(c: Context) { val w = WorkManager.getInstance(c); if (prefs(c).getBoolean("on", false)) w.enqueueUniquePeriodicWork("plan", ExistingPeriodicWorkPolicy.KEEP, PeriodicWorkRequestBuilder<Plan>(6, TimeUnit.HOURS).setConstraints(net).build()) else w.cancelUniqueWork("plan") }
        private val names = mapOf("Free Practice" to "Trénink", "Qualifying" to "Kvalifikace", "Qualifying 1" to "Kvalifikace 1", "Qualifying 2" to "Kvalifikace 2", "Opening Race" to "Úvodní závod", "Reverse Grid Race" to "Závod s obráceným roštem", "Feature Race" to "Hlavní závod")
        fun plan(c: Context): List<Note> = plan(Feed.races(c), Feed.sessions(c), Feed.calendar(c).optJSONObject("watch") ?: JSONObject())
        fun plan(races: List<Race>, all: JSONArray, watch: JSONObject, z: ZoneId = ZoneId.systemDefault()): List<Note> {
            val out = ArrayList<Note>(); val list = { a: JSONArray -> (0 until a.length()).map { a.getJSONObject(it) }.map { it.getString("name") to OffsetDateTime.parse(it.getString("start")).toInstant() } }
            for (r in races) { val w = watch.optJSONObject(r.s); val text = w?.optString("text") ?: ""; val url = w?.optString("url") ?: ""; val maybe = if (r.f1a) "" else " Její start není potvrzený."
                val a = r.from.atStartOfDay(z).toInstant().minusSeconds(86400); val b = r.to.atStartOfDay(z).toInstant().plusSeconds(2 * 86400)
                val s = if ((r.sessions?.length() ?: 0) > 0) list(r.sessions!!) else if (r.f1a) list(all).filter { it.second >= a && it.second < b } else emptyList()
                for ((name, t) in s) { val n = names[name] ?: name; val tr = Regex("practice|trénink", RegexOption.IGNORE_CASE).containsMatchIn(name + n); val body = "${r.name}, ${t.atZone(z).format(DateTimeFormatter.ofPattern("H:mm"))}. ${if (tr) "Trénink se obvykle nevysílá, pořadí najdeš v Ella Live." else "$text."}$maybe"; val u = if (tr) "" else url
                    out += Note(t.toEpochMilli() - 900_000, "$n za 15 minut", body, u); out += Note(t.toEpochMilli(), "$n právě začíná", body, u) }
                if (s.isEmpty()) { out += Note(r.from.atStartOfDay(z).minusHours(6).toInstant().toEpochMilli(), "Zítra začíná ${r.name}", "$text.$maybe", url); var d = r.from; while (!d.isAfter(r.to)) { out += Note(d.atTime(8, 0).atZone(z).toInstant().toEpochMilli(), "Dnes je na programu ${r.name}", "Přesný čas ještě neznám. $text.$maybe", url); d = d.plusDays(1) } } }
            return out.sortedBy { it.at }
        }
        fun show(c: Context, n: Note) { val m = c.getSystemService(NotificationManager::class.java)
            if (Build.VERSION.SDK_INT >= 26) m.createNotificationChannel(NotificationChannel("races", "Závody", NotificationManager.IMPORTANCE_HIGH))
            val app = PendingIntent.getActivity(c, 0, Intent(c, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
            @Suppress("DEPRECATION") val b = (if (Build.VERSION.SDK_INT >= 26) Notification.Builder(c, "races") else Notification.Builder(c)).setSmallIcon(R.drawable.flag).setColor(0xffff2d8e.toInt()).setContentTitle(n.title).setContentText(n.body).setStyle(Notification.BigTextStyle().bigText(n.body)).setAutoCancel(true).setContentIntent(app)
            if (n.url.startsWith("https://")) b.addAction(Notification.Action.Builder(null, "Sledovat přenos", PendingIntent.getActivity(c, n.url.hashCode(), Intent(Intent.ACTION_VIEW, Uri.parse(n.url)), PendingIntent.FLAG_IMMUTABLE)).build())
            b.addAction(Notification.Action.Builder(null, "Otevřít Ella Live", app).build()); m.notify(n.at.hashCode(), b.build()) }
        /** Only the nearest time is armed; firing arms the next one. */
        fun arm(c: Context) { val am = c.getSystemService(AlarmManager::class.java); val now = System.currentTimeMillis(); val p = PendingIntent.getBroadcast(c, 7, Intent(c, Remind::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            val n = if (prefs(c).getBoolean("on", false)) plan(c).firstOrNull { it.at > now } else null; if (n == null) return am.cancel(p)
            if (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, n.at, p) else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, n.at, p) }
    }
}
/** Looks for new session times four times a day, so they arrive without opening the app. */
class Plan(c: Context, p: WorkerParameters) : Worker(c, p) { override fun doWork(): Result { Feed.update(applicationContext); Remind.arm(applicationContext); return Result.success() } }
