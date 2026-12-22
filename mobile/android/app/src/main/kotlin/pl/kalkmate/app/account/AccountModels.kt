package pl.kalkmate.app.account

import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.descriptors.PrimitiveKind
import kotlinx.serialization.descriptors.PrimitiveSerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import java.time.Instant
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneOffset

// Modele odpowiedzi API konta KalkMate (`/api/mobile/…`, website/docs/mobile-api.md) — te same co w iOS.

/** Data z serwera: tekst ISO 8601 (albo sam dzień) lub liczba milisekund (program partnerski). */
@Serializable(with = FlexDateSerializer::class)
data class FlexDate(val ms: Long?) {
    companion object {
        fun parse(s: String): FlexDate = FlexDate(
            runCatching { Instant.parse(s).toEpochMilli() }.getOrNull()
                ?: runCatching { OffsetDateTime.parse(s).toInstant().toEpochMilli() }.getOrNull()
                ?: runCatching { LocalDate.parse(s).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli() }.getOrNull(),
        )
    }
}

object FlexDateSerializer : KSerializer<FlexDate> {
    override val descriptor = PrimitiveSerialDescriptor("pl.kalkmate.FlexDate", PrimitiveKind.STRING)
    override fun deserialize(decoder: Decoder): FlexDate {
        val p = (decoder as? JsonDecoder)?.decodeJsonElement() as? JsonPrimitive ?: return FlexDate(null)
        val text = p.contentOrNull ?: return FlexDate(null)
        return if (p.isString) FlexDate.parse(text) else FlexDate(text.toDoubleOrNull()?.toLong())
    }
    override fun serialize(encoder: Encoder, value: FlexDate) =
        encoder.encodeString(value.ms?.let { Instant.ofEpochMilli(it).toString() } ?: "")
}

@Serializable
data class AccountUser(
    val id: String = "",
    val email: String = "",
    val name: String? = null,
    val emailVerified: Boolean = false,
    val createdAt: FlexDate? = null,
    val hasPassword: Boolean = false,
    val providers: List<String> = emptyList(),
    val privateRelayEmail: Boolean = false,
    val tokenBalance: Long = 0,
    val isAffiliate: Boolean = false,
    val deviceCount: Int = 0,
)

/** Tokeny sesji. `toString` celowo nie pokazuje wartości — nic z tego nie może trafić do logów. */
@Serializable
class AuthTokens(
    val accessToken: String,
    val refreshToken: String,
    /** Kiedy wygasa token dostępu (zegar telefonu, z minutowym zapasem). */
    val accessExpiry: Long = 0,
    /** Ostatnio pobrany profil — bez internetu aplikacja nadal wie, kto jest zalogowany. */
    val cachedUser: AccountUser? = null,
) {
    fun withUser(u: AccountUser?) = AuthTokens(accessToken, refreshToken, accessExpiry, u)
    override fun toString() = "AuthTokens(***)"
}

@Serializable
class AuthResponse(
    val accessToken: String,
    val refreshToken: String,
    val expiresIn: Long = 3600,
    val user: AccountUser? = null,
    val created: Boolean = false,
) {
    override fun toString() = "AuthResponse(***)"
}

// ---------- zamówienia ----------

@Serializable
data class OrderStep(val key: String, val done: Boolean = false, val at: FlexDate? = null)

@Serializable
data class OrderDelivery(
    val name: String? = null,
    val pickupPoint: String? = null,
    val pickupPointAddress: String? = null,
    val street: String? = null,
    val postcode: String? = null,
    val city: String? = null,
    val country: String? = null,
)

@Serializable
data class OrderTracking(val number: String, val carrier: String? = null, val url: String? = null)

@Serializable
data class AccountOrder(
    val id: String,
    val orderNumber: String = "",
    val status: String = "",
    val fulfillmentStatus: String? = null,
    val amount: Long = 0,
    val currency: String = "pln",
    val quantity: Int = 1,
    val personalizedNames: List<String> = emptyList(),
    val createdAt: FlexDate? = null,
    val paidAt: FlexDate? = null,
    val shippedAt: FlexDate? = null,
    val deliveredAt: FlexDate? = null,
    val invoiceSent: Boolean = false,
    val delivery: OrderDelivery? = null,
    val tracking: OrderTracking? = null,
    /** `placed` / `paid` / `packing` / `shipped` / `delivered` / `cancelled`. */
    val stage: String = "placed",
    val steps: List<OrderStep> = emptyList(),
)

// ---------- kalkulatory ----------

