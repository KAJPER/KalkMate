package pl.kalkmate.app.push

import kotlinx.coroutines.CancellationException
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject
import java.net.URLEncoder

/** `/api/mobile/push/...` — website/docs/mobile-api.md, „Powiadomienia push”. */
class PushApi(private val http: PushHttp) {
    data class Prefs(val configured: Boolean?, val registered: Boolean?, val prefs: Map<PushCategory, Boolean>)

    /** Bez `prefs` serwer zostawia dotychczasowe ustawienia tego telefonu i odsyła je w odpowiedzi. */
    suspend fun register(token: String, lang: String): Prefs {
        val o = call("POST", DEVICE, buildJsonObject { put("token", token); put("platform", PLATFORM); put("lang", lang) })
        return Prefs(o.bool("configured"), true, prefs(o["device"] as? JsonObject))
    }

    suspend fun unregister(token: String) {
        call("DELETE", DEVICE, buildJsonObject { put("token", token) })
    }

    suspend fun prefs(token: String): Prefs {
        val o = call("GET", "$PREFS?token=${URLEncoder.encode(token, "UTF-8")}&platform=$PLATFORM", null)
        return Prefs(o.bool("configured"), o.bool("registered"), prefs(o))
    }

    suspend fun setPrefs(token: String, prefs: Map<PushCategory, Boolean>): Map<PushCategory, Boolean> =
        prefs(call("PUT", PREFS, buildJsonObject {
            put("token", token)
            putJsonObject("prefs") { prefs.forEach { (k, v) -> put(k.key, v) } }
        }))

    /** Liczba wysłanych powiadomień (0 = serwer nie ma konfiguracji albo nie zna telefonu). */
    suspend fun test(token: String): Int =
        call("POST", "$BASE/test", buildJsonObject { put("token", token) })["sent"]?.let { runCatching { it.jsonPrimitive.intOrNull }.getOrNull() } ?: 0

    private suspend fun call(method: String, path: String, body: JsonObject?): JsonObject {
        val r = try {
            http.request(method, path, body)
        } catch (e: CancellationException) {
            throw e
        } catch (e: PushApiException) {
            throw e
        } catch (e: Exception) {
            throw PushApiException(PushApiException.Kind.Retryable, e)
        }
        if (r.status in 200..299 && r.json != null) return r.json
        throw PushApiException(
            when {
                r.status == 401 -> PushApiException.Kind.Unauthorized
                r.status == 404 && r.code == "not_registered" -> PushApiException.Kind.NotRegistered
                r.status == 408 || r.status == 429 || r.status >= 500 || r.status in 200..299 -> PushApiException.Kind.Retryable
                else -> PushApiException.Kind.Rejected
            },
        )
    }

    private fun JsonObject.bool(k: String): Boolean? = runCatching { get(k)?.jsonPrimitive?.booleanOrNull }.getOrNull()

    private fun prefs(o: JsonObject?): Map<PushCategory, Boolean> {
        val p = o?.get("prefs") as? JsonObject ?: return emptyMap()
        return PushCategory.entries.mapNotNull { c -> p.bool(c.key)?.let { c to it } }.toMap()
    }

    private companion object {
        const val BASE = "/api/mobile/push"
        const val DEVICE = "$BASE/device"
        const val PREFS = "$BASE/prefs"
        const val PLATFORM = "android"
    }
}
