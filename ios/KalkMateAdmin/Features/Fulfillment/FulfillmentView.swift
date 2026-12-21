import SwiftUI

/// Filtr kolejki wg statusu realizacji.
enum QueueFilter: String, CaseIterable, Identifiable {
    case all, unfulfilled, inProgress, packing

    var id: String { rawValue }

    var label: String {
        switch self {
        case .all: return "Wszystkie"
        case .unfulfilled: return "Nieruszone"
        case .inProgress: return "W realizacji"
        case .packing: return "Pakujemy"
        }
    }

    func matches(_ o: Order) -> Bool {
        switch self {
        case .all: return true
        case .unfulfilled: return o.stage == "unfulfilled"
        case .inProgress: return o.stage == "in_progress"
        case .packing: return o.stage == "packing"
        }
    }
}

/// Realizacja: opłacone, niewysłane zamówienia od NAJDŁUŻEJ czekającego (jak `queue.rs`).
/// API: `GET /api/admin/orders?view=to_ship&sort=oldest`, `PATCH /api/admin/orders/{id}`,
/// `POST …/basecourier` (+ `GET …/basecourier/label`).
struct FulfillmentView: View {
    @Environment(APIClient.self) private var api
    @Environment(PushManager.self) private var push

    /// Kolejka jest mała — jedna strona = maksimum API.
    private static let pageSize = 200
    private static let refreshSeconds: Double = 60

    @State private var orders: [Order] = []
    @State private var total: Int?
    @State private var hasMore = false
    @State private var nextOffset = 0
    @State private var loading = false
    @State private var loadedOnce = false
    @State private var error: String?
    @State private var filter: QueueFilter = .all
    @State private var busyId: String?
    @State private var confirmShipped: Order?
    @State private var confirmShip: Order?
    @State private var labelFile: LabelFile?
    @State private var toast: ToastMessage?
    @State private var now = Date()

    /// Pozycja w kolejce (od 1) + zamówienie.
    private struct Entry: Identifiable {
        let position: Int
        let order: Order
        var id: String { order.id }
    }

    private var visible: [Entry] {
        orders.enumerated().filter { filter.matches($0.element) }.map { Entry(position: $0.offset + 1, order: $0.element) }
    }

    private func count(_ f: QueueFilter) -> Int { orders.filter(f.matches).count }

    private var oldestSeconds: Int? {
        orders.compactMap(\.waitingSince).map { Int(now.timeIntervalSince($0)) }.max()
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    summaryTiles
                        .listRowInsets(EdgeInsets())
                        .listRowBackground(Color.clear)
                    // Kapsułki jak w Zamówieniach (segmenty ucinały etykiety przy większym tekście).
                    FilterChips(selection: $filter, chips: QueueFilter.allCases.map { f in
                        FilterChip(value: f, label: f.label, count: f == .all ? orders.count : count(f))
                    })
                    .listRowInsets(EdgeInsets(top: 4, leading: 0, bottom: 4, trailing: 0))
                    .listRowBackground(Color.clear)
                }

                if let error {
                    Section {
                        ErrorBanner(message: error) { Task { await reload() } }
                            .listRowInsets(EdgeInsets())
                            .listRowBackground(Color.clear)
                    }
                }

