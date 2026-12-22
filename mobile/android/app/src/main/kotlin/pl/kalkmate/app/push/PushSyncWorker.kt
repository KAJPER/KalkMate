package pl.kalkmate.app.push

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import pl.kalkmate.app.KalkMateApp
import java.util.concurrent.TimeUnit

/** Ponawia rejestrację / wyrejestrowanie telefonu, gdy nie było sieci. Kolejna próba i tak przy starcie aplikacji. */
class PushSyncWorker(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {
    override suspend fun doWork(): Result = when ((applicationContext as KalkMateApp).graph.push.sync()) {
        PushCenter.SyncResult.Done -> Result.success()
        PushCenter.SyncResult.Retry -> if (runAttemptCount < MAX_RETRIES) Result.retry() else Result.failure()
    }

    companion object {
        private const val NAME = "push-sync"
        private const val MAX_RETRIES = 8

        fun enqueue(ctx: Context) {
            val req = OneTimeWorkRequestBuilder<PushSyncWorker>()
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build()
            WorkManager.getInstance(ctx).enqueueUniqueWork(NAME, ExistingWorkPolicy.REPLACE, req)
        }
    }
}
