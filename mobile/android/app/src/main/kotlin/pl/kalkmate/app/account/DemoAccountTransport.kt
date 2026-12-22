package pl.kalkmate.app.account

import kotlinx.coroutines.delay
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonObjectBuilder
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import pl.kalkmate.proto.KmJson
import pl.kalkmate.proto.str
import java.net.URLDecoder

/**
 * Konto w trybie demo: dane przykładowe (fikcyjne) w pamięci, bez sieci. Odpowiada jak serwer
 * (`/api/mobile/…`) — te same ścieżki i kształty JSON co w iOS (`DemoAccount.swift`).
 */
class DemoAccountTransport(private val delayMs: Long = 150) : AccountTransport {
    private var user = USER
    private var devices = listOf(AccountDevice("dev1", "68FE71E43B94", ago(110), ago(0, 2), 214, "3.0.0"))
    private var prefs = NotificationPrefs(true, ago(120), true)
    private var affiliateAvailable = 8_970L
    private var pushPrefs = mapOf("orders" to true, "tokens" to true, "firmware" to true)

    override suspend fun send(r: AccountRequest): AccountHttpResponse {
        delay(delayMs)
        val path = r.path.substringBefore('?')
        val b = r.body
        return when (r.method + " " + path) {
            "POST /api/mobile/auth/login" -> {
                val email = b?.str("email").orEmpty()
                if (email.isEmpty() || b?.str("password").isNullOrEmpty()) return err(400, "missing", "Email i hasło są wymagane")
                user = user.copy(email = email.lowercase())
                auth()
            }
            "POST /api/mobile/auth/google" -> { user = user.copy(providers = listOf("google"), hasPassword = false); auth() }
            "POST /api/mobile/auth/refresh" -> auth()
            "POST /api/mobile/auth/logout", "POST /api/mobile/auth/forgot-password", "POST /api/mobile/auth/resend-verification",
            "POST /api/mobile/auth/register" -> OK
            "GET /api/mobile/me" -> box("user", AccountUser.serializer(), user)
            "PATCH /api/mobile/me" -> { user = user.copy(name = b?.str("name")?.trim()?.ifEmpty { null }); box("user", AccountUser.serializer(), user) }
            "DELETE /api/mobile/account" ->
                if (user.hasPassword && b?.str("password").isNullOrEmpty()) err(403, "wrong_password", "Hasło jest nieprawidłowe") else OK
            "GET /api/mobile/orders" -> box("orders", ListSerializer(AccountOrder.serializer()), ORDERS)
            "GET /api/mobile/devices" -> json(DevicesResponse.serializer(), DevicesResponse(devices, AccountLicense("KM-DEMO-0000", ago(110), "active")))
            "POST /api/mobile/devices" -> {
                val id = b?.str("deviceId").orEmpty()
                if (devices.none { normalizedDeviceId(it.deviceId) == normalizedDeviceId(id) }) devices = devices + AccountDevice("dev${devices.size + 1}", id, ago(0), ago(0))
                OK
            }
            "DELETE /api/mobile/devices" -> {
                val id = URLDecoder.decode(r.path.substringAfter("deviceId=", ""), "UTF-8")
                devices = devices.filterNot { normalizedDeviceId(it.deviceId) == normalizedDeviceId(id) }
                OK
            }
            "GET /api/mobile/tokens" -> json(TokensInfo.serializer(), TOKENS.copy(balance = user.tokenBalance, estimatedTasks = user.tokenBalance / 3200))
            "GET /api/mobile/solves" -> json(SolvesPage.serializer(), SolvesPage(SOLVES))
            "GET /api/mobile/notes" -> box("notes", ListSerializer(AccountNote.serializer()), NOTES)
            "GET /api/mobile/tests" -> box("tests", ListSerializer(AccountNote.serializer()), TESTS)
            "GET /api/mobile/referral" -> json(ReferralInfo.serializer(), REFERRAL)
            "GET /api/mobile/affiliate" -> json(AffiliateInfo.serializer(), affiliate(affiliateAvailable))
            "POST /api/mobile/affiliate/redeem" -> {
                val c = b?.get("amountCents")?.jsonPrimitive?.longOrNull ?: 0
                if (c !in 1..affiliateAvailable) return err(400, "amount", "Nieprawidłowa kwota.")
                affiliateAvailable -= c
                OK
            }
            "GET /api/mobile/notifications" -> json(NotificationPrefs.serializer(), prefs)
            "POST /api/mobile/notifications" -> {
                b?.get("marketing")?.jsonPrimitive?.booleanOrNull?.let { prefs = prefs.copy(marketing = it) }
                b?.get("affiliateSummaries")?.jsonPrimitive?.booleanOrNull?.let { prefs = prefs.copy(affiliateSummaries = it) }
                json(NotificationPrefs.serializer(), prefs)
            }
            "POST /api/mobile/push/device" -> push { put("device", buildJsonObject { put("prefs", pushPrefsJson()) }) }
            "DELETE /api/mobile/push/device" -> OK
            "GET /api/mobile/push/prefs" -> push { put("registered", true); put("prefs", pushPrefsJson()) }
            "PUT /api/mobile/push/prefs" -> {
                val patch = b?.get("prefs") as? JsonObject
                pushPrefs = pushPrefs.mapValues { (k, v) -> patch?.get(k)?.jsonPrimitive?.booleanOrNull ?: v }
                push { put("prefs", pushPrefsJson()) }
            }
            "POST /api/mobile/push/test" -> push { put("sent", 1) }
            else -> err(404, null, "Not found")
        }
    }