@Serializable
data class AccountDevice(
    val id: String = "",
    val deviceId: String,
    val firstSeen: FlexDate? = null,
    val lastSeen: FlexDate? = null,
    val requestCount: Int = 0,
    val firmwareVersion: String? = null,
)

@Serializable
data class AccountLicense(val code: String = "", val activatedAt: FlexDate? = null, val status: String? = null)

@Serializable
data class DevicesResponse(val devices: List<AccountDevice> = emptyList(), val license: AccountLicense? = null)

/** Device ID z Bluetooth (`hello.dev`) i z konta mogą różnić się zapisem (dwukropki, wielkość liter). */
fun normalizedDeviceId(s: String): String = s.uppercase().filter { it.isLetterOrDigit() }

// ---------- tokeny AI ----------

@Serializable
data class TokenCredit(val kind: String, val tokens: Long = 0, val at: FlexDate? = null)

@Serializable
data class UsageDay(val day: String, val solves: Int = 0)

@Serializable
data class TokensInfo(
    val balance: Long = 0,
    val minForAi: Long? = null,
    val estimatedTasks: Long? = null,
    val credits: List<TokenCredit> = emptyList(),
    val referralTokens: Long = 0,
    val usage: List<UsageDay> = emptyList(),
    val usageDays: Int = 30,
    val solvesInPeriod: Int = 0,
)

// ---------- historia, notatki, sprawdziany ----------

@Serializable
data class AccountSolve(
    val id: String,
    val deviceId: String? = null,
    val mode: String? = null,
    val question: String = "",
    val answer: String = "",
    val createdAt: FlexDate? = null,
)

@Serializable
data class SolvesPage(val items: List<AccountSolve> = emptyList(), val nextBefore: String? = null)

@Serializable
data class AccountNote(
    val id: String,
    val title: String = "",
    val content: String = "",
    val position: Int = 0,
    val updatedAt: FlexDate? = null,
)

// ---------- polecenia i program partnerski ----------

@Serializable
data class ReferralStats(
    val friends: Int = 0,
    val pending: Int = 0,
    val granted: Int = 0,
    val tokensEarned: Long = 0,
    val tokensPending: Long = 0,
    val nextRewardAt: FlexDate? = null,
)

@Serializable
data class ReferralConfig(val discountPct: Int = 0, val holdDays: Int = 0, val rewardTokens: Long = 0)

@Serializable
data class ReferralInfo(
    val code: String? = null,
    val eligible: Boolean = false,
    val shareUrl: String? = null,
    val stats: ReferralStats = ReferralStats(),
    val config: ReferralConfig = ReferralConfig(),
)

@Serializable
data class AffiliateTier(val key: String, val minUnits: Int = 0, val pct: Double = 0.0)

@Serializable
data class AffiliateBalance(
    val pendingCents: Long = 0,
    val availableCents: Long = 0,
    val earnedTotalCents: Long = 0,
    val paidOutCents: Long = 0,
    val units: Int = 0,
)

@Serializable
data class AffiliateCommission(
    val orderNumber: String? = null,
    val units: Int = 0,
    val pct: Double = 0.0,
    val amountCents: Long = 0,
    val status: String = "",
    val createdAt: FlexDate? = null,
    val availableAt: FlexDate? = null,
)

@Serializable
data class AffiliatePayout(
    val kind: String = "",
    val amountCents: Long = 0,
    val tokens: Long? = null,
    val status: String = "",
    val createdAt: FlexDate? = null,
    val processedAt: FlexDate? = null,
    val iban: String? = null,
)

@Serializable
data class AffiliateConfig(
    val buyerDiscountPct: Double = 0.0,
    val holdDays: Int = 0,
    val minCashCents: Long = 0,
    val minTokenCents: Long = 0,
    val tokensPerGrosz: Double = 0.0,
)

@Serializable
data class AffiliateInfo(
    val code: String? = null,
    val active: Boolean = false,
    val tiers: List<AffiliateTier> = emptyList(),
    val tier: AffiliateTier,
    val next: AffiliateTier? = null,
    val units: Int = 0,
    val balance: AffiliateBalance = AffiliateBalance(),
    val commissions: List<AffiliateCommission> = emptyList(),
    val payouts: List<AffiliatePayout> = emptyList(),
    val config: AffiliateConfig = AffiliateConfig(),
    val shareUrl: String? = null,
)

/** Zgody na e-maile; `affiliateSummaries == null` — konto nie jest partnerem. */
@Serializable
data class NotificationPrefs(
    val marketing: Boolean = false,
    val marketingConsentedAt: FlexDate? = null,
    val affiliateSummaries: Boolean? = null,
)