                Section {
                    if visible.isEmpty {
                        emptyState
                    }
                    ForEach(visible) { entry in
                        let order = entry.order
                        NavigationLink(value: OrderRef(id: order.id)) {
                            QueueCard(position: entry.position, order: order, now: now, busy: busyId == order.id)
                        }
                        .swipeActions(edge: .leading, allowsFullSwipe: true) {
                            if order.stage == "unfulfilled" {
                                Button {
                                    Task { await setStatus(order, "in_progress", "w realizacji") }
                                } label: {
                                    Label("Zacznij", systemImage: "play.fill")
                                }
                                .tint(.blue)
                            }
                        }
                        .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                            Button {
                                confirmShipped = order
                            } label: {
                                Label("Wysłane", systemImage: "truck.box.fill")
                            }
                            .tint(.green)
                            if order.hasShipment || order.canShipInPost {
                                Button {
                                    labelAction(order)
                                } label: {
                                    Label("Etykieta", systemImage: "tag.fill")
                                }
                                .tint(.orange)
                            }
                        }
                        .contextMenu { contextMenu(order) }
                        .disabled(busyId != nil && busyId != order.id)
                    }
                    if hasMore {
                        Button("Załaduj więcej") { Task { await loadMore() } }
                            .disabled(loading)
                    }
                } footer: {
                    if !orders.isEmpty {
                        Text("Wyświetlono \(visible.count) z \(total ?? orders.count). Przesuń w prawo, aby zacząć; w lewo — wysłane lub etykieta.")
                    }
                }
            }
            .navigationTitle("Realizacja")
            .navigationDestination(for: OrderRef.self) { ref in
                OrderDetailView(orderId: ref.id)
            }
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    if loading {
                        ProgressView()
                    } else {
                        Button {
                            Task { await reload() }
                        } label: {
                            Label("Odśwież", systemImage: "arrow.clockwise")
                        }
                    }
                }
            }
            .refreshable { await reload() }
            .task {
                // Auto-odświeżanie co 60 s, gdy zakładka jest widoczna.
                while !Task.isCancelled {
                    if busyId == nil && confirmShip == nil && confirmShipped == nil {
                        await reload()
                    }
                    try? await Task.sleep(for: .seconds(Self.refreshSeconds))
                }
            }
            .confirmationDialog(
                "Oznaczyć jako wysłane?",
                isPresented: Binding(get: { confirmShipped != nil }, set: { if !$0 { confirmShipped = nil } }),
                titleVisibility: .visible,
                presenting: confirmShipped
            ) { o in
                Button("Wysłane") { Task { await setStatus(o, "shipped", "wysłane") } }
                Button("Anuluj", role: .cancel) {}
            } message: { o in
                Text("\(o.orderNumber) zniknie z kolejki, a klient dostanie maila o zmianie statusu.")
            }
            .confirmationDialog(
                "Nadać paczkę?",
                isPresented: Binding(get: { confirmShip != nil }, set: { if !$0 { confirmShip = nil } }),
                titleVisibility: .visible,
                presenting: confirmShip
            ) { o in
                Button("Nadaj InPost (płatne)") { Task { await ship(o) } }
                Button("Anuluj", role: .cancel) {}
            } message: { o in
                Text("Nadać paczkę InPost Paczkomat dla \(o.orderNumber) (\(o.pickupPoint)) przez Base Courier?\n\nTo PŁATNE nadanie. Po nadaniu zamówienie przejdzie w „Pakujemy”, a etykieta otworzy się jako PDF.")
            }
            .sheet(item: $labelFile) { LabelPreview(file: $0) }
            .toast($toast)
        }
    }

    // MARK: - Widoki pomocnicze

    private var summaryTiles: some View {
        let nNew = count(.unfulfilled)
        let partial = hasMore ? "z załadowanych" : ""
        return TileGrid {
            StatTile(title: "W kolejce", value: Fmt.int(total ?? orders.count), subtitle: "opłacone, niewysłane",
                     symbol: "shippingbox")
            if let s = oldestSeconds {
                StatTile(title: "Najstarsze czeka", value: Fmt.waitText(seconds: s), subtitle: "od opłacenia",
                         tone: Fmt.waitTone(seconds: s), symbol: "clock")
            } else {
                StatTile(title: "Najstarsze czeka", value: "—", symbol: "clock")
            }
            StatTile(title: "Nieruszone", value: Fmt.int(nNew), subtitle: partial,
                     tone: nNew > 0 ? .warning : .neutral, symbol: "circle.dashed")
            StatTile(title: "W realizacji", value: Fmt.int(count(.inProgress)), subtitle: partial, tone: .info,
                     symbol: "hammer")
        }
    }

    @ViewBuilder private var emptyState: some View {
        if loading && !loadedOnce {
            HStack {
                Spacer()
                ProgressView("Ładowanie kolejki…")
                Spacer()
            }
            .padding()
        } else if orders.isEmpty && error == nil {
            ContentUnavailableView("Wszystko wysłane", systemImage: "checkmark.circle",
                                   description: Text("Brak opłaconych zamówień czekających na realizację."))
        } else if !orders.isEmpty {
            ContentUnavailableView("Nic w tym filtrze", systemImage: "line.3.horizontal.decrease.circle",
                                   description: Text("Wybierz inny filtr."))
        }
    }

    @ViewBuilder private func contextMenu(_ o: Order) -> some View {
        if o.stage == "unfulfilled" {
            Button("Zacznij realizację", systemImage: "play") {
                Task { await setStatus(o, "in_progress", "w realizacji") }
            }
        }
        if o.shipmentUncertain {
            Text("Nadanie w toku / niepewne — sprawdź w szczegółach")
        } else if o.hasShipment {
            Button("Etykieta PDF", systemImage: "tag") { labelAction(o) }
        } else if o.canShipInPost {
            Button("Nadaj InPost Paczkomat (płatne)", systemImage: "tag") { labelAction(o) }
        } else {
            Text("Kurier / zagranica — nadaj w aplikacji desktop")
        }
        Button("Oznacz jako wysłane", systemImage: "truck.box") { confirmShipped = o }
        Button("Kopiuj numer", systemImage: "doc.on.doc") { UIPasteboard.general.string = o.orderNumber }
    }

    // MARK: - Dane i akcje

    private func reload() async {
        await load(offset: 0)
    }

    private func loadMore() async {
        await load(offset: nextOffset)
    }

    private func load(offset: Int) async {
        guard !loading else { return }
        loading = true
        defer {
            loading = false
            now = Date()
        }
        do {
            let r = try await api.get(
                "/api/admin/orders?view=to_ship&sort=oldest&limit=\(Self.pageSize)&offset=\(offset)",
                as: OrderListResponse.self
            )
            if offset == 0 {
                orders = r.orders
            } else {
                let known = Set(orders.map(\.id))
                orders.append(contentsOf: r.orders.filter { !known.contains($0.id) })
            }
            total = r.counts.toShip
            hasMore = r.hasMore
            nextOffset = max(0, r.nextOffset)
            error = nil
            loadedOnce = true
            // Licznik na ikonie = zamówienia w kolejce (gdy powiadomienia są włączone).
            if push.authorization == .authorized {
                PushManager.setBadge(total ?? orders.count)
            }
        } catch is CancellationError {
        } catch {
            self.error = APIError.describe(error)
        }
    }

    private func setStatus(_ o: Order, _ status: String, _ label: String) async {
        busyId = o.id
        defer { busyId = nil }
        do {
            try await OrderActions.setStatus(api, orderId: o.id, status: status)
            toast = ToastMessage(text: "\(o.orderNumber): \(label)")
            UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        } catch {
            toast = ToastMessage(text: APIError.describe(error), isError: true)
        }
        await reload()
    }

    /// Etykieta: istniejąca przesyłka → pobierz PDF; brak → potwierdź nadanie InPost.
    private func labelAction(_ o: Order) {
        if o.hasShipment {
            Task { await fetchLabel(o) }
        } else if o.canShipInPost {
            confirmShip = o
        } else {
            toast = ToastMessage(text: "To zamówienie nadaj w aplikacji desktop (wybór kuriera).", isError: true)
        }
    }

    private func fetchLabel(_ o: Order) async {
        busyId = o.id
        defer { busyId = nil }
        do {
            labelFile = try await OrderActions.fetchLabel(api, order: o)
        } catch {
            toast = ToastMessage(text: APIError.describe(error), isError: true)
        }
    }

    private func ship(_ o: Order) async {
        busyId = o.id
        defer { busyId = nil }
        do {
            let (file, message) = try await OrderActions.shipInPost(api, order: o)
            toast = ToastMessage(text: message)
            if let file { labelFile = file }
        } catch {
            toast = ToastMessage(text: APIError.describe(error), isError: true)
        }
        await reload()
    }
}

