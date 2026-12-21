import SwiftUI

/// Zamówienia: widoki (Do wysłania / Nieopłacone / Pakujemy / W drodze / Wszystkie),
/// wyszukiwarka i paginacja. API: `GET /api/admin/orders?view=&q=&limit=&offset=`.
struct OrdersView: View {
    @Environment(APIClient.self) private var api

    private static let pageSize = 50

    @State private var view: OrderView = .all
    @State private var query = ""
    @State private var orders: [Order] = []
    @State private var counts: OrderCounts?
    @State private var hasMore = false
    @State private var nextOffset = 0
    @State private var loading = false
    @State private var loadedOnce = false
    @State private var error: String?
    /// Numer żądania — odpowiedź starszego (po zmianie filtra) jest ignorowana.
    @State private var generation = 0

    var body: some View {
        NavigationStack {
            List {
                Section {
                    viewChips
                        .listRowInsets(EdgeInsets())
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
                    if orders.isEmpty {
                        if loading || !loadedOnce {
                            HStack { Spacer(); ProgressView(); Spacer() }.padding()
                        } else if error == nil {
                            ContentUnavailableView(
                                query.isEmpty ? "Brak zamówień" : "Nic nie znaleziono",
                                systemImage: query.isEmpty ? "tray" : "magnifyingglass",
                                description: Text(query.isEmpty ? "W tym widoku nie ma zamówień." : "Spróbuj innego numeru, e-maila lub nazwiska.")
                            )
                        }
                    }
                    ForEach(orders) { order in
                        NavigationLink(value: OrderRef(id: order.id)) {
                            OrderRow(order: order)
                        }
                        .onAppear {
                            if order.id == orders.last?.id && hasMore && !loading {
                                Task { await load(offset: nextOffset) }
                            }
                        }
                    }
                    if hasMore {
                        HStack {
                            Spacer()
                            if loading { ProgressView() } else {
                                Button("Załaduj więcej") { Task { await load(offset: nextOffset) } }
                            }
                            Spacer()
                        }
                    }
                }
            }
            .navigationTitle("Zamówienia")
            .navigationDestination(for: OrderRef.self) { ref in
                OrderDetailView(orderId: ref.id)
            }
            .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always),
                        prompt: "Numer, e-mail, nazwisko")
            .refreshable { await reload() }
            .task(id: "\(view.rawValue)|\(query)") {
                // Opóźnienie przy pisaniu w wyszukiwarce (debounce).
                if loadedOnce && !query.isEmpty {
                    try? await Task.sleep(for: .milliseconds(400))
                    if Task.isCancelled { return }
                }
                await reload()
            }
        }
    }

    private var viewChips: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(OrderView.allCases) { v in
                    let selected = v == view
                    Button {
                        view = v
                    } label: {
                        HStack(spacing: 4) {
                            Text(v.label)
                            if let n = counts?.count(for: v) {
                                Text(Fmt.int(n)).foregroundStyle(selected ? Color.primary.opacity(0.7) : Color.secondary)
                            }
                        }
                        .font(.subheadline.weight(selected ? .semibold : .regular))
                        .padding(.horizontal, 12)
                        .padding(.vertical, 7)
                        .background(selected ? Color.accentColor.opacity(0.22) : Color(.secondarySystemGroupedBackground),
                                    in: Capsule())
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(selected ? .isSelected : [])
                }
            }
            .padding(.vertical, 6)
        }
    }

    private func reload() async {
        await load(offset: 0)
    }

    private func load(offset: Int) async {
        if offset > 0 && loading { return }
        generation += 1
        let gen = generation
        loading = true
        defer { if gen == generation { loading = false } }
        var path = "/api/admin/orders?view=\(view.rawValue)&limit=\(Self.pageSize)&offset=\(offset)"
        let q = query.trimmingCharacters(in: .whitespaces)
        if !q.isEmpty { path += "&q=\(enc(q))" }
        do {
            let r = try await api.get(path, as: OrderListResponse.self)
            guard gen == generation else { return }
            if offset == 0 {
                orders = r.orders
            } else {
                let known = Set(orders.map(\.id))
                orders.append(contentsOf: r.orders.filter { !known.contains($0.id) })
            }
            counts = r.counts
            hasMore = r.hasMore
            nextOffset = max(0, r.nextOffset)
            error = nil
            loadedOnce = true
        } catch is CancellationError {
        } catch {
            guard gen == generation else { return }
            self.error = APIError.describe(error)
            loadedOnce = true
        }
    }
}

/// Wiersz listy zamówień.
struct OrderRow: View {
    let order: Order

    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            HStack(alignment: .firstTextBaseline) {
                Text(order.orderNumber).font(.body.monospaced().weight(.semibold))
                Spacer()
                Text(order.amountText).font(.subheadline.monospacedDigit())
            }
            HStack {
                Text(order.customerName.isEmpty ? order.customerEmail : order.customerName)
                    .font(.subheadline)
                    .lineLimit(1)
                Spacer()
                Text(Fmt.relative(order.created)).font(.caption).foregroundStyle(.secondary)
            }
            HStack(spacing: 6) {
                StatusBadge.payment(order.status)
                if order.isPaid { StatusBadge.fulfillment(order.stage) }
                if order.country != "PL" {
                    Text(order.country).font(.caption2.weight(.semibold)).foregroundStyle(.secondary)
                }
                if order.quantity > 1 {
                    Text(order.quantityText).font(.caption2).foregroundStyle(.secondary)
                }
            }
        }
        .padding(.vertical, 2)
        .accessibilityElement(children: .combine)
    }
}
