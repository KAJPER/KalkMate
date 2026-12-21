import Charts
import SwiftUI

/// Analityka i konwersja — dwie zakładki jak w desktopie: „Konwersja” (lejek, płatności
/// i odzyskiwanie, źródła płatności, odpadanie, podziały, zaangażowanie, przebieg dzienny)
/// i „Ruch i źródła” (wejścia, kanały / źródła / kampanie ze sprzedażą, strony, urządzenia,
/// godziny, generator linków UTM).
/// API: `GET /api/admin/conversion?days=`, `GET /api/admin/analytics/visits?days=`.
struct AnalyticsView: View {
    enum Tab: String, CaseIterable { case conversion = "Konwersja", traffic = "Ruch i źródła" }

    @Environment(APIClient.self) private var api

    @State private var tab: Tab = AdminSection.analytics.demoSubscreen == "ruch" ? .traffic : .conversion
    @State private var days = 30
    @State private var conversion: ConversionReport?
    @State private var visits: VisitsReport?
    @State private var error: String?
    @State private var loading = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                Picker("Widok", selection: $tab) {
                    ForEach(Tab.allCases, id: \.self) { Text($0.rawValue).tag($0) }
                }
                .pickerStyle(.segmented)
                MkPeriodPicker(days: $days)

                if let error {
                    ErrorBanner(message: error) { Task { await load() } }
                }

                switch tab {
                case .conversion:
                    if let c = conversion {
                        ConversionSections(report: c, days: days)
                    } else if loading || error == nil {
                        loadingRow
                    }
                case .traffic:
                    if let v = visits {
                        TrafficSections(report: v, days: days)
                    } else if loading || error == nil {
                        loadingRow
                    }
                }
            }
            .padding()
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle("Analityka")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                if loading {
                    ProgressView()
                } else {
                    Button { Task { await load() } } label: { Label("Odśwież", systemImage: "arrow.clockwise") }
                }
            }
        }
        .refreshable { await load() }
        .task(id: "\(tab.rawValue)|\(days)") { await load() }
    }

    private var loadingRow: some View {
        HStack { Spacer(); ProgressView("Ładowanie danych…"); Spacer() }.padding(.vertical, 40)
    }

    private func load() async {
        loading = true
        defer { loading = false }
        do {
            switch tab {
            case .conversion:
                let r = try await api.get("/api/admin/conversion?days=\(days)", as: ConversionReport.self)
                conversion = r
            case .traffic:
                let r = try await api.get("/api/admin/analytics/visits?days=\(days)", as: VisitsReport.self)
                visits = r
            }
            error = nil
        } catch is CancellationError {
        } catch {
            self.error = APIError.describe(error)
        }
    }
}

// MARK: - Konwersja

private let conversionCaveat = "Wskaźniki to stosunki liczników (licznik kroku / licznik poprzedniego kroku w tym samym okresie), bez śledzenia osób — mogą przekraczać 100%. Przy < ok. 30 zdarzeniach w kroku traktuj wynik jako szum."

private struct ConversionSections: View {
    let report: ConversionReport
    let days: Int

    enum Split: String, CaseIterable { case device = "Urządzenie", lang = "Język", source = "Źródło", campaign = "Kampania" }
    enum TimeTab: String, CaseIterable { case buy = "do sekcji zakupu", open = "do okna", submit = "do wysłania" }

