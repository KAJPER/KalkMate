package pl.kalkmate.app.push

import android.content.Context
import androidx.core.content.edit

class PrefsPushStore(ctx: Context) : PushStore {
    private val sp = ctx.getSharedPreferences("km_push", Context.MODE_PRIVATE)

    override var optedIn: Boolean by flag("opted_in")
    override var prompted: Boolean by flag("prompted")
    override var permissionAsked: Boolean by flag("permission_asked")
    override var tokenIssued: Boolean by flag("token_issued")
    override var token: String?
        get() = sp.getString("token", null)
        set(v) = sp.edit { putString("token", v) }
    override var prefs: Map<PushCategory, Boolean>
        get() = PushCategory.entries.filter { sp.contains("pref_" + it.key) }.associateWith { sp.getBoolean("pref_" + it.key, true) }
        set(v) = sp.edit { PushCategory.entries.forEach { c -> v[c]?.let { putBoolean("pref_" + c.key, it) } ?: remove("pref_" + c.key) } }

    private fun flag(key: String) = object : kotlin.properties.ReadWriteProperty<Any?, Boolean> {
        override fun getValue(thisRef: Any?, property: kotlin.reflect.KProperty<*>) = sp.getBoolean(key, false)
        override fun setValue(thisRef: Any?, property: kotlin.reflect.KProperty<*>, value: Boolean) = sp.edit { putBoolean(key, value) }
    }
}
