package cz.jakub.ellalive
import android.app.Activity; import android.graphics.Bitmap; import android.os.Bundle; import android.util.Log; import org.json.JSONObject; import java.io.File; import java.time.*; import kotlin.concurrent.thread
/** Draws the widget in several sizes from the real Las Vegas 2026 data, with one driver renamed. */
class TestActivity : Activity() { override fun onCreate(b: Bundle?) { super.onCreate(b); thread {
    val raw = assets.open("snap.json").bufferedReader().readText(); val now = LocalDateTime.parse("2026-11-22T00:50:00").toInstant(ZoneOffset.UTC).toEpochMilli()
    val fake = { JSONObject(raw.replace("Emma FELBERMAYR", "Ella HÄKKINEN").replace("Finalised", "Started").replace("2026-11-22T00:5", "2026-11-22T00:4")) }
    val l = Feed.parse(fake(), now); Log.i("ELLATEST", "bez Elly=${Feed.parse(JSONObject(raw), now + 600000)} stare=${Feed.parse(fake())} P=${l?.pos} gap=${l?.gap} kolo=${l?.laps} pred=${l?.ahead} za=${l?.behind} flag=${l?.flag}")
    val s = Feed.snapshot(); Log.i("ELLATEST", "server odpovedel=${s != null} aut=${s?.getJSONArray("data")?.getJSONObject(2)?.length()} sessions=${Feed.sessions(this)}")
    val day = LocalDate.of(2027, 11, 20); for ((w, h) in listOf(160 to 160, 340 to 160, 340 to 75, 620 to 300)) { for ((n, x, d) in listOf(Triple("live", l, day), Triple("idle", null, LocalDate.of(2027, 3, 10)))) Art.render(this, w, h, 2f, x, d).first.compress(Bitmap.CompressFormat.PNG, 90, File(getExternalFilesDir(null), "$n-$w-$h.png").outputStream()) }
    Log.i("ELLATEST", "HOTOVO") } } }
