package app.briefo.android

import android.content.Context
import androidx.glance.appwidget.GlanceAppWidgetManager
import androidx.glance.appwidget.updateAll
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** 시세를 받아 저장하고 위젯을 다시 그린다 */
class RefreshWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val store = Store.get(applicationContext)
        val token = store.token ?: return Result.success()
        store.setStatus(Status.REFRESHING)
        BriefoWidget().updateAll(applicationContext)
        try {
            val json = withContext(Dispatchers.IO) { Api.quotes(token) }
            store.save(token, json, parseQuotes(json))
        } catch (e: CancellationException) {
            store.setStatus(Status.IDLE)
            throw e
        } catch (e: Exception) {
            // 대시보드에서 해제한 기기. 그 사이 새로 연결했으면 건드리지 않는다
            if (e is ApiException && e.code == 401 && store.token == token) store.disconnect()
            else store.setStatus(Status.FAILED)
        }
        BriefoWidget().updateAll(applicationContext)
        return Result.success() // 실패해도 다음 주기나 새로고침 버튼으로 다시 받는다
    }

    companion object {
        private const val PERIODIC = "refresh-periodic"
        private const val NOW = "refresh-now"
        private val online = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

        fun now(context: Context) {
            // 네트워크 조건을 걸지 않아, 오프라인에서 누르면 기다리지 않고 바로 실패를 표시한다
            WorkManager.getInstance(context)
                .enqueueUniqueWork(NOW, ExistingWorkPolicy.KEEP, OneTimeWorkRequestBuilder<RefreshWorker>().build())
        }

        /** 연결돼 있고 위젯이 하나라도 있을 때만 15분(WorkManager 최소 주기)마다 갱신한다 */
        suspend fun schedule(context: Context) {
            val work = WorkManager.getInstance(context)
            val placed = GlanceAppWidgetManager(context).getGlanceIds(BriefoWidget::class.java).isNotEmpty()
            if (placed && Store.get(context).token != null) {
                val request = PeriodicWorkRequestBuilder<RefreshWorker>(15, TimeUnit.MINUTES)
                    .setConstraints(online)
                    .setInitialDelay(15, TimeUnit.MINUTES)
                    .build()
                work.enqueueUniquePeriodicWork(PERIODIC, ExistingPeriodicWorkPolicy.KEEP, request)
            } else {
                work.cancelUniqueWork(PERIODIC)
            }
        }
    }
}
