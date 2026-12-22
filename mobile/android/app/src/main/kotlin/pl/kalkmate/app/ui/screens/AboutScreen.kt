package pl.kalkmate.app.ui.screens

import android.os.Build
import androidx.compose.foundation.layout.*
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import pl.kalkmate.app.R
import pl.kalkmate.app.ui.*
import pl.kalkmate.app.ui.theme.*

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
            HeroCard {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                    KalkMateMark(60.dp)
                    Column {
                        Text(stringResource(R.string.app_name), color = Km.Text, style = MaterialTheme.typography.headlineSmall)
                        Para(stringResource(R.string.app_version_val, appVersion))
                    }
                }
            }
        }
        item {
            KmCard(padding = 18.dp, spacing = 12.dp) {
                CardHeader(R.drawable.ic_sensors, stringResource(R.string.about_background))
                Para(stringResource(R.string.about_background_body))
                InfoRow(stringResource(R.string.about_battery_opt), stringResource(if (batteryOptimized) R.string.on else R.string.off), if (batteryOptimized) Km.Warn else Km.Ok)
                vendorHint()?.let { Para(it) }
                if (batteryOptimized) SecondaryButton(stringResource(R.string.about_battery_btn), onBatterySettings, icon = R.drawable.ic_battery_full)
                SecondaryButton(stringResource(R.string.open_bt_settings), onBtSettings, icon = R.drawable.ic_bluetooth)
            }
        }
        item {
            KmCard(padding = 18.dp, spacing = 12.dp) {
                CardHeader(R.drawable.ic_shield, stringResource(R.string.about_privacy))
                Para(stringResource(R.string.about_privacy_body))
                SecondaryButton(stringResource(R.string.about_privacy_link), onPrivacy, icon = R.drawable.ic_open_in_new)
            }
        }
        item { Footnote(stringResource(R.string.about_licenses)) }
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
