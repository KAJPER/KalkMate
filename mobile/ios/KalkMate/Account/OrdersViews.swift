import SwiftUI

/// Zamówienia z konta (także złożone bez konta na ten sam e-mail) — jak w panelu kalkmate.pl.
struct OrdersView: View {
    @Environment(AppModel.self) private var model
    @State private var orders: [AccountOrder] = []
    @State private var loading = true
    @State private var error: String?

    var body: some View {
        List {
            if let error {
                Section { ErrorBanner(message: error) { Task { await load() } } }.listRowBackground(Color.clear)
            }
            Section {
                if loading && orders.isEmpty { LoadingRow() }
                ForEach(orders) { o in
                    NavigationLink(value: AccountRoute.order(o)) { OrderRow(order: o) }
                }
                if !loading && orders.isEmpty && error == nil {
                    Text("Nie masz jeszcze zamówień na tym koncie.").foregroundStyle(Color.kmMuted)
                }
            } footer: { KMFooter {
                Text("Widzisz zamówienia złożone na ten adres e-mail — także bez logowania.")
            }}
            .kmRow()
        }
        .kmList()
        .navigationTitle("Zamówienia")
        .task { await load() }
        .refreshable { await load() }
    }

    private func load() async {
        do {
            orders = try await model.account.orders()
            error = nil
        } catch {
            self.error = AccountError.describe(error)
        }
        loading = false
    }
}

private struct OrderRow: View {
    let order: AccountOrder

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(verbatim: order.orderNumber).font(.headline.monospaced())
                Spacer()
                Pill(text: orderStageLabel(order), tone: orderStageTone(order))
            }
            HStack {
                Text(verbatim: AccountFormat.date(order.createdAt))
                Spacer()
                Text(verbatim: AccountFormat.money(order.amount, currency: order.currency))
            }
            .font(.subheadline)
            .foregroundStyle(Color.kmMuted)
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
    }
}

func orderStageLabel(_ o: AccountOrder) -> String {
    switch o.stage {
    case "placed": return o.status == "pending" ? L("Czeka na płatność") : L("Złożone")
    case "paid": return L("Opłacone")
    case "packing": return L("Pakujemy")
    case "shipped": return L("Wysłane")
    case "delivered": return L("Dostarczone")
    case "cancelled": return L("Anulowane")
    default: return o.stage
    }
}

func orderStageTone(_ o: AccountOrder) -> Tone {
    switch o.stage {
    case "delivered": return .ok
    case "shipped", "packing", "paid": return .accent
    case "cancelled": return .danger
    default: return .warn
    }
}

private func stepLabel(_ key: String) -> String {
    switch key {
    case "placed": return L("Zamówienie złożone")
    case "paid": return L("Płatność przyjęta")
    case "packing": return L("Pakowanie")
    case "shipped": return L("Przekazane przewoźnikowi")
    case "delivered": return L("Dostarczone")
    default: return key
    }
}

struct OrderDetailView: View {
    let order: AccountOrder

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                VStack(alignment: .leading, spacing: 10) {
                    HStack(alignment: .firstTextBaseline) {
                        Eyebrow(text: L("Zamówienie"), color: .kmMuted)
                        Spacer()
                        Pill(text: orderStageLabel(order), tone: orderStageTone(order))
                    }
                    Text(verbatim: order.orderNumber).font(.title2.bold().monospaced())
                        .lineLimit(1).minimumScaleFactor(0.7)
                    Text(verbatim: AccountFormat.money(order.amount, currency: order.currency))
                        .font(.kmTitle)
                    Divider().overlay(Color.kmStroke)
                    InfoRow(label: L("Data zamówienia"), value: AccountFormat.date(order.createdAt, time: true))
                    InfoRow(label: L("Liczba sztuk"), value: "\(order.quantity)")
                    if let names = order.personalizedNames, !names.isEmpty {
                        InfoRow(label: L("Imiona na etykiecie"), value: names.joined(separator: ", "))
                    }
                    if order.invoiceSent == true {
                        InfoRow(label: L("Faktura"), value: L("wysłana e-mailem"), tone: .ok)
                    }
                }
                .kmCard()

