package pl.kalkmate.app.ui.screens

import android.os.Build
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.res.stringResource
import pl.kalkmate.app.R
import pl.kalkmate.app.ui.KmScaffold
import pl.kalkmate.app.ui.Para
import pl.kalkmate.app.ui.SecondaryButton
import pl.kalkmate.app.ui.theme.InfoRow
import pl.kalkmate.app.ui.theme.Km
import pl.kalkmate.app.ui.theme.KmCard
import pl.kalkmate.app.ui.theme.SectionLabel

/** O aplikacji: prywatność, optymalizacja baterii (instrukcja per producent, A7), wersja. */
@Composable
fun AboutScreen(
    appVersion: String,
    batteryOptimized: Boolean,
    onBack: () -> Unit,
    onBatterySettings: () -> Unit,
    onBtSettings: () -> Unit,
    onPrivacy: () -> Unit,
) {
    KmScaffold(stringResource(R.string.about_title), onBack) {
        item {
            KmCard {
                Text(stringResource(R.string.app_name), color = Km.Text, style = MaterialTheme.typography.titleLarge)
                InfoRow(stringResource(R.string.app_version), appVersion)
                InfoRow(stringResource(R.string.protocol), "BLE p=1")
            }
        }
        item { SectionLabel(stringResource(R.string.about_background)) }
        item {
            KmCard {
                Para(stringResource(R.string.about_background_body), muted = false)
                InfoRow(stringResource(R.string.about_battery_opt), if (batteryOptimized) stringResource(R.string.on) else stringResource(R.string.off), if (batteryOptimized) Km.Warn else Km.Ok)
                vendorHint()?.let { Para(it) }
                if (batteryOptimized) SecondaryButton(stringResource(R.string.about_battery_btn), onBatterySettings)
            }
        }
        item { SectionLabel(stringResource(R.string.about_privacy)) }
        item {
            KmCard {
                Para(stringResource(R.string.about_privacy_body), muted = false)
                SecondaryButton(stringResource(R.string.about_privacy_link), onPrivacy)
            }
        }
        item { SecondaryButton(stringResource(R.string.open_bt_settings), onBtSettings) }
    }
}

@Composable
private fun vendorHint(): String? = when (Build.MANUFACTURER.lowercase()) {
    "samsung" -> stringResource(R.string.vendor_samsung)
    "xiaomi", "redmi", "poco" -> stringResource(R.string.vendor_xiaomi)
    "huawei", "honor" -> stringResource(R.string.vendor_huawei)
    "oneplus", "oppo", "realme" -> stringResource(R.string.vendor_oneplus)
    else -> null
}
