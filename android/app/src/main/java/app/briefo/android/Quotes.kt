package app.briefo.android

import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import org.json.JSONArray
import org.json.JSONObject

/** GET /api/widget 응답. 숫자 서식은 서버가 정하고 앱은 그대로 그린다 (lib/widget.js) */
data class Quotes(val asOf: Instant, val indexes: List<Quote>, val stocks: List<Quote>)

/** tone: 상승 1, 보합 0, 하락 -1 */
data class Quote(val name: String, val price: String, val changePct: String, val tone: Int, val link: String?, val chart: Chart?)

/** 0~1 좌표의 당일 그래프. y는 아래가 1. base는 전일 종가 */
data class Chart(val base: Float?, val lines: List<List<Point>>)

data class Point(val x: Float, val y: Float)

fun parseQuotes(json: String): Quotes {
    val root = JSONObject(json)
    return Quotes(
        asOf = Instant.parse(root.getString("asOf")),
        indexes = root.getJSONArray("indexes").objects().map(::parseQuote),
        stocks = root.getJSONArray("stocks").objects().map(::parseQuote),
    )
}

private fun parseQuote(o: JSONObject) = Quote(
    name = o.getString("name"),
    price = o.getString("price"),
    changePct = o.getString("changePct"),
    tone = o.getInt("tone"),
    // 위젯에서 여는 주소이므로 https만 받는다
    link = if (o.isNull("link")) null else o.getString("link").takeIf { it.startsWith("https://") },
    chart = o.optJSONObject("chart")?.let(::parseChart),
)

private fun parseChart(o: JSONObject): Chart {
    val lines = o.getJSONArray("lines")
    return Chart(
        base = if (o.isNull("base")) null else o.getDouble("base").toFloat(),
        lines = List(lines.length()) { i ->
            val line = lines.getJSONArray(i)
            List(line.length()) { j ->
                val p = line.getJSONArray(j)
                Point(p.getDouble(0).toFloat(), p.getDouble(1).toFloat())
            }
        },
    )
}

private fun JSONArray.objects() = List(length()) { getJSONObject(it) }

private val TIME = DateTimeFormatter.ofPattern("HH:mm")
private val DATE_TIME = DateTimeFormatter.ofPattern("M/d HH:mm")

/** "14:23 기준". 오늘이 아니면 날짜를 붙여 오래된 값임을 알린다 */
fun asOfLabel(asOf: Instant, now: Instant = Instant.now(), zone: ZoneId = ZoneId.systemDefault()): String {
    val at = asOf.atZone(zone)
    val today = at.toLocalDate() == now.atZone(zone).toLocalDate()
    return "${at.format(if (today) TIME else DATE_TIME)} 기준"
}
