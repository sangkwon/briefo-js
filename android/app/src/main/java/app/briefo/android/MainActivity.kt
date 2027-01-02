package app.briefo.android

import android.app.Activity
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowInsets
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import androidx.core.net.toUri
import androidx.glance.appwidget.GlanceAppWidgetManager
import androidx.glance.appwidget.updateAll
import java.io.IOException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** 일회용 코드로 연결하고 해제하는 화면. 시세는 위젯에서 본다 */
class MainActivity : Activity() {
    private val scope: CoroutineScope = MainScope()
    private val store by lazy { Store.get(this) }

    private val message by lazy { findViewById<TextView>(R.id.message) }
    private val code by lazy { findViewById<EditText>(R.id.code) }
    private val error by lazy { findViewById<TextView>(R.id.error) }
    private val primary by lazy { findViewById<Button>(R.id.primary) }
    private val disconnect by lazy { findViewById<Button>(R.id.disconnect) }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        fitSystemBars(findViewById(R.id.root))
        primary.setOnClickListener { if (store.token == null) connect() else addWidget() }
        disconnect.setOnClickListener { confirmDisconnect() }
        findViewById<Button>(R.id.dashboard).setOnClickListener {
            try {
                startActivity(Intent(Intent.ACTION_VIEW, BuildConfig.BASE_URL.toUri()))
            } catch (_: ActivityNotFoundException) {
                showError(BuildConfig.BASE_URL)
            }
        }
        code.setOnEditorActionListener { _, action, _ ->
            if (action == EditorInfo.IME_ACTION_DONE) connect()
            action == EditorInfo.IME_ACTION_DONE
        }
        // 위젯 갱신 중에 연결이 끊겨도(대시보드에서 해제) 화면이 따라간다
        scope.launch { store.state.collect { render(it.connected) } }
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }

    private fun render(connected: Boolean) {
        message.setText(if (connected) R.string.connected else R.string.intro)
        code.visibility = if (connected) View.GONE else View.VISIBLE
        disconnect.visibility = if (connected) View.VISIBLE else View.GONE
        primary.setText(if (connected) R.string.add_widget else R.string.connect)
        primary.visibility = if (connected && !canPinWidget()) View.GONE else View.VISIBLE
    }

    private fun showError(text: String?) {
        error.text = text
        error.visibility = if (text == null) View.GONE else View.VISIBLE
    }

    private fun connect() {
        if (!primary.isEnabled) return
        val entered = code.text.toString()
        request(R.string.connecting) {
            store.connect(withContext(Dispatchers.IO) { Api.connect(entered, "${Build.MANUFACTURER} ${Build.MODEL}") })
            code.text.clear()
            getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(code.windowToken, 0)
            afterConnectionChange()
            RefreshWorker.now(this)
        }
    }

    private fun confirmDisconnect() {
        AlertDialog.Builder(this)
            .setMessage(R.string.disconnect_confirm)
            .setNegativeButton(R.string.cancel, null)
            .setPositiveButton(R.string.disconnect) { _, _ ->
                request(null) {
                    val token = store.token ?: return@request
                    try {
                        withContext(Dispatchers.IO) { Api.disconnect(token) }
                    } catch (e: ApiException) {
                        if (e.code != 401) throw e // 이미 해제된 토큰이면 기기에서만 지우면 된다
                    }
                    store.disconnect()
                    afterConnectionChange()
                }
            }
            .show()
    }

    private suspend fun afterConnectionChange() {
        BriefoWidget().updateAll(applicationContext)
        RefreshWorker.schedule(applicationContext)
    }

    /** 버튼을 잠그고 서버 요청을 실행한다. 실패하면 이유를 보여준다 */
    private fun request(busyLabel: Int?, block: suspend () -> Unit) {
        showError(null)
        primary.isEnabled = false
        disconnect.isEnabled = false
        busyLabel?.let(primary::setText)
        scope.launch {
            try {
                block()
            } catch (e: ApiException) {
                showError(e.message)
            } catch (_: IOException) {
                showError(getString(R.string.network_error))
            } finally {
                primary.isEnabled = true
                disconnect.isEnabled = true
                render(store.token != null)
            }
        }
    }

    private fun canPinWidget() = getSystemService(android.appwidget.AppWidgetManager::class.java).isRequestPinAppWidgetSupported

    private fun addWidget() {
        scope.launch { GlanceAppWidgetManager(this@MainActivity).requestPinGlanceAppWidget(BriefoWidgetReceiver::class.java) }
    }

    /** Android 15부터 화면이 시스템 바 아래까지 그려지므로 그만큼 안쪽으로 민다 */
    private fun fitSystemBars(root: View) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return
        root.setOnApplyWindowInsetsListener { view, insets ->
            val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsets.CONSUMED
        }
    }
}
