package pl.kalkmate.app.account

import java.text.NumberFormat
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Currency
import java.util.Locale

/** Zapis dat, kwot i tokenów w języku aplikacji; liczby bez łamania w środku (twarda spacja). */
object AccountFormat {
    fun date(d: FlexDate?, time: Boolean = false, locale: Locale = Locale.getDefault(), zone: ZoneId = ZoneId.systemDefault()): String {
        val ms = d?.ms ?: return "—"
        val f = if (time) DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM, FormatStyle.SHORT) else DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM)
        return f.withLocale(locale).withZone(zone).format(Instant.ofEpochMilli(ms))
    }

    /** Moment, od którego coś wolno: w górę do pełnej minuty, żeby o podanej godzinie już działało. */
    fun availableFrom(d: FlexDate?, locale: Locale = Locale.getDefault(), zone: ZoneId = ZoneId.systemDefault()): String =
        date(FlexDate(d?.ms?.let { (it + 59_999L) / 60_000L * 60_000L }), time = true, locale, zone)

    fun tokens(n: Long, locale: Locale = Locale.getDefault()): String =
        NumberFormat.getIntegerInstance(locale).format(n).replace(' ', NBSP).replace('\u202F', NBSP)

    fun money(cents: Long, currency: String = "pln", locale: Locale = Locale.getDefault()): String {
        val f = NumberFormat.getCurrencyInstance(locale)
        runCatching { f.currency = Currency.getInstance(currency.uppercase()) }
        return f.format(cents / 100.0).replace(' ', NBSP).replace('\u202F', NBSP)
    }

    private const val NBSP = '\u00A0'
}
