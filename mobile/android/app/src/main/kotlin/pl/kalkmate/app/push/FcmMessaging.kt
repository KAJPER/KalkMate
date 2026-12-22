package pl.kalkmate.app.push

import android.content.Context
import com.google.android.gms.tasks.Task
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.messaging.FirebaseMessaging
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull
import pl.kalkmate.app.BuildConfig
import java.io.IOException
import kotlin.coroutines.resume

/** Identyfikatory projektu Firebase podane przy budowaniu (README, „Powiadomienia push”). */
data class FcmConfig(val projectId: String, val appId: String, val apiKey: String, val senderId: String) {
    val complete: Boolean get() = listOf(projectId, appId, apiKey, senderId).none { it.isBlank() }

    companion object {
        val fromBuild get() = FcmConfig(BuildConfig.FCM_PROJECT_ID, BuildConfig.FCM_APP_ID, BuildConfig.FCM_API_KEY, BuildConfig.FCM_SENDER_ID)
    }
}

/**
 * Firebase Cloud Messaging bez google-services. Samo [FirebaseApp.initializeApp] nie łączy się z siecią —
 * token (i identyfikator instalacji Firebase) powstaje dopiero w [token], po zalogowaniu i zgodzie.
 */
@Suppress("DEPRECATION") // getToken/deleteToken: serwer wysyła na token FCM (HTTP v1 `token`), nie na nowszy FID z register()
class FcmMessaging(ctx: Context, config: FcmConfig = FcmConfig.fromBuild) : PushMessaging {
    override val available: Boolean = config.complete && runCatching {
        if (FirebaseApp.getApps(ctx).isEmpty()) {
            FirebaseApp.initializeApp(
                ctx,
                FirebaseOptions.Builder()
                    .setProjectId(config.projectId)
                    .setApplicationId(config.appId)
                    .setApiKey(config.apiKey)
                    .setGcmSenderId(config.senderId)
                    .build(),
            )
        }
    }.isSuccess

    override suspend fun token(): String = FirebaseMessaging.getInstance().token.await()

    override suspend fun deleteToken() { FirebaseMessaging.getInstance().deleteToken().await() }

    override fun setAutoInit(enabled: Boolean) { FirebaseMessaging.getInstance().isAutoInitEnabled = enabled }

    private suspend fun <T> Task<T>.await(): T {
        val r = withTimeoutOrNull(TIMEOUT_MS) {
            suspendCancellableCoroutine<Result<T>> { c ->
                addOnCompleteListener { t ->
                    if (c.isActive) c.resume(if (t.isSuccessful) Result.success(t.result) else Result.failure(t.exception ?: IOException("FCM")))
                }
            }
        } ?: throw IOException("FCM: brak odpowiedzi")
        return r.getOrThrow()
    }

    private companion object { const val TIMEOUT_MS = 30_000L }
}
