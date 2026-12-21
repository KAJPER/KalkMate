package pl.kalkmate.app.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import pl.kalkmate.app.MainActivity
import pl.kalkmate.app.R
import pl.kalkmate.proto.SolveEvt

/**
 * Usługa pierwszoplanowa `connectedDevice` (15.2, A3): utrzymuje proces przy życiu, gdy kalkulator
 * jest połączony — dzięki temu „Internet przez telefon” działa przy wygaszonym ekranie.
 * Powiadomienia nie zawierają treści zadań (tylko fazy z `evt solve`).
 */
class LinkService : Service() {
    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        ensureChannels(this)
        val n = ongoing(this, getString(R.string.notif_connected))
        try {
            ServiceCompat.startForeground(
                this, NOTIF_ID, n,
                if (Build.VERSION.SDK_INT >= 29) ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE else 0,
            )
        } catch (e: Exception) {
            // Np. ForegroundServiceStartNotAllowedException przy starcie z tła — połączenie działa dalej bez usługi.
            stopSelf()
        }
        return START_NOT_STICKY
    }

    companion object {
        private const val CH_LINK = "link"
        private const val CH_SOLVE = "solve"
        private const val NOTIF_ID = 1
        private const val NOTIF_SOLVE = 2

        fun start(ctx: Context) {
            runCatching { ContextCompat.startForegroundService(ctx, Intent(ctx, LinkService::class.java)) }
        }

        fun stop(ctx: Context) { ctx.stopService(Intent(ctx, LinkService::class.java)) }

        private fun ensureChannels(ctx: Context) {
            if (Build.VERSION.SDK_INT < 26) return
            val nm = ctx.getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(NotificationChannel(CH_LINK, ctx.getString(R.string.notif_channel_link), NotificationManager.IMPORTANCE_LOW))
            nm.createNotificationChannel(NotificationChannel(CH_SOLVE, ctx.getString(R.string.notif_channel_solve), NotificationManager.IMPORTANCE_DEFAULT))
        }

        private fun contentIntent(ctx: Context) = PendingIntent.getActivity(
            ctx, 0, Intent(ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

        private fun ongoing(ctx: Context, text: String): Notification =
            NotificationCompat.Builder(ctx, CH_LINK)
                .setSmallIcon(R.drawable.ic_stat_link)
                .setContentTitle(ctx.getString(R.string.app_name))
                .setContentText(text)
                .setOngoing(true)
                .setContentIntent(contentIntent(ctx))
                .setCategory(NotificationCompat.CATEGORY_SERVICE)
                .build()

        /** Powiadomienie lokalne „Kalkulator wysyła zadanie przez telefon” (10.3) — bez treści. */
        fun onSolve(ctx: Context, e: SolveEvt) {
            if (e.transport != "ble") return
            ensureChannels(ctx)
            val nm = NotificationManagerCompat.from(ctx)
            if (!nm.areNotificationsEnabled()) return
            val text = when (e.phase) {
                "connecting", "sending" -> ctx.getString(R.string.notif_solve_sending)
                "waiting" -> ctx.getString(R.string.notif_solve_waiting)
                "done" -> ctx.getString(R.string.notif_solve_done)
                "queued" -> ctx.getString(R.string.notif_solve_queued)
                else -> ctx.getString(R.string.notif_solve_error)
            }
            val n = NotificationCompat.Builder(ctx, CH_SOLVE)
                .setSmallIcon(R.drawable.ic_stat_link)
                .setContentTitle(ctx.getString(R.string.notif_solve_title))
                .setContentText(text)
                .setOnlyAlertOnce(true)
                .setAutoCancel(e.phase == "done")
                .setContentIntent(contentIntent(ctx))
                .build()
            try {
                @Suppress("MissingPermission")
                nm.notify(NOTIF_SOLVE, n)
            } catch (_: SecurityException) {
            }
        }
    }
}
