package pl.kalkmate.app.push

import android.Manifest
import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import android.content.pm.PackageManager
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import pl.kalkmate.app.MainActivity

@RunWith(AndroidJUnit4::class)
@Config(sdk = [35], qualifiers = "pl")
class PushNotifierTest {
    private val ctx get() = ApplicationProvider.getApplicationContext<Context>()
    private val nm get() = ctx.getSystemService(NotificationManager::class.java)
    private val msg = PushMessage.parse(
        mapOf("type" to "order_paid", "category" to "orders", "title" to "Płatność przyjęta", "body" to "Zamówienie KM-123 (699 zł) jest opłacone.", "orderId" to "ord1"),
    )!!

    private fun grant() = shadowOf(ctx as android.app.Application).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)

    @Test fun lockScreenShowsOnlyTitle() {
        val n = PushNotifier(ctx).build(msg)
        assertEquals(Notification.VISIBILITY_PRIVATE, n.visibility)
        assertEquals("Płatność przyjęta", n.publicVersion.extras.getString(Notification.EXTRA_TITLE))
        assertNull(n.publicVersion.extras.getCharSequence(Notification.EXTRA_TEXT))
        assertNull(n.publicVersion.contentIntent)
        assertEquals(msg.body, n.extras.getCharSequence(Notification.EXTRA_BIG_TEXT).toString())
    }

    @Test fun tapIntentIsImmutableAndExplicit() {
        val n = PushNotifier(ctx).build(msg)
        assertTrue(n.contentIntent.isImmutable)
        val i = shadowOf(n.contentIntent).savedIntent
        assertEquals(MainActivity::class.java.name, i.component!!.className)
        assertEquals("order", i.getStringExtra(MainActivity.EXTRA_SCREEN))
        assertEquals("ord1", i.getStringExtra(MainActivity.EXTRA_ORDER_ID))
    }

    @Test fun messageWithoutTargetOnlyOpensApp() {
        val i = PushIntents.intent(ctx, PushMessage.parse(mapOf("type" to "order_paid", "title" to "x", "orderId" to "../x"))!!)
        assertEquals(MainActivity::class.java.name, i.component!!.className)
        assertNull(i.extras)
    }

    @Test fun ordersHaveSeparateTapTargets() {
        val other = PushMessage.parse(mapOf("type" to "order_paid", "title" to "x", "orderId" to "ord2"))!!
        val a = PushIntents.pending(ctx, msg)
        val b = PushIntents.pending(ctx, other)
        assertEquals("ord1", shadowOf(a).savedIntent.getStringExtra(MainActivity.EXTRA_ORDER_ID))
        assertEquals("ord2", shadowOf(b).savedIntent.getStringExtra(MainActivity.EXTRA_ORDER_ID))
    }

    @Test fun showsOnLocalisedChannelAndReplacesDuplicate() {
        grant()
        PushNotifier(ctx).show(msg)
        PushNotifier(ctx).show(msg)
        assertEquals(1, nm.activeNotifications.size)
        assertEquals("Zamówienia i przesyłki", nm.getNotificationChannel("push_orders").name)
        assertEquals("push_orders", nm.activeNotifications[0].notification.channelId)
    }

    @Test fun withoutPermissionNothingIsShown() {
        assertFalse(PushNotifier(ctx).allowed())
        PushNotifier(ctx).show(msg)
        assertEquals(0, nm.activeNotifications.size)
    }

    @Test @Config(sdk = [32]) fun olderAndroidNeedsNoRuntimePermission() = assertTrue(PushNotifier(ctx).allowed())

    /** Obietnica z polityki prywatności: bez identyfikatora reklamowego i analityki, FCM domyślnie wyłączony. */
    @Test fun manifestIsPrivate() {
        val pm = ctx.packageManager
        val info = pm.getPackageInfo(ctx.packageName, PackageManager.GET_PERMISSIONS or PackageManager.GET_SERVICES or PackageManager.GET_PROVIDERS or PackageManager.GET_RECEIVERS)
        assertTrue(info.requestedPermissions!!.none { it.contains("AD_ID") || it.contains("ADSERVICES") || it.contains("INSTALL_REFERRER") })
        val components = (info.services.orEmpty().toList() + info.providers.orEmpty() + info.receivers.orEmpty()).map { it.name }
        assertTrue(components.none { it.contains("measurement") || it.contains("crashlytics") || it.contains("FirebaseInitProvider") })
        assertFalse(info.services!!.first { it.name.endsWith("KmMessagingService") }.exported)
        val meta = pm.getApplicationInfo(ctx.packageName, PackageManager.GET_META_DATA).metaData
        assertFalse(meta.getBoolean("firebase_messaging_auto_init_enabled", true))
        assertFalse(meta.getBoolean("delivery_metrics_exported_to_big_query_enabled", true))
    }

    @Test fun configMustBeComplete() {
        assertTrue(FcmConfig("p", "1:2:android:3", "k", "2").complete)
        assertFalse(FcmConfig("p", "", "k", "2").complete)
        assertFalse(FcmMessaging(ctx, FcmConfig("", "", "", "")).available)
    }
}
