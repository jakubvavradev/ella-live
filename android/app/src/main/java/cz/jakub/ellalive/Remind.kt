package cz.jakub.ellalive
import android.app.*; import android.content.*; import android.os.Build; import org.json.JSONArray
/** Race reminders. The list comes from the web part and is kept, so it survives a restart of the phone. */
class Remind : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        if (i.action == Intent.ACTION_BOOT_COMPLETED || i.action == Intent.ACTION_MY_PACKAGE_REPLACED) return arm(c)
        val t = i.getStringExtra("title") ?: return; val m = c.getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= 26) m.createNotificationChannel(NotificationChannel("races", "Závody", NotificationManager.IMPORTANCE_HIGH))
        @Suppress("DEPRECATION") val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(c, "races") else Notification.Builder(c)
        m.notify(t.hashCode(), b.setSmallIcon(R.drawable.flag).setColor(0xffff7a00.toInt()).setContentTitle(t).setContentText(i.getStringExtra("body")).setAutoCancel(true).setContentIntent(PendingIntent.getActivity(c, 0, Intent(c, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)).build())
        arm(c)
    }
    companion object {
        fun set(c: Context, list: String) { c.getSharedPreferences("remind", 0).edit().putString("list", list).apply(); arm(c, list) }
        /** Only the nearest time is armed; firing arms the next one. */
        private fun arm(c: Context, list: String = c.getSharedPreferences("remind", 0).getString("list", "[]")!!) {
            val a = JSONArray(list); val am = c.getSystemService(AlarmManager::class.java); val now = System.currentTimeMillis()
            val n = (0 until a.length()).map { a.getJSONObject(it) }.filter { it.getLong("at") > now }.minByOrNull { it.getLong("at") }
            val p = PendingIntent.getBroadcast(c, 7, Intent(c, Remind::class.java).putExtra("title", n?.getString("title")).putExtra("body", n?.getString("body")), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            if (n == null) return am.cancel(p)
            if (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, n.getLong("at"), p) else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, n.getLong("at"), p)
        }
    }
}
