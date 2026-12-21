import SwiftUI

/// Pulpit: sprzedaż, kolejka realizacji, konwersja i odzyskiwanie płatności.
/// API: `GET /api/admin/mobile/summary`, `GET /api/admin/conversion/payments?days=`.
struct DashboardView: View {
    @Environment(APIClient.self) private var api
    @Environment(AppRouter.self) private var router

    @State private var summary: MobileSummary?
    @State private var summaryError: String?
    @State private var payments: PaymentsReport?
    @State private var paymentsError: String?
    @State private var paymentDays = 30
    @State private var loading = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    Text(Fmt.longDay(Date()).prefix(1).uppercased() + Fmt.longDay(Date()).dropFirst())
                        .font(.subheadline)
                        .foregroundStyle(.secondary)

                    if let summaryError {
                        ErrorBanner(message: summaryError) { Task { await load() } }
                    }

                    salesSection
                    queueSection
                    conversionSection
                    paymentsSection

                    if let at = summary?.generatedAt {
                        Text("Stan na \(Fmt.dateTime(at))")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                            .frame(maxWidth: .infinity)
                            .padding(.top, 4)
                    }
                }
                .padding()
            }
            .background(Color(.systemGroupedBackground))
            .navigationTitle("Pulpit")
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    if loading {
                        ProgressView()
                    } else {
                        Button {
                            Task { await load() }
                        } label: {
                            Label("Odśwież", systemImage: "arrow.clockwise")
                        }
                    }
                }
            }
            .refreshable { await load() }
            .task { await load() }
            .navigationDestination(for: OrderRef.self) { ref in
                OrderDetailView(orderId: ref.id)
            }
        }
    }

    // MARK: - Sekcje

    @ViewBuilder private var salesSection: some View {
        SectionHeader(title: "Sprzedaż", trailing: "opłacone")
        TileGrid {
            salesTile("Dziś", summary?.salesToday, symbol: "sun.max")
            salesTile("7 dni", summary?.sales7d, symbol: "calendar")
            salesTile("30 dni", summary?.sales30d, symbol: "calendar.badge.clock")
            if let unpaid = summary?.unpaid {
                StatTile(title: "Nieopłacone", value: Fmt.int(unpaid), subtitle: "czekają na płatność",
                         tone: .neutral, symbol: "creditcard.trianglebadge.exclamationmark")
            }
        }
    }

    private func salesTile(_ title: String, _ b: SalesBucket?, symbol: String) -> some View {
        StatTile(
            title: title,
            value: b.map { $0.moneyText == "—" ? Fmt.money(0, "pln") : $0.moneyText } ?? "—",
            subtitle: b?.count.map { Fmt.plural($0, "zamówienie", "zamówienia", "zamówień") } ?? "",
            tone: .neutral,
            symbol: symbol
        )
    }

    @ViewBuilder private var queueSection: some View {
        SectionHeader(title: "Do realizacji", trailing: "opłacone, niewysłane")
        Button {
            router.tab = .fulfillment
        } label: {
            TileGrid {
                let q = summary?.queue
                StatTile(title: "W kolejce", value: q?.total.map(Fmt.int) ?? "—",
                         subtitle: "otwórz Realizację", tone: .neutral, symbol: "shippingbox")
                StatTile(title: "Najstarsze czeka", value: summary?.oldestText ?? "—",
                         subtitle: "od opłacenia", tone: summary?.oldestTone ?? .neutral, symbol: "clock")
                StatTile(title: "Nieruszone", value: q?.unfulfilled.map(Fmt.int) ?? "—",
                         tone: (q?.unfulfilled ?? 0) > 0 ? .warning : .neutral, symbol: "circle.dashed")
                StatTile(title: "W realizacji", value: q?.inProgress.map(Fmt.int) ?? "—", tone: .info, symbol: "hammer")
                StatTile(title: "Pakujemy", value: q?.packing.map(Fmt.int) ?? "—",
                         subtitle: "etykieta gotowa", tone: .neutral, symbol: "shippingbox.and.arrow.backward")
            }
        }
        .buttonStyle(.plain)
        .accessibilityHint("Otwiera zakładkę Realizacja")

        if let oldest = summary?.queue.oldest, !oldest.isEmpty {
            VStack(spacing: 0) {
                ForEach(oldest) { item in
                    NavigationLink(value: OrderRef(id: item.id)) {
                        HStack {
                            Text(item.orderNumber).font(.body.monospaced())
                            StatusBadge.fulfillment(item.fulfillmentStatus)
                            Spacer()
                            let tone = Fmt.waitTone(seconds: item.waitingDays * Fmt.day)
                            Text(item.waitingDays < 1 ? "< 1 dnia" : Fmt.plural(item.waitingDays, "dzień", "dni", "dni"))
                                .font(.callout.weight(.semibold))
                                .foregroundStyle(tone == .neutral ? Color.secondary : tone.color)
                            Image(systemName: "chevron.right").font(.caption).foregroundStyle(.tertiary)
                        }
                        .padding(.vertical, 10)
                        .padding(.horizontal, 12)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    if item.id != oldest.last?.id { Divider().padding(.leading, 12) }
                }
            }
            .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        }
    }

    @ViewBuilder private var conversionSection: some View {
        SectionHeader(title: "Konwersja i odzyskiwanie")
        TileGrid {
            let c = summary?.conversion7d
            StatTile(
                title: "Start płatności → opłacone (7 dni)",
                value: Fmt.pct(c?.pct),
                subtitle: c.flatMap { (c: ConversionStat) -> String? in
                    guard let s = c.starts, let p = c.paid else { return nil }
                    return "\(Fmt.int(p)) z \(Fmt.int(s)) startów"
                } ?? "",
                tone: .accent,
                symbol: "arrow.right.circle"
            )
            let r = summary?.recovered30d
            StatTile(
                title: "Odzyskane przypomnieniami (30 dni)",
                value: r.map { Fmt.moneyPair(pln: $0.pln, eur: $0.eur) } ?? "—",
                subtitle: r.map { (r: RecoveredStat) -> String in
                    var parts: [String] = []
                    if let n = r.count { parts.append(Fmt.plural(n, "zamówienie", "zamówienia", "zamówień")) }
                    if let p = r.recoveryPct { parts.append("\(Fmt.pct(p)) przypomnień") }
                    return parts.joined(separator: " · ")
                } ?? "",
                tone: .success,
                symbol: "arrow.uturn.backward.circle"
            )
        }
    }

    @ViewBuilder private var paymentsSection: some View {
        HStack {
            SectionHeader(title: "Płatności i odzyskiwanie")
            Picker("Okres", selection: $paymentDays) {
                Text("7 dni").tag(7)
                Text("30 dni").tag(30)
                Text("90 dni").tag(90)
            }
            .pickerStyle(.menu)
            .onChange(of: paymentDays) { _, _ in Task { await loadPayments() } }
        }
        if let paymentsError {
            ErrorBanner(message: paymentsError) { Task { await loadPayments() } }
        }
        if let p = payments {
            VStack(alignment: .leading, spacing: 0) {
                PaymentRowView(row: p.total, highlight: true)
                ForEach(p.providers.filter { $0.paymentStarts > 0 || $0.paid > 0 }) { row in
                    Divider()
                    PaymentRowView(row: row, highlight: false)
                }
            }
            .padding(.horizontal, 12)
            .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 14, style: .continuous))

            VStack(alignment: .leading, spacing: 4) {
                if p.reminderCouponsIssued > 0 {
                    Text("Kupony w przypomnieniach: \(Fmt.int(p.reminderCouponsUsed)) z \(Fmt.int(p.reminderCouponsIssued)) użytych")
                }
                if let m = p.p24MedianMinutesToPay {
                    Text("Mediana czasu do zapłaty (P24): \(Fmt.decimal(m)) min")
                }
            }
            .font(.caption)
            .foregroundStyle(.secondary)
        } else if paymentsError == nil {
            ProgressView().frame(maxWidth: .infinity).padding()
        }
    }

    // MARK: - Dane

    private func load() async {
        loading = true
        defer { loading = false }
        async let s: Void = loadSummary()
        async let p: Void = loadPayments()
        _ = await (s, p)
    }

    private func loadSummary() async {
        do {
            summary = try await api.get("/api/admin/mobile/summary", as: MobileSummary.self)
            summaryError = nil
        } catch is CancellationError {
        } catch {
            summaryError = APIError.describe(error)
        }
    }

    private func loadPayments() async {
        do {
            payments = try await api.get("/api/admin/conversion/payments?days=\(paymentDays)", as: PaymentsReport.self)
            paymentsError = nil
        } catch is CancellationError {
        } catch {
            paymentsError = APIError.describe(error)
        }
    }
}