    @State private var split: Split = .device
    @State private var timeTab: TimeTab = .buy
    @State private var showCaveat = false

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .top) {
                Text("Okres \(shortDay(report.period.from))–\(fullDay(report.period.to)) · porównanie z \(shortDay(report.previous.from))–\(fullDay(report.previous.to))")
                    .font(.caption).foregroundStyle(.secondary)
                Spacer()
                Button { showCaveat.toggle() } label: { Image(systemName: "info.circle") }
                    .accessibilityLabel("Jak liczymy wskaźniki")
                    .popover(isPresented: $showCaveat) {
                        Text(conversionCaveat).font(.callout).padding().frame(maxWidth: 320).presentationCompactAdaptation(.popover)
                    }
            }

            if report.isEmpty {
                ContentUnavailableView("Brak danych konwersji", systemImage: "line.3.horizontal.decrease",
                                       description: Text("W tym okresie nie zebrano jeszcze zdarzeń lejka."))
            } else {
                headline
                funnel
                if let p = report.payments { PaymentsCard(report: p) }
                paymentSources
                MkCard(title: "Gdzie odpadają — błędy w zamówieniu", subtitle: "Udział w błędach; pod spodem odsetek otwarć okna zamówienia") {
                    MkRankBars(rows: report.checkoutErrors.map {
                        MkRankRow(label: MarketingLabels.map(MarketingLabels.errors, $0.key), count: $0.count, pct: $0.pct,
                                  detail: $0.perFormOpen.map { "\(Fmt.pct($0)) otwarć okna zamówienia" })
                    }, tone: .danger)
                }
                MkCard(title: "Gdzie zamykają okno zamówienia", subtitle: "„Po zakupie” to zamknięcie po udanym zamówieniu") {
                    MkRankBars(rows: report.checkoutClose.map {
                        MkRankRow(label: MarketingLabels.map(MarketingLabels.closes, $0.key), count: $0.count, pct: $0.pct,
                                  tone: $0.key == "success" ? .success : nil)
                    }, tone: .warning)
                }
                breakdown
                Text("Zaangażowanie na stronie").font(.title3.weight(.semibold)).padding(.top, 4)
                rankCard("Głębokość przewijania", "Odsetek wejść, które dotarły do danej wysokości strony", report.scrollDepth, .accent) { "\($0)% strony" }
                rankCard("Obejrzane sekcje", "Sekcja widoczna w min. 35%; % wejść na landing", report.sections, .info) { MarketingLabels.map(MarketingLabels.sections, $0) }
                rankCard("Kliknięcia w przyciski (CTA)", "% wejść na landing", report.ctaClicks, .accent) { MarketingLabels.map(MarketingLabels.ctas, $0) }
                rankCard("Otwarte pytania FAQ", "Najczęściej otwierane pokazują obiekcje kupujących", report.faqOpens, .info) { "Pytanie nr \($0)" }
                rankCard("Interakcje w formularzu", "% otwarć okna zamówienia", report.planInteractions, .accent) { MarketingLabels.plan($0) }
                MkCard(title: "Kody rabatowe", subtitle: "Wynik sprawdzenia kodu (bez treści kodu)") {
                    MkRankBars(rows: report.coupon.map {
                        MkRankRow(label: MarketingLabels.map(MarketingLabels.coupons, $0.key), count: $0.count, pct: $0.pct,
                                  tone: $0.key == "ok" ? .success : nil)
                    }, tone: .warning)
                }
                timeToAction
                rankCard("Czas od startu płatności do opłacenia", "Od utworzenia zamówienia do wpłaty", report.timeToPay, .success) {
                    MarketingLabels.map(MarketingLabels.times, $0)
                }
                dailyChart
            }
        }
    }

    // MARK: Nagłówek

    private var headline: some View {
        let o = report.overall
        return TileGrid {
            rateTile("Landing → opłacone", o.landingToPaid, o.prevLandingToPaid)
            rateTile("Landing → płatność", o.landingToPayment, o.prevLandingToPayment)
            rateTile("Płatność → opłacone", o.paymentToPaid, o.prevPaymentToPaid)
            if let paid = report.steps.first(where: { $0.key == "paid" }) {
                StatTile(title: "Opłacone zamówienia", value: Fmt.int(paid.count),
                         subtitle: MkDelta.pct(paid.deltaPct).0 + " vs poprz.", tone: .success, symbol: "checkmark.seal")
            }
        }
    }

    private func rateTile(_ title: String, _ cur: Double?, _ prev: Double?) -> some View {
        let (delta, tone) = MkDelta.pp(cur, prev)
        return StatTile(title: title, value: Fmt.pct(cur), subtitle: "\(delta) · poprz. \(Fmt.pct(prev))", tone: tone == .danger ? .danger : .neutral)
    }

    // MARK: Lejek

    private var funnel: some View {
        MkCard(title: "Lejek zamówienia", subtitle: "Słupki proporcjonalne do liczby zdarzeń; „%” = licznik / poprzedni krok") {
            let maxCount = max(1, report.steps.map(\.count).max() ?? 1)
            VStack(alignment: .leading, spacing: 12) {
                ForEach(Array(report.steps.enumerated()), id: \.element.id) { i, s in
                    VStack(alignment: .leading, spacing: 4) {
                        HStack(alignment: .firstTextBaseline) {
                            Text(s.title).font(.subheadline)
                            Spacer()
                            Text(Fmt.int(s.count)).font(.subheadline.monospacedDigit().weight(.semibold))
                        }
                        MkBar(fraction: Double(s.count) / Double(maxCount), color: s.key == "paid" ? .green : .accentColor, height: 10)
                        HStack(spacing: 10) {
                            let cd = MkDelta.pct(s.deltaPct)
                            Text(cd.0).foregroundStyle(cd.1 == .neutral ? Color.secondary : cd.1.color)
                            if i > 0 {
                                Text("\(Fmt.pct(s.rateFromPrev)) z kroku")
                                let rd = MkDelta.pp(s.rateFromPrev, s.prevRateFromPrev)
                                Text(rd.0).foregroundStyle(rd.1 == .neutral ? Color.secondary : rd.1.color)
                            }
                            Spacer()
                            Text("poprz. \(Fmt.int(s.prev))").foregroundStyle(.secondary)
                        }
                        .font(.caption.monospacedDigit())
                    }
                    .accessibilityElement(children: .combine)
                }
            }
        }
    }

    // MARK: Źródła płatności

    @ViewBuilder private var paymentSources: some View {
        if !report.paymentsBySource.isEmpty {
            MkCard(title: "Płatności wg źródła", subtitle: "Kampanie, maile automatyczne i kanały — start płatności i opłacone") {
                VStack(spacing: 10) {
                    ForEach(report.paymentsBySource) { s in
                        VStack(alignment: .leading, spacing: 4) {
                            HStack {
                                Text(s.title).font(.subheadline.weight(.medium)).lineLimit(1)
                                StatusBadge(text: s.kindLabel.0, tone: s.kindLabel.1)
                                Spacer()
                                Text(Fmt.moneyPair(pln: s.revenuePln, eur: s.revenueEur)).font(.subheadline.monospacedDigit())
                            }
                            HStack {
                                Text("Start: \(Fmt.int(s.paymentStart)) (P24 \(s.paymentStartP24) · Stripe \(s.paymentStartStripe))")
                                Spacer()
                                Text("Opłacone: \(Fmt.int(s.paid)) · \(Fmt.pct(s.startToPaid))")
                            }
                            .font(.caption.monospacedDigit())
                            .foregroundStyle(.secondary)
                        }
                        .accessibilityElement(children: .combine)
                        if s.id != report.paymentsBySource.last?.id { Divider() }
                    }
                }
            }
        }
    }

    // MARK: Podział

    private var breakdown: some View {
        MkCard(title: "Podział", subtitle: "Urządzenie i język nie mają kroku „opłacone” — tam porównuj „→ płatność”") {
            Picker("Podział", selection: $split) {
                ForEach(Split.allCases, id: \.self) { Text($0.rawValue).tag($0) }
            }
            .pickerStyle(.segmented)
            let cfg: (rows: [ConversionBreakdown], labels: [(String, String)], hasPaid: Bool) = {
                switch split {
                case .device: return (report.byDevice, MarketingLabels.devices, false)
                case .lang: return (report.byLang, MarketingLabels.langs, false)
                case .source: return (report.bySource, MarketingLabels.channels, true)
                case .campaign: return (report.byCampaign, [], true)
                }
            }()
            let rows = cfg.rows
            let labels = cfg.labels
            let hasPaid = cfg.hasPaid
            if rows.isEmpty {
                Text("Brak danych w tym okresie").font(.callout).foregroundStyle(.secondary)
            }
            ForEach(rows) { r in
                VStack(alignment: .leading, spacing: 6) {
                    HStack {
                        Text(labels.isEmpty ? r.key : MarketingLabels.map(labels, r.key)).font(.subheadline.weight(.semibold))
                        Spacer()
                        Text("\(Fmt.int(r.landingView)) wejść").font(.caption.monospacedDigit()).foregroundStyle(.secondary)
                    }
                    Grid(alignment: .leading, horizontalSpacing: 10, verticalSpacing: 2) {
                        GridRow {
                            cell("Sekcja", r.viewBuy)
                            cell("Okno", r.formOpen)
                            cell("Wysłane", r.formSubmit)
                            cell("Płatność", r.paymentStart)
                            if hasPaid { cell("Opłacone", r.paid) }
                        }
                    }
                    HStack(spacing: 12) {
                        Text("sekcja → okno \(Fmt.pct(r.viewToOpen))")
                        Text("→ płatność \(Fmt.pct(r.landingToPayment))")
                        if hasPaid { Text("→ opłacone \(Fmt.pct(r.landingToPaid))").foregroundStyle(.green) }
                    }
                    .font(.caption2.monospacedDigit())
                    .foregroundStyle(.secondary)
                }
                .padding(.vertical, 4)
                .accessibilityElement(children: .combine)
                if r.id != rows.last?.id { Divider() }
            }
        }
    }

    private func cell(_ title: String, _ n: Int) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(title).font(.caption2).foregroundStyle(.secondary)
            Text(Fmt.int(n)).font(.footnote.monospacedDigit())
        }
    }

    // MARK: Zaangażowanie

    private func rankCard(_ title: String, _ subtitle: String, _ items: [ConversionRank], _ tone: Tone,
                          label: @escaping (String) -> String) -> some View {
        MkCard(title: title, subtitle: subtitle) {
            MkRankBars(rows: items.map { MkRankRow(label: label($0.key), count: $0.count, pct: $0.pct) }, tone: tone)
        }
    }

    private var timeToAction: some View {
        MkCard(title: "Czas od wczytania strony…", subtitle: "Od załadowania strony (nie od pierwszej wizyty) do kroku") {
            Picker("Krok", selection: $timeTab) {
                ForEach(TimeTab.allCases, id: \.self) { Text($0.rawValue).tag($0) }
            }
            .pickerStyle(.segmented)
            let list: [ConversionRank] = {
                switch timeTab {
                case .buy: return report.timeToBuy
                case .open: return report.timeToOpen
                case .submit: return report.timeToSubmit
                }
            }()
            let total = list.reduce(0) { $0 + $1.count }
            MkRankBars(rows: list.map {
                MkRankRow(label: MarketingLabels.map(MarketingLabels.times, $0.key), count: $0.count,
                          pct: total > 0 ? Double($0.count) / Double(total) * 100 : nil)
            }, tone: .info)
        }
    }

    // MARK: Przebieg dzienny

    private struct Point: Identifiable {
        var date: Date
        var series: String
        var value: Int
        var id: String { "\(series)\(date.timeIntervalSince1970)" }
    }

    private var dailyChart: some View {
        let series: [(String, KeyPath<ConversionDay, Int>)] = [
            ("Wejścia", \.landingView), ("Sekcja zakupu", \.viewBuy), ("Okno zamówienia", \.formOpen),
            ("Wysłane", \.formSubmit), ("Płatność", \.paymentStart), ("Opłacone", \.paid),
        ]
        let points: [Point] = report.daily.flatMap { d -> [Point] in
            guard let date = d.date else { return [] }
            return series.map { Point(date: date, series: $0.0, value: d[keyPath: $0.1]) }
        }
        return MkCard(title: "Przebieg dzienny — ostatnie \(days) dni", subtitle: "Zdarzenia każdego kroku lejka w danym dniu") {
            if points.isEmpty {
                Text("Brak danych w tym okresie").font(.callout).foregroundStyle(.secondary)
            } else {
                Chart(points) { p in
                    LineMark(x: .value("Dzień", p.date, unit: .day), y: .value("Zdarzenia", p.value))
                        .foregroundStyle(by: .value("Krok", p.series))
                        .interpolationMethod(.monotone)
                        .lineStyle(StrokeStyle(lineWidth: p.series == "Opłacone" ? 3 : 1.6))
                }
                .chartForegroundStyleScale([
                    "Wejścia": Color.secondary, "Sekcja zakupu": Color.blue, "Okno zamówienia": Color.accentColor,
                    "Wysłane": Color.orange, "Płatność": Color.purple, "Opłacone": Color.green,
                ])
                .chartLegend(position: .bottom, alignment: .leading)
                .frame(height: 240)
            }
        }
    }

    private func shortDay(_ s: String) -> String {
        guard let d = JSONDate.parse(s) else { return s }
        let f = DateFormatter()
        f.locale = Locale(identifier: "pl_PL")
        f.dateFormat = "d.MM"
        return f.string(from: d)
    }

    private func fullDay(_ s: String) -> String {
        guard let d = JSONDate.parse(s) else { return s }
        return Fmt.date(d, tz: Fmt.warsaw)
    }
}