/// Karta zamówienia w kolejce: numer, klient, sztuki, dostawa, kwota, status i czas oczekiwania.
struct QueueCard: View {
    let position: Int
    let order: Order
    let now: Date
    var busy = false

    var body: some View {
        let secs = order.waitingSince.map { Int(now.timeIntervalSince($0)) } ?? 0
        let tone = Fmt.waitTone(seconds: secs)
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .firstTextBaseline) {
                Text("#\(position)").font(.caption.monospacedDigit()).foregroundStyle(.secondary)
                Text(order.orderNumber).font(.body.monospaced().weight(.semibold))
                Spacer()
                if busy {
                    ProgressView()
                } else {
                    Label(Fmt.waitText(seconds: secs), systemImage: "clock")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(tone == .neutral ? Color.secondary : tone.color)
                        .labelStyle(.titleAndIcon)
                }
            }
            Text(order.customerName.isEmpty ? "—" : order.customerName)
                .font(.headline)
                .lineLimit(1)
            HStack(spacing: 6) {
                StatusBadge.fulfillment(order.stage)
                Text(order.quantityText).font(.caption.weight(.semibold))
                if !order.unitNames.isEmpty {
                    Text(order.unitNames.joined(separator: ", "))
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
                Spacer()
                Text(order.amountText).font(.caption.monospacedDigit()).foregroundStyle(.secondary)
            }
            HStack(spacing: 6) {
                Image(systemName: order.pickupPoint.isEmpty ? "truck.box" : "shippingbox.circle")
                    .foregroundStyle(.secondary)
                    .accessibilityHidden(true)
                Text(deliveryText).font(.caption).foregroundStyle(.secondary).lineLimit(1)
            }
            if !order.adminNotes.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                Label(order.adminNotes, systemImage: "note.text")
                    .font(.caption)
                    .foregroundStyle(.orange)
                    .lineLimit(2)
            }
            if order.shipmentUncertain {
                Label("Nadanie w toku / niepewne", systemImage: "exclamationmark.triangle")
                    .font(.caption)
                    .foregroundStyle(.orange)
            }
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(accessibilityText(secs))
    }

    private var deliveryText: String {
        if !order.pickupPoint.isEmpty {
            let a = order.pickupPointAddress.isEmpty ? "Paczkomat" : order.pickupPointAddress
            return "\(order.pickupPoint) · \(a)"
        }
        let a = order.customerAddress.isEmpty ? "—" : order.customerAddress
        return "\(order.country) · Kurier · \(a)"
    }

    private func accessibilityText(_ secs: Int) -> String {
        "Pozycja \(position), zamówienie \(order.orderNumber), \(order.customerName), "
            + "\(FulfillmentStatus.label(order.stage)), \(order.quantityText), czeka \(Fmt.waitText(seconds: secs))"
    }
}
