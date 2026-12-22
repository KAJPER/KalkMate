package pl.kalkmate.app.push

import androidx.annotation.StringRes
import pl.kalkmate.app.R

@get:StringRes
val PushCategory.titleRes: Int get() = when (this) {
    PushCategory.Orders -> R.string.push_cat_orders
    PushCategory.Tokens -> R.string.push_cat_tokens
    PushCategory.Firmware -> R.string.push_cat_firmware
}

@get:StringRes
val PushCategory.textRes: Int get() = when (this) {
    PushCategory.Orders -> R.string.push_cat_orders_text
    PushCategory.Tokens -> R.string.push_cat_tokens_text
    PushCategory.Firmware -> R.string.push_cat_firmware_text
}

@get:StringRes
val PushError.textRes: Int get() = when (this) {
    PushError.Network -> R.string.push_err_network
    PushError.Session -> R.string.push_err_session
    PushError.Server -> R.string.push_err_server
    PushError.NoToken -> R.string.push_err_token
}