// MARK: - Płatności i odzyskiwanie

private struct PaymentsCard: View {
    let report: PaymentsReport

    var body: some View {
        let t = report.total
        VStack(alignment: .leading, spacing: 10) {
            Text("Płatności i odzyskiwanie").font(.title3.weight(.semibold)).padding(.top, 4)
            TileGrid {
                StatTile(title: "Rozpoczęte płatności", value: Fmt.int(t.paymentStarts),
                         subtitle: "→ opłacone \(Fmt.pct(t.startToPaidPct))", symbol: "creditcard")
                StatTile(title: "Opłacone", value: Fmt.int(t.paid),
                         subtitle: "\(Fmt.int(t.paidWithoutReminder)) bez przypomnienia", tone: .success, symbol: "checkmark.circle")
                StatTile(title: "Porzucone", value: Fmt.int(t.abandoned), subtitle: Fmt.pct(t.abandonPct) + " prób",
                         tone: .warning, symbol: "cart.badge.minus")
                StatTile(title: "Odzyskane przypomnieniami", value: Fmt.int(t.recovered),
                         subtitle: "\(t.recoveredRevenue.text) · \(Fmt.pct(t.recoveryPct)) z \(Fmt.int(t.remindersSent))",
                         tone: .accent, symbol: "arrow.uturn.backward.circle")
                StatTile(title: "Domknięte automatycznie", value: Fmt.int(t.autoSettled), subtitle: "zgubiony webhook P24",
                         tone: .info, symbol: "gearshape.2")
            }
            MkCard(title: "Per dostawca") {
                ForEach(report.providers + [report.total]) { p in
                    VStack(alignment: .leading, spacing: 4) {
                        HStack {
                            Text(p.title).font(.subheadline.weight(.semibold))
                            Spacer()
                            Text("\(Fmt.int(p.paid)) / \(Fmt.int(p.paymentStarts))").font(.subheadline.monospacedDigit())
                        }
                        HStack(spacing: 10) {
                            Text("opłacone \(Fmt.pct(p.startToPaidPct))")
                            Text("porzucone \(Fmt.int(p.abandoned))")
                            Text("odzyskane \(Fmt.int(p.recovered)) · \(p.recoveredRevenue.text)")
                        }
                        .font(.caption.monospacedDigit())
                        .foregroundStyle(.secondary)
                    }
                    .accessibilityElement(children: .combine)
                }
                Divider()
                InfoRow(label: "Mediana P24: zamówienie → wpłata", value: report.p24MedianMinutesToPay.map {
                    $0 >= 120 ? "\(Fmt.decimal($0 / 60)) godz." : "\(Fmt.decimal($0, digits: 0)) min"
                } ?? "—")
                InfoRow(label: "Kody −5% z przypomnień", value: "\(Fmt.int(report.reminderCouponsIssued)) wydanych · \(Fmt.int(report.reminderCouponsUsed)) użytych")
                if let r = report.stripeRetentionDays, r > 0, report.days > r {
                    Text("Próby Stripe są przechowywane \(r) dni — dane Stripe dla \(report.days) dni są niepełne.")
                        .font(.caption).foregroundStyle(.secondary)
                }
            }
        }
    }
}