/// Wiersz dostawcy płatności: starty → opłacone, porzucone, przypomnienia, odzyskane.
private struct PaymentRowView: View {
    let row: PaymentProviderRow
    let highlight: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(row.title).font(highlight ? .headline : .subheadline.weight(.semibold))
                Spacer()
                Text(Fmt.pct(row.startToPaidPct))
                    .font(.subheadline.weight(.semibold).monospacedDigit())
                    .foregroundStyle(Color.accentColor)
                    .accessibilityLabel("Konwersja \(Fmt.pct(row.startToPaidPct))")
            }
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 14) { metrics }
                VStack(alignment: .leading, spacing: 4) { metrics }
            }
            .font(.caption)
            .foregroundStyle(.secondary)
            if row.recovered > 0 {
                Text("Odzyskane: \(Fmt.int(row.recovered)) · \(row.recoveredRevenue.text) · \(Fmt.pct(row.recoveryPct)) przypomnień")
                    .font(.caption)
                    .foregroundStyle(.green)
            }
        }
        .padding(.vertical, 10)
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder private var metrics: some View {
        Text("Starty \(Fmt.int(row.paymentStarts))")
        Text("Opłacone \(Fmt.int(row.paid))")
        Text("Porzucone \(Fmt.int(row.abandoned))")
        Text("Przypomnienia \(Fmt.int(row.remindersSent))")
    }
}
