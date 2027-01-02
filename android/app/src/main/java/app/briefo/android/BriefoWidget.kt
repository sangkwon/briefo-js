package app.briefo.android

import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.net.toUri
import androidx.glance.ColorFilter
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalContext
import androidx.glance.action.ActionParameters
import androidx.glance.action.actionStartActivity
import androidx.glance.action.clickable
import androidx.glance.appwidget.CircularProgressIndicator
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.action.ActionCallback
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.appWidgetBackground
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.lazy.LazyColumn
import androidx.glance.appwidget.lazy.items
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.color.ColorProvider
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.ContentScale
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider as GlanceColor
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

private const val CHART_WIDTH = 64
private const val CHART_HEIGHT = 20

// 색은 app/globals.css 와 맞춘다 (밝은 화면, 어두운 화면)
private val card = ColorProvider(Color(0xFFFFFFFF), Color(0xFF171A21))
private val textColor = ColorProvider(Color(0xFF16181D), Color(0xFFE6E8EC))
private val muted = ColorProvider(Color(0xFF6B7280), Color(0xFF9AA1AD))
private val border = ColorProvider(Color(0xFFE5E7EB), Color(0xFF2A2F3A))
private val up = ColorProvider(Color(0xFFD92D20), Color(0xFFF04438))
private val down = ColorProvider(Color(0xFF1D4ED8), Color(0xFF4F8BFF))
private fun toneColor(tone: Int) = if (tone > 0) up else if (tone < 0) down else muted

private fun open(url: String) = actionStartActivity(Intent(Intent.ACTION_VIEW, url.toUri()))

private fun GlanceModifier.opens(link: String?) = if (link == null) this else clickable(open(link))

/** 지수 3개와 관심종목 2열. 넘치는 종목은 스크롤한다 (#82) */
class BriefoWidget : GlanceAppWidget() {
    override val sizeMode = SizeMode.Single

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val store = Store.get(context)
        provideContent {
            val state by store.state.collectAsState()
            WidgetContent(state)
        }
    }
}

@Composable
private fun WidgetContent(state: WidgetState) {
    val corner = if (Build.VERSION.SDK_INT >= 31) GlanceModifier.cornerRadius(android.R.dimen.system_app_widget_background_radius) else GlanceModifier
    Column(corner.fillMaxSize().appWidgetBackground().background(card).padding(start = 16.dp, end = 16.dp, top = 8.dp)) {
        val quotes = state.quotes
        when {
            !state.connected -> Notice("앱에서 코드를 입력해 연결하세요", GlanceModifier.clickable(actionStartActivity<MainActivity>()))
            quotes == null && state.status == Status.FAILED ->
                Notice("시세를 불러오지 못했습니다. 눌러서 다시 시도", GlanceModifier.clickable(actionRunCallback<RefreshAction>()))
            quotes == null -> Notice("시세를 불러오는 중…")
            else -> {
                Header(asOfLabel(quotes.asOf), state.status)
                Indexes(quotes.indexes)
                Divider()
                Stocks(quotes.stocks, GlanceModifier.defaultWeight())
            }
        }
    }
}

@Composable
private fun Notice(message: String, modifier: GlanceModifier = GlanceModifier) {
    Box(modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Text(message, style = TextStyle(color = muted, fontSize = 14.sp))
    }
}

@Composable
private fun Header(asOf: String, status: Status) {
    Row(GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(
            "Briefo",
            GlanceModifier.defaultWeight().clickable(open(BuildConfig.BASE_URL)),
            TextStyle(color = textColor, fontSize = 14.sp, fontWeight = FontWeight.Bold),
        )
        Text(if (status == Status.FAILED) "갱신 실패 · $asOf" else asOf, style = TextStyle(color = muted, fontSize = 12.sp), maxLines = 1)
        // 누르기 쉽게 아이콘보다 넓은 영역을 준다
        Box(GlanceModifier.size(36.dp, 34.dp).clickable(actionRunCallback<RefreshAction>()), contentAlignment = Alignment.CenterEnd) {
            if (status == Status.REFRESHING) CircularProgressIndicator(GlanceModifier.size(14.dp), muted)
            else Image(ImageProvider(R.drawable.ic_refresh), "새로고침", GlanceModifier.size(14.dp), colorFilter = ColorFilter.tint(muted))
        }
    }
}

