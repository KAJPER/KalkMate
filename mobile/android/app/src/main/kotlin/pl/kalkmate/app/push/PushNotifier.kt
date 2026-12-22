package pl.kalkmate.app.push

import android.Manifest
import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import pl.kalkmate.app.MainActivity
import pl.kalkmate.app.R

/** Kanały i wyświetlanie powiadomień push. */
class PushNotifier(private val ctx: Context) {
    private val nm = NotificationManagerCompat.from(ctx)

    fun allowed(): Boolean = nm.areNotificationsEnabled() && (
        Build.VERSION.SDK_INT < 33 ||
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        )

    /** Tworzy kanały albo odświeża ich nazwy (np. po zmianie języka). */
    fun ensureChannels() = nm.createNotificationChannels(
        PushCategory.entries.map { c ->
            NotificationChannel(channelId(c), ctx.getString(c.titleRes), NotificationManager.IMPORTANCE_DEFAULT).apply {
                description = ctx.getString(c.textRes)
                lockscreenVisibility = Notification.VISIBILITY_PRIVATE
            }
        },
    )

    @SuppressLint("MissingPermission") // sprawdzone w allowed()
    fun show(m: PushMessage) {
        if (!allowed()) return
        ensureChannels()
        nm.notify(m.tag, NOTIFICATION_ID, build(m))
    }

    fun build(m: PushMessage): Notification {
        // Ekran blokady z ukrytymi treściami: sam tytuł, bez numeru zamówienia i kwoty.
        val public = base(m).build()
        return base(m)
            .setContentText(m.body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(m.body))
            .setContentIntent(PushIntents.pending(ctx, m))
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(public)
            .build()
    }

    private fun base(m: PushMessage) = NotificationCompat.Builder(ctx, channelId(m.category))
        .setSmallIcon(R.drawable.ic_stat_push)
        .setColor(ContextCompat.getColor(ctx, R.color.km_push_accent))
        .setContentTitle(m.title)
        .setCategory(if (m.category == PushCategory.Orders) NotificationCompat.CATEGORY_STATUS else NotificationCompat.CATEGORY_RECOMMENDATION)
        .setAutoCancel(true)

    companion object {
        private const val NOTIFICATION_ID = 4200
        fun channelId(c: PushCategory) = "push_${c.key}"
    }
}

/** Stuknięcie w powiadomienie: jawna intencja do MainActivity, która i tak sprawdza dane od nowa ([pl.kalkmate.app.ui.AppViewModel.openLink]). */
object PushIntents {
    fun intent(ctx: Context, m: PushMessage): Intent = when (val t = m.target) {
        is PushTarget.Order -> MainActivity.openIntent(ctx, "order", t.id)
        PushTarget.Orders -> MainActivity.openIntent(ctx, "order")
        PushTarget.Tokens -> MainActivity.openIntent(ctx, "tokens")
        PushTarget.Firmware -> MainActivity.openIntent(ctx, "firmware")
        null -> Intent(ctx, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    }

    /** Kod z typu i zamówienia — bez tego nowsze powiadomienie podmieniłoby cel starszego. */
    fun pending(ctx: Context, m: PushMessage): PendingIntent = PendingIntent.getActivity(
        ctx, m.tag.hashCode(), intent(ctx, m), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
}
