package pl.kalkmate.app.ui.account

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import pl.kalkmate.app.R
import pl.kalkmate.app.account.*
import pl.kalkmate.app.ui.*
import pl.kalkmate.app.ui.theme.*
import java.math.BigDecimal
import java.text.DecimalFormatSymbols
import java.math.RoundingMode

/** „Poleć znajomemu”: kod, udostępnianie i postęp nagród. */
@Composable
fun ReferralScreen(l: Load<ReferralInfo>, onBack: () -> Unit, onReload: () -> Unit, onCopy: (String) -> Unit, onShare: (code: String, url: String, pct: Int) -> Unit) {
    KmScaffold(stringResource(R.string.acc_referral), onBack, refreshing = l.loading && l.value != null, onRefresh = onReload) {
        loadHeader(l, onReload)
        val i = l.value ?: return@KmScaffold
        val code = i.code
        if (code != null && i.eligible) {
            item {
                HeroCard {
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Eyebrow(stringResource(R.string.ref_your_code))
                        SelectionContainer { Text(code, color = Km.Text, style = heroNumber().copy(fontFamily = KmMono, fontSize = if (bigFont()) heroNumber().fontSize else MaterialTheme.typography.headlineLarge.fontSize)) }
                        i.shareUrl?.let { u -> PrimaryButton(stringResource(R.string.ref_share), { onShare(code, u, i.config.discountPct) }, icon = R.drawable.ic_share) }
                        SecondaryButton(stringResource(R.string.ref_copy), { onCopy(code) }, icon = R.drawable.ic_content_copy)
                    }
                }
            }
            item { Footnote(stringResource(R.string.ref_hint, i.config.discountPct, AccountFormat.tokens(i.config.rewardTokens), i.config.holdDays)) }
        } else {
            item { EmptyState(R.drawable.ic_card_giftcard, stringResource(R.string.ref_not_yet), stringResource(R.string.ref_not_yet_hint)) }
        }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                SectionLabel(stringResource(R.string.ref_yours))
                KmCard {
                    InfoRow(stringResource(R.string.ref_friends), "${i.stats.friends}")
                    InfoRow(stringResource(R.string.ref_granted), "${i.stats.granted}", if (i.stats.granted > 0) Km.Ok else Km.Text)
                    InfoRow(stringResource(R.string.ref_pending), "${i.stats.pending}")
                    InfoRow(stringResource(R.string.ref_earned), AccountFormat.tokens(i.stats.tokensEarned), Km.Accent)
                    if (i.stats.tokensPending > 0) InfoRow(stringResource(R.string.ref_coming), AccountFormat.tokens(i.stats.tokensPending))
                    if (i.stats.nextRewardAt?.ms != null) InfoRow(stringResource(R.string.ref_next), AccountFormat.date(i.stats.nextRewardAt))
                }
            }
        }
    }
}

data class AffiliateState(val load: Load<AffiliateInfo>, val redeem: String? = null, val busy: Boolean = false, val error: AccountException? = null)

