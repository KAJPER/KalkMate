package pl.kalkmate.app.ui.account

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import pl.kalkmate.app.R
import pl.kalkmate.app.account.AccountFormat
import pl.kalkmate.app.account.AccountOrder
import pl.kalkmate.app.account.OrderDelivery
import pl.kalkmate.app.account.OrderStep
import pl.kalkmate.app.ui.*
import pl.kalkmate.app.ui.theme.*

/** Zamówienia z konta (także złożone bez konta na ten sam e-mail) — jak w panelu kalkmate.pl. */
@Composable
fun OrdersScreen(l: Load<List<AccountOrder>>, onBack: () -> Unit, onReload: () -> Unit, onOpen: (AccountOrder) -> Unit) {
    KmScaffold(stringResource(R.string.acc_orders), onBack, refreshing = l.loading && l.value != null, onRefresh = onReload) {
        loadHeader(l, onReload)
        val orders = l.value ?: return@KmScaffold
        if (orders.isEmpty()) item { EmptyState(R.drawable.ic_inventory_2, stringResource(R.string.orders_empty), stringResource(R.string.orders_hint)) }
        items(orders, key = { it.id }) { o ->
            KmCard(onClick = { onOpen(o) }) {
                FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalArrangement = Arrangement.spacedBy(6.dp), itemVerticalAlignment = Alignment.CenterVertically) {
                    Text(o.orderNumber, color = Km.Text, style = MaterialTheme.typography.titleMedium.copy(fontFamily = KmMono))
                    Pill(stageLabel(o.stage), stageColor(o.stage))
                }
                FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text(AccountFormat.date(o.createdAt), color = Km.Muted, style = MaterialTheme.typography.bodyMedium)
                    Text(AccountFormat.money(o.amount, o.currency), color = Km.Text, style = MaterialTheme.typography.titleSmall)
                }
            }
        }
        if (orders.isNotEmpty()) item { Footnote(stringResource(R.string.orders_hint)) }
    }
}

@Composable
fun stageLabel(stage: String): String = when (stage) {
    "placed" -> stringResource(R.string.stage_placed)
    "paid" -> stringResource(R.string.stage_paid)
    "packing" -> stringResource(R.string.stage_packing)
    "shipped" -> stringResource(R.string.stage_shipped)
    "delivered" -> stringResource(R.string.stage_delivered)
    "cancelled" -> stringResource(R.string.stage_cancelled)
    else -> stage
}

@Composable
private fun stageColor(stage: String): Color = when (stage) {
    "delivered" -> Km.Ok
    "shipped", "packing", "paid" -> Km.Accent
    "cancelled" -> Km.Danger
    else -> Km.Warn
}

@Composable
private fun stepLabel(key: String): String = when (key) {
    "placed" -> stringResource(R.string.step_placed)
    "paid" -> stringResource(R.string.step_paid)
    "packing" -> stringResource(R.string.step_packing)
    "shipped" -> stringResource(R.string.step_shipped)
    "delivered" -> stringResource(R.string.step_delivered)
    else -> key
}