                if order.stage == "cancelled" {
                    ErrorBanner(message: L("Zamówienie zostało anulowane. Jeśli płatność została pobrana, zwrot trafi na Twoje konto."))
                } else {
                    VStack(alignment: .leading, spacing: 0) {
                        CardHeader(title: L("Status realizacji"), symbol: "point.topleft.down.to.point.bottomright.curvepath")
                            .padding(.bottom, 12)
                        ForEach(Array(order.steps.enumerated()), id: \.offset) { i, step in
                            TimelineStep(label: stepLabel(step.key), date: step.at, done: step.done,
                                         current: step.done && (i + 1 == order.steps.count || !order.steps[i + 1].done),
                                         last: i + 1 == order.steps.count)
                        }
                    }
                    .kmCard()
                }

                if let t = order.tracking {
                    VStack(alignment: .leading, spacing: 10) {
                        CardHeader(title: L("Przesyłka"), symbol: "shippingbox")
                        if let c = t.carrier { InfoRow(label: L("Przewoźnik"), value: c) }
                        InfoRow(label: L("Numer przesyłki"), value: t.number)
                        if let s = t.url, let url = URL(string: s) {
                            Link(destination: url) {
                                Label("Śledź przesyłkę", systemImage: "location.magnifyingglass")
                            }
                            .buttonStyle(.kmSecondary)
                        }
                    }
                    .kmCard()
                }

                if let d = order.delivery {
                    VStack(alignment: .leading, spacing: 8) {
                        CardHeader(title: L("Dostawa"), symbol: "mappin.and.ellipse")
                        if let n = d.name, !n.isEmpty { Text(verbatim: n) }
                        if let p = d.pickupPoint, !p.isEmpty {
                            Text(L("Paczkomat %@", p)).font(.subheadline.weight(.semibold))
                            if let a = d.pickupPointAddress, !a.isEmpty {
                                Text(verbatim: a).font(.subheadline).foregroundStyle(Color.kmMuted)
                            }
                        } else {
                            let lines = [d.street, [d.postcode, d.city].compactMap { $0 }.joined(separator: " "), d.country]
                                .compactMap { $0 }.filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }
                            ForEach(lines, id: \.self) { Text(verbatim: $0).font(.subheadline).foregroundStyle(Color.kmMuted) }
                        }
                    }
                    .kmCard()
                }
            }
            .padding(16)
        }
        .background(Color.kmBackground.ignoresSafeArea())
        .navigationTitle(L("Zamówienie"))
        .navigationBarTitleDisplayMode(.inline)
    }
}

/// Krok osi czasu realizacji zamówienia.
private struct TimelineStep: View {
    let label: String
    let date: FlexDate?
    let done: Bool
    let current: Bool
    let last: Bool

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            VStack(spacing: 0) {
                ZStack {
                    Circle()
                        .fill(done ? Color.kmSignal : Color.kmCardHigh)
                        .frame(width: 24, height: 24)
                        .overlay(Circle().strokeBorder(done ? Color.kmInk.opacity(0.08) : Color.kmStroke))
                    if done {
                        Image(systemName: "checkmark").font(.system(size: 11, weight: .heavy)).foregroundStyle(Color.kmInk)
                    } else {
                        Circle().fill(Color.kmMuted.opacity(0.5)).frame(width: 6, height: 6)
                    }
                }
                .background(Circle().fill(current ? Color.kmSignal.opacity(0.3) : .clear).padding(-6))
                if !last {
                    Rectangle()
                        .fill(done ? Color.kmLime.opacity(0.7) : Color.kmStroke)
                        .frame(width: 2)
                        .frame(minHeight: 28)
                }
            }
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: label)
                    .font(.subheadline.weight(current ? .bold : .regular))
                    .foregroundStyle(done ? Color.kmText : Color.kmMuted)
                if let date, date.date != nil {
                    Text(verbatim: AccountFormat.date(date, time: true)).font(.caption).foregroundStyle(Color.kmMuted)
                }
            }
            .padding(.bottom, last ? 0 : 12)
            Spacer(minLength: 0)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(done ? L("%@ — zrobione", label) : L("%@ — oczekuje", label))
    }
}
