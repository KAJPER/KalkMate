package pl.kalkmate.app.account

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.DeserializationStrategy
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import pl.kalkmate.proto.KmJson
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale

// Klient API konta KalkMate (`/api/mobile/…` na kalkmate.pl — website/docs/mobile-api.md).
// Transport jest wymienny: prawdziwy (HTTPS) albo demo (dane przykładowe, bez sieci).
// Żadnych logów z adresami, treścią ani tokenami.

class AccountRequest(val method: String, val path: String, val body: JsonObject? = null, val token: String? = null) {
    override fun toString() = "$method ${path.substringBefore('?')}"
}

class AccountHttpResponse(val status: Int, val body: String, val retryAfterSec: Int? = null)

fun interface AccountTransport {
    /** Zwraca odpowiedź serwera (dowolny kod HTTP); brak sieci → [AccountException.Offline]. */
    suspend fun send(r: AccountRequest): AccountHttpResponse
}

sealed class AccountException(message: String) : Exception(message) {
    /** Sesja wygasła albo unieważniona (401) — trzeba zalogować się ponownie. */
    class Unauthorized : AccountException("unauthorized")
    class Offline : AccountException("offline")
    class InvalidResponse : AccountException("invalid_response")

    /** Błąd zgłoszony przez serwer: kod maszynowy (`code`/`reason`) i komunikat dla człowieka. */
    class Server(
        val status: Int,
        val code: String?,
        val text: String,
        val retryAfterSec: Int? = null,
        /** `device_switch_locked`: od kiedy kalkulator można przypisać do innego konta. */
        val availableAt: FlexDate? = null,
    ) : AccountException("http_$status${code?.let { "/$it" } ?: ""}")
}

class LiveAccountTransport(private val base: String) : AccountTransport {
    override suspend fun send(r: AccountRequest): AccountHttpResponse = withContext(Dispatchers.IO) {
        val c = URL(base + r.path).openConnection() as HttpURLConnection
        try {
            c.connectTimeout = 15_000
            c.readTimeout = 30_000
            c.useCaches = false
            // Token nie może pójść za przekierowaniem na inny host.
            c.instanceFollowRedirects = false
            c.requestMethod = r.method
            c.setRequestProperty("Accept", "application/json")
            c.setRequestProperty("Accept-Language", Locale.getDefault().toLanguageTag())
            r.token?.let { c.setRequestProperty("Authorization", "Bearer $it") }
            r.body?.let {
                c.doOutput = true
                c.setRequestProperty("Content-Type", "application/json")
                c.outputStream.use { o -> o.write(KmJson.encode(it)) }
            }
            val status = c.responseCode
            val text = (if (status >= 400) c.errorStream else c.inputStream)?.use { it.readBytes().decodeToString() } ?: ""
            AccountHttpResponse(status, text, c.getHeaderField("Retry-After")?.toIntOrNull())
        } catch (e: IOException) {
            throw AccountException.Offline()
        } finally {
            c.disconnect()
        }
    }
}

/** Dekodowanie odpowiedzi i błędów — wspólne dla transportu prawdziwego i demo. */
class AccountApi(private val transport: AccountTransport) {

    suspend fun <T> call(
        de: DeserializationStrategy<T>,
        method: String,
        path: String,
        body: JsonObject? = null,
        token: String? = null,
    ): T {
        val text = raw(method, path, body, token)
        return try {
            KmJson.json.decodeFromString(de, text)
        } catch (e: IllegalArgumentException) { // SerializationException
            throw AccountException.InvalidResponse()
        }
    }

    /** Wywołanie bez interesującej nas treści odpowiedzi. */
    suspend fun send(method: String, path: String, body: JsonObject? = null, token: String? = null) {
        raw(method, path, body, token)
    }

    private suspend fun raw(method: String, path: String, body: JsonObject?, token: String?): String {
        val r = transport.send(AccountRequest(method, path, body, token))
        if (r.status == 401 && token != null) throw AccountException.Unauthorized()
        if (r.status !in 200..299) {
            val o = runCatching { KmJson.json.parseToJsonElement(r.body).jsonObject }.getOrNull()
            fun s(k: String) = (o?.get(k) as? JsonPrimitive)?.contentOrNull
            throw AccountException.Server(r.status, s("code") ?: s("reason"), s("error").orEmpty(), r.retryAfterSec,
                s("availableAt")?.let(FlexDate::parse))
        }
        return r.body
    }

    companion object {
        const val DEFAULT_BASE = "https://kalkmate.pl"
    }
}