/** 한글과 영문은 글꼴 높이가 달라, 세로 묶음 대신 줄 단위로 놓아야 숫자가 나란해진다 */
@Composable
private fun Indexes(indexes: List<Quote>) {
    Column(GlanceModifier.fillMaxWidth().padding(bottom = 9.dp)) {
        IndexRow(indexes) { quote, modifier -> Label(quote.name, 12.sp, FontWeight.Normal, muted, modifier) }
        IndexRow(indexes) { quote, modifier -> Price(quote, modifier) }
        IndexRow(indexes) { quote, modifier -> Percent(quote, modifier) }
    }
}

@Composable
private fun IndexRow(indexes: List<Quote>, cell: @Composable (Quote, GlanceModifier) -> Unit) {
    Row(GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        indexes.forEach { cell(it, GlanceModifier.defaultWeight().opens(it.link)) }
    }
}

@Composable
private fun Stocks(stocks: List<Quote>, modifier: GlanceModifier) {
    val rows = stocks.chunked(2)
    LazyColumn(modifier.fillMaxWidth()) {
        items(rows) { row ->
            Row(GlanceModifier.fillMaxWidth()) {
                Stock(row[0], GlanceModifier.defaultWeight())
                Spacer(GlanceModifier.width(20.dp))
                if (row.size > 1) Stock(row[1], GlanceModifier.defaultWeight()) else Spacer(GlanceModifier.defaultWeight())
            }
        }
    }
}

@Composable
private fun Stock(quote: Quote, modifier: GlanceModifier) {
    Column(modifier.opens(quote.link)) {
        Row(GlanceModifier.fillMaxWidth().padding(top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(
                quote.name,
                GlanceModifier.defaultWeight().padding(end = 6.dp),
                TextStyle(color = muted, fontSize = 13.sp, fontWeight = FontWeight.Medium),
                maxLines = 1,
            )
            Sparkline(quote)
        }
        Row(GlanceModifier.fillMaxWidth().padding(bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            Price(quote, GlanceModifier.defaultWeight())
            Percent(quote)
        }
        Divider()
    }
}

@Composable
private fun Price(quote: Quote, modifier: GlanceModifier = GlanceModifier) =
    Label(quote.price, 16.sp, FontWeight.Bold, textColor, modifier)

@Composable
private fun Percent(quote: Quote, modifier: GlanceModifier = GlanceModifier) =
    Label(quote.changePct, 13.sp, FontWeight.Medium, toneColor(quote.tone), modifier)

@Composable
private fun Label(text: String, size: TextUnit, weight: FontWeight, color: GlanceColor, modifier: GlanceModifier = GlanceModifier) =
    Text(text, modifier, TextStyle(color = color, fontSize = size, fontWeight = weight), maxLines = 1)

@Composable
private fun Sparkline(quote: Quote) {
    val size = GlanceModifier.size(CHART_WIDTH.dp, CHART_HEIGHT.dp)
    val chart = quote.chart ?: return Spacer(size)
    val density = LocalContext.current.resources.displayMetrics.density
    val width = (CHART_WIDTH * density).toInt()
    val height = (CHART_HEIGHT * density).toInt()
    Box(size) {
        chart.base?.let {
            Image(ImageProvider(baseBitmap(it, width, height, density)), null, size, ContentScale.FillBounds, ColorFilter.tint(muted))
        }
        Image(
            ImageProvider(lineBitmap(chart, width, height, density)),
            "${quote.name} 당일 추세",
            size,
            ContentScale.FillBounds,
            ColorFilter.tint(toneColor(quote.tone)),
        )
    }
}

@Composable
private fun Divider() = Spacer(GlanceModifier.fillMaxWidth().height(1.dp).background(border))

class RefreshAction : ActionCallback {
    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) {
        RefreshWorker.now(context)
    }
}

class BriefoWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget = BriefoWidget()

    override fun onUpdate(context: Context, appWidgetManager: android.appwidget.AppWidgetManager, appWidgetIds: IntArray) {
        super.onUpdate(context, appWidgetManager, appWidgetIds)
        // 위젯을 처음 놓았을 때와 재부팅·앱 업데이트 뒤
        RefreshWorker.now(context)
        reschedule(context)
    }

    override fun onDisabled(context: Context) {
        super.onDisabled(context)
        reschedule(context)
    }

    private fun reschedule(context: Context) {
        val pending = goAsync()
        CoroutineScope(Dispatchers.Default).launch {
            try {
                RefreshWorker.schedule(context)
            } finally {
                pending?.finish()
            }
        }
    }
}