/** Program partnerski: kod, poziom, saldo prowizji i zgłoszenie wypłaty. */
@Composable
fun AffiliateScreen(
    s: AffiliateState, onBack: () -> Unit, onReload: () -> Unit, onShare: (code: String, url: String) -> Unit,
    onRedeemOpen: (String?) -> Unit, onRedeem: (kind: String, cents: Long, iban: String, holder: String, adult: Boolean) -> Unit,
) {
    val l = s.load
    KmScaffold(stringResource(R.string.acc_affiliate), onBack, refreshing = l.loading && l.value != null, onRefresh = onReload) {
        loadHeader(l, onReload)
        val i = l.value ?: return@KmScaffold
        item {
            HeroCard {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Eyebrow(stringResource(R.string.aff_code), Modifier.weight(1f))
                        Pill(stringResource(if (i.active) R.string.aff_active else R.string.aff_inactive), if (i.active) Km.Ok else Km.Warn)
                    }
                    SelectionContainer { Text(i.code ?: "—", color = Km.Text, style = MaterialTheme.typography.headlineLarge.copy(fontFamily = KmMono)) }
                    if (i.code != null && i.shareUrl != null) PrimaryButton(stringResource(R.string.aff_share), { onShare(i.code, i.shareUrl) }, icon = R.drawable.ic_share)
                }
            }
        }
        item { Footnote(stringResource(R.string.aff_hint, pct(i.config.buyerDiscountPct), i.config.holdDays)) }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                SectionLabel(stringResource(R.string.aff_level))
                KmCard {
                    InfoRow(stringResource(R.string.aff_level_now), stringResource(R.string.aff_level_val, tierName(i.tier.key), pct(i.tier.pct)), Km.Accent)
                    InfoRow(stringResource(R.string.aff_sold), "${i.units}")
                    i.next?.let { n ->
                        InfoRow(stringResource(R.string.aff_level_next), stringResource(R.string.aff_level_next_val, tierName(n.key), n.minUnits))
                        KmProgress(if (n.minUnits > 0) i.units.toFloat() / n.minUnits else 1f)
                    }
                }
            }
        }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                SectionLabel(stringResource(R.string.aff_balance))
                KmCard {
                    InfoRow(stringResource(R.string.aff_available), AccountFormat.money(i.balance.availableCents), Km.Ok)
                    InfoRow(stringResource(R.string.aff_pending), AccountFormat.money(i.balance.pendingCents))
                    InfoRow(stringResource(R.string.aff_paid), AccountFormat.money(i.balance.paidOutCents))
                    SecondaryButton(stringResource(R.string.aff_to_tokens), { onRedeemOpen("tokens") }, enabled = i.balance.availableCents >= i.config.minTokenCents, icon = R.drawable.ic_auto_awesome)
                    SecondaryButton(stringResource(R.string.aff_to_bank), { onRedeemOpen("cash") }, enabled = i.balance.availableCents >= i.config.minCashCents, icon = R.drawable.ic_account_balance)
                }
                Footnote(stringResource(R.string.aff_min, AccountFormat.money(i.config.minCashCents), AccountFormat.money(i.config.minTokenCents)))
            }
        }
        item {
            Section(R.string.aff_commissions) {
                if (i.commissions.isEmpty()) Para(stringResource(R.string.aff_no_commissions), modifier = Modifier.padding(16.dp))
                i.commissions.forEachIndexed { n, c ->
                    if (n > 0) RowDivider(14.dp)
                    AmountRow(
                        c.orderNumber ?: "—", AccountFormat.date(c.createdAt), AccountFormat.money(c.amountCents), note = commissionStatus(c.status),
                        noteColor = when (c.status) { "available" -> Km.Ok; "reversed" -> Km.Danger; else -> Km.Muted },
                    )
                }
            }
        }
        if (i.payouts.isNotEmpty()) item {
            Section(R.string.aff_payouts) {
                i.payouts.forEachIndexed { n, p ->
                    if (n > 0) RowDivider(14.dp)
                    AmountRow(
                        if (p.kind == "tokens") stringResource(R.string.aff_payout_tokens, AccountFormat.tokens(p.tokens ?: 0)) else stringResource(R.string.aff_payout_bank, p.iban.orEmpty()),
                        AccountFormat.date(p.createdAt), AccountFormat.money(p.amountCents), note = payoutStatus(p.status),
                    )
                }
            }
        }
    }
    val info = l.value
    if (s.redeem != null && info != null) RedeemDialog(s.redeem, info, s.busy, s.error, { onRedeemOpen(null) }, onRedeem)
}

fun pct(v: Double): String = BigDecimal.valueOf(v).setScale(1, RoundingMode.HALF_UP).stripTrailingZeros().toPlainString()

@Composable
private fun tierName(key: String): String = when (key) {
    "start" -> stringResource(R.string.tier_start)
    "bronze" -> stringResource(R.string.tier_bronze)
    "silver" -> stringResource(R.string.tier_silver)
    "gold" -> stringResource(R.string.tier_gold)
    "diamond" -> stringResource(R.string.tier_diamond)
    else -> key
}

@Composable
private fun commissionStatus(s: String): String = when (s) {
    "available" -> stringResource(R.string.com_available)
    "pending" -> stringResource(R.string.com_pending)
    "reversed" -> stringResource(R.string.com_reversed)
    else -> s
}

@Composable
private fun payoutStatus(s: String): String = when (s) {
    "pending", "requested" -> stringResource(R.string.pay_pending)
    "done", "paid", "completed" -> stringResource(R.string.pay_done)
    "rejected" -> stringResource(R.string.pay_rejected)
    else -> s
}

