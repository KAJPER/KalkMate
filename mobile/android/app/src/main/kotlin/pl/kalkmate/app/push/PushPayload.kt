package pl.kalkmate.app.push

/** Kategorie powiadomień z serwera (`/api/mobile/push/prefs`, website/src/lib/customerPush.ts). */
enum class PushCategory(val key: String) {
    Orders("orders"), Tokens("tokens"), Firmware("firmware");

    companion object {
        fun of(key: String?): PushCategory? = entries.firstOrNull { it.key == key }
    }
}

/** Znane typy zdarzeń. Nieznany typ może się wyświetlić, ale nigdy niczego nie otwiera poza aplikacją. */
enum class PushType(val key: String, val category: PushCategory) {
    OrderPaid("order_paid", PushCategory.Orders),
    OrderShipped("order_shipped", PushCategory.Orders),
    OrderPickupReady("order_pickup_ready", PushCategory.Orders),
    OrderDelivered("order_delivered", PushCategory.Orders),
    TokensCredited("tokens_credited", PushCategory.Tokens),
    TokensLow("tokens_low", PushCategory.Tokens),
    FirmwareAvailable("firmware_available", PushCategory.Firmware),
    Test("test", PushCategory.Orders);

    companion object {
        fun of(key: String?): PushType? = entries.firstOrNull { it.key == key }
    }
}

/** Ekran otwierany po stuknięciu w powiadomienie. */
sealed interface PushTarget {
    data class Order(val id: String) : PushTarget
    /** Lista zamówień (zdarzenie zamówienia bez identyfikatora). */
    data object Orders : PushTarget
    data object Tokens : PushTarget
    data object Firmware : PushTarget

    companion object {
        private val ORDER_ID = Regex("[A-Za-z0-9_-]{1,64}")

        /**
         * Cel z danych traktowanych jako NIEZAUFANE: tylko znany typ i poprawny identyfikator;
         * `null` = zwykłe otwarcie aplikacji.
         */
        fun from(type: String?, orderId: String?): PushTarget? = when (PushType.of(type)) {
            null, PushType.Test -> null
            PushType.OrderPaid, PushType.OrderShipped, PushType.OrderPickupReady, PushType.OrderDelivered -> when {
                orderId.isNullOrEmpty() -> Orders
                ORDER_ID.matches(orderId) -> Order(orderId)
                else -> null
            }
            PushType.TokensCredited, PushType.TokensLow -> Tokens
            PushType.FirmwareAvailable -> Firmware
        }
    }
}

/** Sprawdzona wiadomość FCM (data-only) gotowa do wyświetlenia. */
data class PushMessage(
    val type: PushType?,
    val category: PushCategory,
    val title: String,
    val body: String,
    val target: PushTarget?,
) {
    /** Powtórka tego samego zdarzenia podmienia powiadomienie, zamiast dokładać kolejne. */
    val tag: String get() = "push:" + (type?.key ?: category.key) + ":" + ((target as? PushTarget.Order)?.id ?: "")

    companion object {
        const val MAX_TITLE = 120
        const val MAX_BODY = 400

        fun parse(data: Map<String, String>): PushMessage? {
            val type = PushType.of(data["type"])
            // Znany typ sam wyznacza kategorię — pole z wiadomości nie może przenieść go na inny kanał.
            val category = type?.category ?: PushCategory.of(data["category"]) ?: return null
            val title = clean(data["title"], MAX_TITLE, newlines = false)
            if (title.isEmpty()) return null
            return PushMessage(type, category, title, clean(data["body"], MAX_BODY, newlines = true), PushTarget.from(data["type"], data["orderId"]))
        }

        /** Usuwa znaki sterujące i znaczniki kierunku tekstu (podszywanie się układem), przycina długość. */
        private fun clean(s: String?, max: Int, newlines: Boolean): String {
            val out = StringBuilder()
            for (c in s.orEmpty()) when {
                c == '\n' && newlines -> out.append(c)
                c.isWhitespace() -> out.append(' ')
                c.isISOControl() || c in '\u202A'..'\u202E' || c in '\u2066'..'\u2069' || c == '\u200E' || c == '\u200F' -> Unit
                else -> out.append(c)
            }
            val t = out.trim().toString()
            if (t.length <= max) return t
            val cut = if (t[max - 2].isHighSurrogate()) max - 2 else max - 1
            return t.substring(0, cut).trimEnd() + "…"
        }
    }
}