// MARK: - Ruch i źródła

private struct TrafficSections: View {
    let report: VisitsReport
    let days: Int

    enum SourceTab: String, CaseIterable { case channels = "Kanały", top = "Źródła", campaigns = "Kampanie" }
    @State private var sourceTab: SourceTab = .channels

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            TileGrid {
                StatTile(title: "Wyświetlenia (okres)", value: Fmt.int(report.totalViews),
                         subtitle: "śr. \(Fmt.int(report.avgDailyViews))/dzień", symbol: "eye")
                StatTile(title: "Unikalni odwiedzający", value: Fmt.int(report.uniqueVisitors),
                         subtitle: "ostatnie \(days) dni", tone: .accent, symbol: "person.2")
                StatTile(title: "Dzisiaj", value: Fmt.int(report.todayViews), subtitle: todayText, symbol: "sun.max")
                StatTile(title: "Telefon / komputer", value: devicesText, subtitle: "udział wejść", symbol: "iphone")
            }
            dailyChart
            if let s = report.sources { sources(s) }
            MkCard(title: "Najpopularniejsze strony") {
                MkRankBars(rows: report.topPages.map { MkRankRow(label: MarketingLabels.page($0.name), count: $0.count, pct: share($0.count, report.totalViews)) }, limit: 10)
            }
            MkCard(title: "Źródła ruchu (referrer)") {
                let total = report.referrers.reduce(0) { $0 + $1.count }
                MkRankBars(rows: report.referrers.map { MkRankRow(label: $0.name, count: $0.count, pct: share($0.count, total)) }, tone: .info, limit: 10)
            }
            if !report.byDomain.isEmpty {
                MkCard(title: "Ruch wg domeny") {
                    MkRankBars(rows: report.byDomain.map { MkRankRow(label: $0.name, count: $0.count, pct: share($0.count, report.totalViews)) })
                }
            }
            hourlyChart
            UTMBuilderCard()
        }
    }

    private var todayText: String {
        // Dwie stałe linie (podpis kafelka ma ich maks. 2): unikalni, potem porównanie z wczoraj —
        // strzałka spięta z liczbą spacjami nierozdzielającymi (wcześniej lądowała sama w linii).
        let nb = Fmt.nbsp
        let unique = "\(Fmt.int(report.todayUnique))\(nb)unikalnych"
        if report.yesterdayViews <= 0 { return "\(unique)\nwczoraj brak danych" }
        let arrow = report.todayViews > report.yesterdayViews ? "▲" : "▼"
        return "\(unique)\n\(arrow)\(nb)wczoraj\(nb)\(Fmt.int(report.yesterdayViews))"
    }

    private var devicesText: String {
        let total = report.mobile + report.desktop
        guard total > 0 else { return "—" }
        let m = Int((Double(report.mobile) / Double(total) * 100).rounded())
        return "\(m)% / \(100 - m)%"
    }

    private func share(_ n: Int, _ total: Int) -> Double? {
        total > 0 ? Double(n) / Double(total) * 100 : nil
    }

    private var dailyChart: some View {
        MkCard(title: "Ruch dzienny — ostatnie \(days) dni") {
            let rows = report.daily.filter { $0.day != nil }
            if rows.isEmpty {
                Text("Brak danych").font(.callout).foregroundStyle(.secondary)
            } else {
                Chart {
                    ForEach(rows) { d in
                        let date = d.day ?? Date()
                        AreaMark(x: .value("Dzień", date, unit: .day), y: .value("Wejścia", d.views))
                            .foregroundStyle(Color.accentColor.opacity(0.15))
                            .interpolationMethod(.monotone)
                        LineMark(x: .value("Dzień", date, unit: .day), y: .value("Wejścia", d.views))
                            .foregroundStyle(by: .value("Seria", "Wyświetlenia"))
                            .interpolationMethod(.monotone)
                        LineMark(x: .value("Dzień", date, unit: .day), y: .value("Wejścia", d.unique))
                            .foregroundStyle(by: .value("Seria", "Unikalni"))
                            .interpolationMethod(.monotone)
                    }
                }
                .chartForegroundStyleScale(["Wyświetlenia": Color.accentColor, "Unikalni": Color.green])
                .chartLegend(position: .bottom, alignment: .leading)
                .frame(height: 200)
            }
        }
    }

    private var hourlyChart: some View {
        MkCard(title: "Aktywność wg godziny", subtitle: "Kiedy użytkownicy odwiedzają stronę") {
            if report.hourly.isEmpty {
                Text("Brak danych").font(.callout).foregroundStyle(.secondary)
            } else {
                Chart(report.hourly) { h in
                    BarMark(x: .value("Godzina", Int(h.name) ?? 0), y: .value("Wejścia", h.count))
                        .foregroundStyle(Color.accentColor)
                }
                .chartXAxis {
                    AxisMarks(values: [0, 3, 6, 9, 12, 15, 18, 21]) { v in
                        AxisGridLine()
                        AxisValueLabel { if let h = v.as(Int.self) { Text("\(h):00") } }
                    }
                }
                .frame(height: 160)
                if let peak = report.hourly.max(by: { $0.count < $1.count }) {
                    Text("Szczyt: \(peak.name):00 (\(Fmt.int(peak.count)) wejść)").font(.caption).foregroundStyle(.secondary)
                }
            }
        }
    }

    private func sources(_ s: VisitSources) -> some View {
        MkCard(title: "Źródła i sprzedaż", subtitle: s.unattributed > 0
            ? "Ostatnie źródło przed zakupem · \(s.unattributed) z \(s.totalOrders) zamówień bez źródła"
            : "Wejścia i opłacone zamówienia wg ostatniego źródła przed zakupem") {
            Picker("Źródła", selection: $sourceTab) {
                ForEach(SourceTab.allCases, id: \.self) { Text($0.rawValue).tag($0) }
            }
            .pickerStyle(.segmented)
            let rows: [SourceAgg] = {
                switch sourceTab {
                case .channels: return s.channels
                case .top: return s.top
                case .campaigns: return s.campaigns
                }
            }()
            if rows.isEmpty {
                Text(sourceTab == .campaigns ? "Brak linków z utm_campaign w tym okresie" : "Brak danych w tym okresie")
                    .font(.callout).foregroundStyle(.secondary)
            }
            ForEach(rows) { r in
                VStack(alignment: .leading, spacing: 3) {
                    HStack {
                        VStack(alignment: .leading, spacing: 1) {
                            Text(r.name.isEmpty ? "—" : r.name).font(.subheadline.weight(.medium)).lineLimit(1)
                            if !r.sub.isEmpty { Text(r.sub).font(.caption2).foregroundStyle(.secondary) }
                        }
                        Spacer()
                        Text(r.revenueText).font(.subheadline.monospacedDigit())
                    }
                    HStack(spacing: 12) {
                        Text("\(Fmt.int(r.sessions)) wejść")
                        Text("\(Fmt.int(r.orders)) zam.").foregroundStyle(r.orders > 0 ? Color.accentColor : Color.secondary)
                        Text("konw. \(r.conversionText)")
                    }
                    .font(.caption.monospacedDigit())
                    .foregroundStyle(.secondary)
                }
                .accessibilityElement(children: .combine)
                if r.id != rows.last?.id { Divider() }
            }
        }
    }
}

