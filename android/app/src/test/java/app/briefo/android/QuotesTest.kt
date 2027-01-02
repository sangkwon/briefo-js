package app.briefo.android

import java.time.Instant
import java.time.ZoneId
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class QuotesTest {
    @Test
    fun parsesServerResponse() {
        val quotes = parseQuotes(
            """{"asOf":"2027-01-02T05:23:00.000Z",
              "indexes":[{"name":"나스닥 100","price":"27,264.36","changePct":"-1.06%","tone":-1,"link":"https://m.stock.naver.com/x"}],
              "stocks":[
                {"name":"삼성전자","price":"176,100","changePct":"+1.20%","tone":1,"link":"http://example.com","chart":{"base":1,"lines":[[[0,0.5],[0.1,0]],[[1,0.75]]]}},
                {"name":"NVDA","price":"-","changePct":"-","tone":0,"link":null,"chart":null}]}""",
        )
        assertEquals("나스닥 100", quotes.indexes.single().name)
        val (samsung, nvda) = quotes.stocks
        assertEquals(Chart(1f, listOf(listOf(Point(0f, 0.5f), Point(0.1f, 0f)), listOf(Point(1f, 0.75f)))), samsung.chart)
        assertNull("https가 아닌 주소는 열지 않는다", samsung.link)
        assertEquals(Quote("NVDA", "-", "-", 0, null, null), nvda)
    }

    @Test
    fun asOfShowsDateOnlyWhenNotToday() {
        val seoul = ZoneId.of("Asia/Seoul")
        val asOf = Instant.parse("2027-01-02T05:23:00Z")
        assertEquals("14:23 기준", asOfLabel(asOf, Instant.parse("2027-01-02T14:59:00Z"), seoul))
        assertEquals("1/2 14:23 기준", asOfLabel(asOf, Instant.parse("2027-01-02T15:01:00Z"), seoul))
    }
}