/** Szczegóły zamówienia: podsumowanie, oś czasu realizacji, przesyłka i dostawa. */
@Composable
fun OrderDetailScreen(l: Load<List<AccountOrder>>, id: String, onBack: () -> Unit, onReload: () -> Unit, onTrack: (String) -> Unit) {
    KmScaffold(stringResource(R.string.order_title), onBack, refreshing = l.loading && l.value != null, onRefresh = onReload) {
        loadHeader(l, onReload)
        val orders = l.value ?: return@KmScaffold
        val o = orders.firstOrNull { it.id == id }
        if (o == null) {
            if (!l.loading) item { EmptyState(R.drawable.ic_inventory_2, stringResource(R.string.order_missing), stringResource(R.string.orders_hint)) } else item { Loading() }
            return@KmScaffold
        }
        item {
            KmCard {
                FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalArrangement = Arrangement.spacedBy(6.dp), itemVerticalAlignment = Alignment.CenterVertically) {
                    Text(o.orderNumber, color = Km.Muted, style = MaterialTheme.typography.titleMedium.copy(fontFamily = KmMono))
                    Pill(stageLabel(o.stage), stageColor(o.stage))
                }
                Text(AccountFormat.money(o.amount, o.currency), color = Km.Text, style = MaterialTheme.typography.headlineLarge)
                HorizontalDivider(color = Km.Line)
                InfoRow(stringResource(R.string.order_date), AccountFormat.date(o.createdAt, time = true))
                InfoRow(stringResource(R.string.order_qty), "${o.quantity}")
                if (o.personalizedNames.isNotEmpty()) InfoRow(stringResource(R.string.order_names), o.personalizedNames.joinToString(", "))
                if (o.invoiceSent) InfoRow(stringResource(R.string.order_invoice), stringResource(R.string.order_invoice_sent), Km.Ok)
            }
        }
        if (o.stage == "cancelled") {
            item { Banner(stringResource(R.string.order_cancelled)) }
        } else {
            item {
                KmCard {
                    CardHeader(R.drawable.ic_receipt_long, stringResource(R.string.order_progress))
                    Column { o.steps.forEachIndexed { i, st -> TimelineStep(st, current = st.done && o.steps.getOrNull(i + 1)?.done != true, last = i == o.steps.lastIndex) } }
                }
            }
        }
        o.tracking?.let { t ->
            item {
                KmCard {
                    CardHeader(R.drawable.ic_local_shipping, stringResource(R.string.order_shipment))
                    t.carrier?.let { InfoRow(stringResource(R.string.order_carrier), it) }
                    SelectionContainer { InfoRow(stringResource(R.string.order_tracking), t.number, mono = true) }
                    t.url?.takeIf { it.startsWith("https://") }?.let { u -> SecondaryButton(stringResource(R.string.order_track), { onTrack(u) }, icon = R.drawable.ic_open_in_new) }
                }
            }
        }
        o.delivery?.let { d ->
            item {
                KmCard {
                    CardHeader(R.drawable.ic_place, stringResource(R.string.order_delivery))
                    DeliveryLines(d)
                }
            }
        }
    }
}

@Composable
private fun DeliveryLines(d: OrderDelivery) = Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
    d.name?.takeIf { it.isNotBlank() }?.let { Text(it, color = Km.Text, style = MaterialTheme.typography.bodyLarge) }
    if (!d.pickupPoint.isNullOrBlank()) {
        Text(stringResource(R.string.order_locker, d.pickupPoint), color = Km.Text, style = MaterialTheme.typography.titleSmall)
        d.pickupPointAddress?.takeIf { it.isNotBlank() }?.let { Para(it) }
    } else {
        listOf(d.street, listOfNotNull(d.postcode, d.city).joinToString(" "), d.country).filter { !it.isNullOrBlank() }.forEach { Para(it!!) }
    }
}

@Composable
private fun TimelineStep(st: OrderStep, current: Boolean, last: Boolean) {
    val label = stepLabel(st.key)
    val date = if (st.at?.ms != null) AccountFormat.date(st.at, time = true) else null
    val desc = stringResource(if (st.done) R.string.step_done_a11y else R.string.step_wait_a11y, label) + (date?.let { ", $it" } ?: "")
    Row(Modifier.height(IntrinsicSize.Min).clearAndSetSemantics { contentDescription = desc }, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
        Column(Modifier.width(34.dp).fillMaxHeight(), horizontalAlignment = Alignment.CenterHorizontally) {
            Box(Modifier.size(34.dp).clip(CircleShape).background(if (current) Km.Signal.copy(alpha = 0.30f) else Color.Transparent), contentAlignment = Alignment.Center) {
                Box(
                    Modifier.size(24.dp).clip(CircleShape).background(if (st.done) Km.Signal else Km.CardHigh)
                        .border(1.dp, if (st.done) Km.Accent.copy(alpha = 0.5f) else Km.Line, CircleShape),
                    contentAlignment = Alignment.Center,
                ) {
                    if (st.done) KmIcon(R.drawable.ic_check, null, tint = Km.Ink, size = 16.dp)
                    else Box(Modifier.size(6.dp).clip(CircleShape).background(Km.Muted))
                }
            }
            if (!last) Box(Modifier.width(2.dp).weight(1f).heightIn(min = 14.dp).background(if (st.done && !current) Km.Accent else Km.Line))
        }
        Column(Modifier.weight(1f).padding(top = 6.dp, bottom = if (last) 4.dp else 14.dp)) {
            Text(label, color = if (st.done) Km.Text else Km.Muted, style = MaterialTheme.typography.bodyLarge, fontWeight = if (current) FontWeight.Bold else FontWeight.Normal)
            if (date != null) Text(date, color = Km.Muted, style = MaterialTheme.typography.bodySmall)
        }
    }
}
