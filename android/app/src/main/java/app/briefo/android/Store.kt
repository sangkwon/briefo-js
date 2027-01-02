package app.briefo.android

import android.content.Context
import androidx.core.content.edit
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

enum class Status { IDLE, REFRESHING, FAILED }

/** quotes가 null이면 아직 받은 시세가 없다 */
data class WidgetState(val connected: Boolean, val quotes: Quotes?, val status: Status)

/**
 * 위젯 토큰과 마지막으로 받은 시세. 앱 전용 저장소에 두며 백업하지 않는다.
 * 떠 있는 위젯 세션은 [state]를 구독해 다시 그린다.
 */
class Store private constructor(context: Context) {
    private val prefs = context.getSharedPreferences("briefo", Context.MODE_PRIVATE)
    private val flow = MutableStateFlow(WidgetState(token != null, savedQuotes(), Status.IDLE))
    val state: StateFlow<WidgetState> = flow

    val token: String? get() = prefs.getString(TOKEN, null)

    private fun savedQuotes() = prefs.getString(QUOTES, null)?.let { runCatching { parseQuotes(it) }.getOrNull() }

    @Synchronized
    fun connect(token: String) {
        prefs.edit { clear().putString(TOKEN, token) }
        flow.value = WidgetState(connected = true, quotes = null, status = Status.IDLE)
    }

    @Synchronized
    fun disconnect() {
        prefs.edit { clear() }
        flow.value = WidgetState(connected = false, quotes = null, status = Status.IDLE)
    }

    /** 조회하는 사이에 연결이 바뀌었으면 이전 계정의 시세는 버린다 */
    @Synchronized
    fun save(forToken: String, json: String, quotes: Quotes) {
        if (token != forToken) return
        prefs.edit { putString(QUOTES, json) }
        flow.value = WidgetState(connected = true, quotes = quotes, status = Status.IDLE)
    }

    @Synchronized
    fun setStatus(status: Status) {
        flow.value = flow.value.copy(status = status)
    }

    companion object {
        private const val TOKEN = "token"
        private const val QUOTES = "quotes"

        @Volatile private var instance: Store? = null

        fun get(context: Context): Store =
            instance ?: synchronized(this) { instance ?: Store(context.applicationContext).also { instance = it } }
    }
}
