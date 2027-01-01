package cz.jakub.ellalive
import android.content.Context; import okhttp3.*; import org.json.*; import java.net.URLEncoder; import java.text.Normalizer; import java.time.*; import java.util.concurrent.*
class Race(o: JSONObject) { val s: String = o.getString("s"); val sessions: JSONArray? = o.optJSONArray("sessions"); val id: String = o.optString("id"); val f1a = o.getString("s") == "F1A"; val name: String = o.getString("name"); val circuit: String = o.getString("circuit"); val from: LocalDate = LocalDate.parse(o.getString("from")); val to: LocalDate = LocalDate.parse(o.getString("to")); val tentative = o.optBoolean("tentative") }
class Live(val pos: Int, val gap: String, val laps: String, val last: String, val ahead: String, val behind: String, val race: Boolean, val flag: String, val done: Boolean, val state: String)
object Feed {
    private const val H = "https://f2f3-prod-livetiming.azurewebsites.net/streaming"
    private val http = OkHttpClient.Builder().callTimeout(20, TimeUnit.SECONDS).build()
    private fun get(u: String) = http.newCall(Request.Builder().url(u).header("User-Agent", "Mozilla/5.0").build()).execute().use { it.body!!.string() }
    private fun enc(s: String) = URLEncoder.encode(s, "UTF-8")
    /** The built-in calendar, or a newer one from the repository. */
    fun calendar(c: Context): JSONObject { val a = JSONObject(c.assets.open("www/calendar.json").bufferedReader().readText()); val n = c.getSharedPreferences("feed", 0).getString("calendar", null)?.let { runCatching { JSONObject(it) }.getOrNull() }; return if (n != null && n.optString("updated") >= a.getString("updated") && n.optJSONArray("races") != null) n else a }
    fun sessions(c: Context): JSONArray = JSONArray(c.getSharedPreferences("feed", 0).getString("sessions", "[]"))
    /** Fetches both; whatever fails keeps its last value. */
    fun update(c: Context) { val e = c.getSharedPreferences("feed", 0).edit()
        runCatching { val t = get("https://raw.githubusercontent.com/jakubvavradev/ella-live/main/web/public/calendar.json"); JSONObject(t).getJSONArray("races").getJSONObject(0).getString("from"); e.putString("calendar", t) }
        runCatching { val m = Regex("__NEXT_DATA__\"[^>]*>(.*?)</script>", RegexOption.DOT_MATCHES_ALL).find(page("calendar")!!)!!.groupValues[1]; val rs = JSONObject(m).getJSONObject("props").getJSONObject("pageProps").getJSONObject("pageData").getJSONArray("Races"); val out = JSONArray()
            for (i in 0 until rs.length()) { val r = rs.getJSONObject(i); if (r.optString("RaceStartDate") < "2027") continue; val s = r.optJSONArray("Sessions") ?: continue
                for (k in 0 until s.length()) s.getJSONObject(k).let { if (!it.isNull("SessionStartTime") && !it.optBoolean("Unconfirmed")) out.put(JSONObject().put("name", it.getString("SessionName")).put("start", it.getString("SessionStartTime"))) } }
            if (out.length() > 0) e.putString("sessions", out.toString()) }
        e.apply() }
    fun races(c: Context): List<Race> = calendar(c).getJSONArray("races").let { a -> (0 until a.length()).map { Race(a.getJSONObject(it)) } }
    fun next(c: Context, d: LocalDate = LocalDate.now()) = races(c).firstOrNull { !it.to.isBefore(d) }
    /** Worth asking the server only around a race weekend (a day either side for time zones). */
    fun weekend(c: Context, d: LocalDate = LocalDate.now()) = races(c).any { it.f1a && !d.isBefore(it.from.minusDays(1)) && !d.isAfter(it.to.plusDays(1)) }