// MARK: - Generator linków UTM

private struct UTMBuilderCard: View {
    @State private var expanded = false
    @State private var url = "https://kalkmate.pl/"
    @State private var source = "tiktok"
    @State private var medium = "social"
    @State private var campaign = ""
    @State private var toast: ToastMessage?

    var body: some View {
        MkCard {
            DisclosureGroup(isExpanded: $expanded) {
                VStack(alignment: .leading, spacing: 10) {
                    Text("Wklejaj taki link w bio, opisy filmów i posty — w tabelach zobaczysz, ile z niego było wejść i zamówień.")
                        .font(.caption).foregroundStyle(.secondary)
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            ForEach(UTMLink.presets, id: \.label) { p in
                                let on = p.source == source && p.medium == medium
                                Button(p.label) {
                                    source = p.source
                                    medium = p.medium
                                }
                                .buttonStyle(.bordered)
                                .tint(on ? Color.accentColor : Color.secondary)
                                .controlSize(.small)
                            }
                        }
                    }
                    field("Adres strony", $url, keyboard: .URL)
                    field("Kampania (utm_campaign)", $campaign, prompt: "np. film-promo-grudzien")
                    HStack {
                        field("Źródło", $source)
                        field("Medium", $medium)
                    }
                    if let link = UTMLink.build(url: url, source: source, medium: medium, campaign: campaign) {
                        Text(link).font(.footnote.monospaced()).foregroundStyle(Color.accentColor).textSelection(.enabled)
                        HStack {
                            Button {
                                UIPasteboard.general.string = link
                                toast = ToastMessage(text: "Skopiowano link z UTM")
                            } label: { Label("Kopiuj link", systemImage: "doc.on.doc") }
                                .accentProminentButton()
                            ShareLink(item: link) { Label("Udostępnij", systemImage: "square.and.arrow.up") }
                                .buttonStyle(.bordered)
                        }
                    } else {
                        Label("Nieprawidłowy adres strony (podaj pełny adres, np. https://kalkmate.pl/).", systemImage: "exclamationmark.triangle")
                            .font(.caption).foregroundStyle(.orange)
                    }
                }
                .padding(.top, 8)
            } label: {
                Label("Generator linków z UTM", systemImage: "link.badge.plus").font(.headline)
            }
        }
        .toast($toast)
    }

    private func field(_ title: String, _ value: Binding<String>, prompt: String = "", keyboard: UIKeyboardType = .default) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(title).font(.caption).foregroundStyle(.secondary)
            TextField(title, text: value, prompt: Text(prompt))
                .textFieldStyle(.roundedBorder)
                .keyboardType(keyboard)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
        }
    }
}