    @Serializable private class Auth(val accessToken: String, val refreshToken: String, val expiresIn: Long, val user: AccountUser)

    private fun pushPrefsJson() = buildJsonObject { pushPrefs.forEach { (k, v) -> put(k, v) } }
    private fun push(fields: JsonObjectBuilder.() -> Unit) =
        AccountHttpResponse(200, buildJsonObject { put("ok", true); put("configured", true); fields() }.toString())

    private fun auth() = json(Auth.serializer(), Auth("kma_demo", "kmr_demo", 3600, user))
    private fun <T> json(s: KSerializer<T>, v: T) = AccountHttpResponse(200, KmJson.json.encodeToString(s, v))
    private fun <T> box(key: String, s: KSerializer<T>, v: T): AccountHttpResponse {
        val e: JsonElement = KmJson.json.encodeToJsonElement(s, v)
        return AccountHttpResponse(200, JsonObject(mapOf(key to e)).toString())
    }
    private fun err(status: Int, code: String?, msg: String) =
        AccountHttpResponse(status, buildJsonObject { put("error", msg); code?.let { put("code", it) } }.toString())

    companion object {
        private val OK = AccountHttpResponse(200, """{"ok":true}""")

        /** Stałe „teraz” — zrzuty ekranu nie zmieniają się z dnia na dzień (20.12.2026). */
        const val NOW = 1_797_800_000_000L
        fun ago(days: Int, hours: Int = 0) = FlexDate(NOW - (days * 24L + hours) * 3_600_000L)

        val USER = AccountUser(
            "demo-user", "kasia@example.com", "Kasia", true, ago(120), hasPassword = true,
            tokenBalance = 1_684_200, isAffiliate = true, deviceCount = 1,
        )

        /** Zapis sesji dla demo: od razu zalogowane konto przykładowe, nic nie trafia na dysk. */
        val storage = object : SessionStorage {
            override fun load() = AuthTokens("kma_demo", "kmr_demo", Long.MAX_VALUE, USER)
            override fun save(t: AuthTokens) = Unit
            override fun clear() = Unit
        }

        private fun steps(placed: FlexDate, shipped: FlexDate?, delivered: FlexDate?) = listOf(
            OrderStep("placed", true, placed), OrderStep("paid", true, placed), OrderStep("packing", true),
            OrderStep("shipped", shipped != null, shipped), OrderStep("delivered", delivered != null, delivered),
        )

        val ORDERS = listOf(
            AccountOrder(
                "demo-o2", "KM-DEMO-0002", "paid", "shipped", 69_900, "pln", 1, listOf("Kasia"),
                createdAt = ago(3, 5), paidAt = ago(3, 5), shippedAt = ago(1, 20), invoiceSent = true,
                delivery = OrderDelivery("Kasia Przykładowa", "DEMO01", "ul. Przykładowa 1, 00-000 Miasto", country = "PL"),
                tracking = OrderTracking("000000000000000000000000", "InPost", "https://inpost.pl/sledzenie-przesylek"),
                stage = "shipped", steps = steps(ago(3, 5), ago(1, 20), null),
            ),
            AccountOrder(
                "demo-o1", "KM-DEMO-0001", "paid", "fulfilled", 64_900, "pln", 1,
                createdAt = ago(118), paidAt = ago(118), shippedAt = ago(117), deliveredAt = ago(115), invoiceSent = true,
                delivery = OrderDelivery("Kasia Przykładowa", street = "ul. Przykładowa 1", postcode = "00-000", city = "Miasto", country = "PL"),
                tracking = OrderTracking("0000000000000U", "DPD", "https://tracktrace.dpd.com.pl/"),
                stage = "delivered", steps = steps(ago(118), ago(117), ago(115)),
            ),
        )

        val TOKENS = TokensInfo(
            1_684_200, 1000, 526,
            listOf(TokenCredit("affiliate", 300_000, ago(12)), TokenCredit("license", 2_000_000, ago(110))), 500_000,
            listOf(UsageDay("2026-12-20", 9), UsageDay("2026-12-19", 4), UsageDay("2026-12-17", 12), UsageDay("2026-12-15", 6), UsageDay("2026-12-12", 3)),
            30, 34,
        )

        val SOLVES = listOf(
            AccountSolve(
                "s1", "68FE71E43B94", "photo", "[Zdjecie]",
                "Zadanie: ciało spada swobodnie z wysokości \$h = 20\\,\\text{m}\$. Oblicz czas spadania (\$g \\approx 10\\,\\frac{m}{s^2}\$).\nZ ruchu jednostajnie przyspieszonego: \$h = \\frac{g t^2}{2}\$, stąd\n\$\$t = \\sqrt{\\frac{2h}{g}} = \\sqrt{\\frac{40}{10}} = 2\\,\\text{s}\$\$\nOdpowiedź: ciało spada przez 2 s.",
                ago(0, 3),
            ),
            AccountSolve(
                "s2", "68FE71E43B94", "text", "Rozwiąż równanie \$x^2 - 5x + 6 = 0\$",
                "Równanie kwadratowe \$x^2 - 5x + 6 = 0\$.\nObliczamy wyróżnik: \$\\Delta = b^2 - 4ac = 25 - 24 = 1\$, więc \$\\sqrt{\\Delta} = 1\$.\n\$\$x_1 = \\frac{5 - 1}{2} = 2, \\quad x_2 = \\frac{5 + 1}{2} = 3\$\$\nOdpowiedź: \$x \\in \\{2, 3\\}\$.",
                ago(1, 2),
            ),
            AccountSolve(
                "s3", "68FE71E43B94", "text", "Ile moli to 36 g wody?",
                "Masa molowa wody: \$M(H_2O) = 2 \\cdot 1 + 16 = 18\\,\\frac{\\text{g}}{\\text{mol}}\$.\n\$\$n = \\frac{m}{M} = \\frac{36}{18} = 2\\,\\text{mol}\$\$\nOdpowiedź: 36 g wody to 2 mole.",
                ago(3, 6),
            ),
            AccountSolve(
                "s4", "68FE71E43B94", "text", "Oblicz \$\\sin 30° + \\cos 60°\$",
                "Z wartości funkcji trygonometrycznych: \$\\sin 30° = \\frac{1}{2}\$ oraz \$\\cos 60° = \\frac{1}{2}\$. Suma: \$\\frac{1}{2} + \\frac{1}{2} = 1\$.",
                ago(5, 1),
            ),
        )

        val NOTES = listOf(
            AccountNote("n1", "Wzory skróconego mnożenia", "\$(a+b)^2 = a^2 + 2ab + b^2\$\n\$(a-b)^2 = a^2 - 2ab + b^2\$\n\$a^2 - b^2 = (a-b)(a+b)\$", 0, ago(2)),
            AccountNote("n2", "Fizyka — kinematyka", "Droga w ruchu jednostajnie przyspieszonym: \$s = v_0 t + \\frac{a t^2}{2}\$\nPrędkość: \$v = v_0 + a t\$", 1, ago(9)),
            AccountNote("n3", "Logarytmy", "\$\\log_a b = c \\iff a^c = b\$\n\$\\log_a (xy) = \\log_a x + \\log_a y\$", 2, ago(20)),
        )
        val TESTS = listOf(
            AccountNote("t1", "Sprawdzian — funkcja kwadratowa", "1. Wyznacz miejsca zerowe \$f(x) = x^2 - 4\$.\n2. Podaj wierzchołek paraboli \$y = (x-1)^2 + 3\$.", 0, ago(4)),
        )
        val REFERRAL = ReferralInfo(
            "DEMO-KASIA", true, "https://kalkmate.pl/?ref=DEMO-KASIA",
            ReferralStats(3, 1, 2, 1_000_000, 500_000, ago(-6)), ReferralConfig(5, 14, 500_000),
        )

        fun affiliate(available: Long = 8_970): AffiliateInfo {
            val tiers = listOf(
                AffiliateTier("start", 0, 5.0), AffiliateTier("bronze", 3, 7.0), AffiliateTier("silver", 10, 9.0),
                AffiliateTier("gold", 25, 11.0), AffiliateTier("diamond", 50, 13.0),
            )
            return AffiliateInfo(
                "DEMO", true, tiers, tiers[1], tiers[2], 6,
                AffiliateBalance(2_093, available, 14_053, 14_053 - 2_093 - available, 6),
                listOf(
                    AffiliateCommission("KM-DEMO-0103", 1, 7.0, 2_093, "pending", ago(4), ago(-10)),
                    AffiliateCommission("KM-DEMO-0102", 2, 7.0, 4_186, "available", ago(25), ago(11)),
                    AffiliateCommission("KM-DEMO-0101", 3, 5.0, 7_774, "available", ago(60), ago(46)),
                ),
                listOf(AffiliatePayout("tokens", 3_000, 300_000, "done", ago(12), ago(12))),
                AffiliateConfig(7.0, 30, 10_000, 1_000, 650.0),
                "https://kalkmate.pl/?ref=DEMO",
            )
        }
    }
}