/** Kwota w złotych wpisana przez użytkownika → grosze; null = nie liczba albo ułamek grosza. */
fun parseCents(s: String): Long? =
    s.trim().replace(',', '.').toBigDecimalOrNull()?.movePointRight(2)?.let { runCatching { it.longValueExact() }.getOrNull() }

/** Zgłoszenie wypłaty prowizji (tokeny od razu, przelew zlecany ręcznie). */
@Composable
private fun RedeemDialog(
    kind: String, i: AffiliateInfo, busy: Boolean, error: AccountException?, onDismiss: () -> Unit,
    onOk: (kind: String, cents: Long, iban: String, holder: String, adult: Boolean) -> Unit,
) {
    var amount by remember { mutableStateOf(BigDecimal.valueOf(i.balance.availableCents, 2).toPlainString().replace('.', DecimalFormatSymbols.getInstance().decimalSeparator)) }
    var iban by remember { mutableStateOf("") }
    var holder by remember { mutableStateOf("") }
    var adult by remember { mutableStateOf(false) }
    val cash = kind == "cash"
    val cents = parseCents(amount)
    val valid = cents != null && cents in (if (cash) i.config.minCashCents else i.config.minTokenCents)..i.balance.availableCents &&
        (!cash || (iban.length >= 15 && holder.trim().length >= 3 && adult))
    AlertDialog(
        onDismissRequest = onDismiss, containerColor = Km.Card,
        title = { Text(stringResource(if (cash) R.string.aff_to_bank else R.string.aff_to_tokens)) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                KmField(amount, { amount = it.take(12) }, stringResource(R.string.aff_amount), keyboard = KeyboardType.Decimal, ime = if (cash) ImeAction.Next else ImeAction.Done, onIme = if (cash) null else ({}))
                InfoRow(stringResource(R.string.aff_available), AccountFormat.money(i.balance.availableCents))
                if (!cash && cents != null) InfoRow(stringResource(R.string.aff_you_get), AccountFormat.tokens((cents * i.config.tokensPerGrosz).toLong()), Km.Accent)
                if (cash) {
                    KmField(holder, { holder = it.take(80) }, stringResource(R.string.aff_holder), caps = KeyboardCapitalization.Words)
                    KmField(iban, { iban = it.take(42) }, stringResource(R.string.aff_iban), caps = KeyboardCapitalization.Characters, ime = ImeAction.Done, onIme = {})
                    ToggleRow(stringResource(R.string.aff_adult), adult, { adult = it })
                }
                if (error != null) Banner(accountError(error))
                Text(stringResource(if (cash) R.string.aff_bank_hint else R.string.aff_tokens_hint), color = Km.Muted, style = MaterialTheme.typography.bodySmall)
            }
        },
        confirmButton = { TextButton({ onOk(kind, cents!!, iban, holder, adult) }, enabled = valid && !busy) { Text(stringResource(R.string.aff_submit)) } },
        dismissButton = { TextButton(onDismiss) { Text(stringResource(R.string.cancel)) } },
    )
}

/** Zgody na e-maile: marketing i podsumowania partnerskie. */
@Composable
fun EmailPrefsScreen(l: Load<NotificationPrefs>, saving: Boolean, onBack: () -> Unit, onReload: () -> Unit, onMarketing: (Boolean) -> Unit, onSummaries: (Boolean) -> Unit) {
    KmScaffold(stringResource(R.string.acc_email_prefs), onBack, busy = saving) {
        loadHeader(l, onReload)
        val p = l.value ?: return@KmScaffold
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                KmGroup { ToggleRow(stringResource(R.string.mail_marketing), p.marketing, onMarketing, icon = R.drawable.ic_mail, enabled = !saving) }
                Footnote(
                    if (p.marketing && p.marketingConsentedAt?.ms != null) stringResource(R.string.mail_consent, AccountFormat.date(p.marketingConsentedAt))
                    else stringResource(R.string.mail_marketing_hint),
                )
            }
        }
        p.affiliateSummaries?.let { v ->
            item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    KmGroup { ToggleRow(stringResource(R.string.mail_affiliate), v, onSummaries, icon = R.drawable.ic_groups, enabled = !saving) }
                    Footnote(stringResource(R.string.mail_affiliate_hint))
                }
            }
        }
        item { Banner(stringResource(R.string.mail_always), Km.Accent, R.drawable.ic_info) }
    }
}
