package pl.kalkmate.app.push

import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import pl.kalkmate.app.KalkMateApp

/** Odbiór wiadomości data-only z FCM. Usługa nieeksportowana; treść wiadomości traktujemy jak niezaufaną. */
class KmMessagingService : FirebaseMessagingService() {
    private val push get() = (applicationContext as KalkMateApp).graph.push

    @Deprecated("Token FCM zgodnie z kontraktem serwera — patrz FcmMessaging")
    override fun onNewToken(token: String) = push.onNewToken()

    override fun onMessageReceived(message: RemoteMessage) {
        val m = PushMessage.parse(message.data) ?: return
        if (push.accepts(m)) PushNotifier(applicationContext).show(m)
    }
}