    fun download(u: String, to: java.io.File) = http.newBuilder().callTimeout(5, TimeUnit.MINUTES).build().newCall(Request.Builder().url(u).build()).execute().use { r -> check(r.isSuccessful); to.outputStream().use { o -> r.body!!.byteStream().copyTo(o) } }
    private const val F1A = "https://www.f1academy.com/Racing-Series"
    fun page(key: String): String? { val u = when { key == "news" -> "https://news.google.com/rss/search?q=%22Ella+H%C3%A4kkinen%22&hl=en-US&gl=US&ceid=US:en"; key == "calendar" -> "$F1A/Calendar"; key == "standings" -> "$F1A/Standings/Driver"; Regex("results:\\d{1,5}").matches(key) -> "$F1A/Results?raceid=${key.substring(8)}"; else -> return null }
        return runCatching { http.newCall(Request.Builder().url(u).header("User-Agent", "Mozilla/5.0").build()).execute().use { if (it.isSuccessful) it.body!!.string() else null } }.getOrNull() }
    private fun plain(s: String) = Normalizer.normalize(s, Normalizer.Form.NFD).replace(Regex("\\p{M}"), "").uppercase()
    private fun nice(s: String) = s.replace("(WCD)", "").trim().substringAfter(' ').split(' ').joinToString(" ") { w -> w.lowercase().replaceFirstChar { it.uppercase() } }

    fun snapshot(): JSONObject? = runCatching {
        val cd = enc("[{\"name\":\"streaming\"}]"); val tok = JSONObject(get("$H/negotiate?clientProtocol=2.1&connectionData=$cd")).getString("ConnectionToken")
        val q = "transport=webSockets&clientProtocol=2.1&connectionToken=${enc(tok)}&connectionData=$cd"; val f = CompletableFuture<JSONObject>()
        val ws = http.newWebSocket(Request.Builder().url("${H.replace("https", "wss")}/connect?$q").build(), object : WebSocketListener() {
            override fun onMessage(webSocket: WebSocket, text: String) { val m = JSONObject(text)
                if (m.has("S")) { runCatching { get("$H/start?$q") }; webSocket.send("""{"H":"streaming","M":"GetData2","A":["F1 Academy",["data","sessionfeed","trackfeed"]],"I":1}""") }
                m.optJSONObject("R")?.let { f.complete(it) } }
            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) { f.completeExceptionally(t) }
        })
        try { f.get(15, TimeUnit.SECONDS) } finally { ws.cancel() }
    }.getOrNull()

    private fun utc(s: String) = runCatching { LocalDateTime.parse(s.removeSuffix("Z")).toInstant(ZoneOffset.UTC).toEpochMilli() }.getOrDefault(0L)
    /** null when nothing is running or Ella is not in the session */
    fun parse(r: JSONObject, now: Long = System.currentTimeMillis()): Live? {
        val d = r.optJSONArray("data") ?: return null; val ss = r.optJSONArray("sessionfeed"); val st = ss?.optJSONObject(1)?.optString("Value") ?: ""
        val age = now - maxOf(utc(d.optString(0)), utc(ss?.optString(0) ?: "")); val done = st.startsWith("Fin")
        if (!(st == "Started" || st == "Aborted" || done) || age > (if (done) 60 else 15) * 60_000L) return null
        val l = d.optJSONObject(2) ?: return null; val all = l.keys().asSequence().map { l.getJSONObject(it) }.sortedBy { it.optString("Number").toIntOrNull() ?: 99 }.toList()
        val n = { o: JSONObject -> o.optJSONObject("driver")?.optString("FullName") ?: "" }; val i = all.indexOfFirst { plain(n(it)).contains("HAKKINEN") }; if (i < 0) return null
        val e = all[i]; val v = { k: String -> e.optJSONObject(k)?.optString("Value") ?: "" }; val s = e.optJSONObject("status"); val race = d.optJSONObject(1)?.optString("Session") == "Race"
        val flag = when (r.optJSONArray("trackfeed")?.optJSONObject(1)?.optString("Value")) { "2" -> "Žlutá vlajka"; "4" -> "Safety car"; "5" -> "Červená vlajka"; "6" -> "Virtuální SC"; else -> "" }
        return Live(i + 1, v(if (race) "gap" else "gapP"), v("laps"), v("last"), all.getOrNull(i - 1)?.let { nice(n(it)) } ?: "", all.getOrNull(i + 1)?.let { nice(n(it)) } ?: "", race, if (done) "V cíli" else flag, done, if (s?.optInt("Retired") == 1) "odstoupila" else if (s?.optInt("InPit") == 1) "v boxech" else "")
    }
}
