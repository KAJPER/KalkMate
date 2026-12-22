import SwiftUI

/// Urządzenia (kalkulatory zarejestrowane na serwerze) — odpowiednik strony
/// „Urządzenia ESP32” z admina desktop. API: `GET /api/admin/devices?q=&limit=&offset=`.
/// Statystyki zawsze dla całej bazy; lista stronicowana (od ostatnio widzianych).
struct DevicesView: View {
    @Environment(APIClient.self) private var api

    enum Filter: String, CaseIterable, Identifiable {
        case all = "Wszystkie", paired = "Sparowane", free = "Wolne", rental = "Najem", blocked = "Zablokowane"
        var id: String { rawValue }
    }

    private static let pageSize = 100

    @State private var query = ""
    @State private var filter: Filter = .all
    @State private var stats = SysDeviceStats()
    @State private var devices: [SysDevice] = []
    @State private var total = 0
    @State private var hasMore = false
    @State private var loading = false
    @State private var loadedOnce = false
    @State private var error: String?
    @State private var generation = 0
    @State private var demoOpened = false
    @State private var demoDetail = false
    @State private var demoRelay = false

    private var shown: [SysDevice] {
        let now = Date()
        switch filter {
        case .all: return devices
        case .paired: return devices.filter(\.isPaired)
        case .free: return devices.filter { !$0.isPaired }
        case .rental: return devices.filter(\.hasRental)
        case .blocked: return devices.filter { $0.aiBlocked(now: now) || $0.pairLockedUntil != nil }
        }
    }

    var body: some View {
        List {
            Section {
                TileGrid {
                    StatTile(title: "Urządzenia", value: Fmt.int(stats.totalDevices), symbol: "candybarphone")
                    StatTile(title: "Aktywne teraz", value: Fmt.int(stats.activeNow),
                             subtitle: "24 h: \(Fmt.int(stats.active24h))",
                             tone: stats.activeNow > 0 ? .success : .neutral, symbol: "dot.radiowaves.left.and.right")
                    StatTile(title: "Sparowane z kontem", value: Fmt.int(stats.pairedCount),
                             subtitle: "z tokenem: \(Fmt.int(stats.withTokenCount))", symbol: "person.crop.circle.badge.checkmark")
                    StatTile(title: "Zapytania AI", value: Fmt.int(stats.totalRequests),
                             subtitle: "najem: \(Fmt.int(stats.rentalCount))", symbol: "sparkles")
                }
                .listRowInsets(EdgeInsets(top: 4, leading: 0, bottom: 4, trailing: 0))
                .listRowBackground(Color.clear)
            }
            Section {
                NavigationLink(value: SystemRoute.bleRelay) {
                    Label("Internet przez telefon (BLE)", systemImage: "iphone.radiowaves.left.and.right")
                }
            }
            Section {
                Picker("Filtr", selection: $filter) {
                    ForEach(Filter.allCases) { f in Text(f.rawValue).tag(f) }
                }
                .pickerStyle(.menu)
            }
            if let error {
                Section {
                    ErrorBanner(message: error) { Task { await reload() } }
                        .listRowInsets(EdgeInsets())
                        .listRowBackground(Color.clear)
                }
            }
            Section {
                if shown.isEmpty {
                    if loading || !loadedOnce {
                        HStack { Spacer(); ProgressView(); Spacer() }.padding()
                    } else if error == nil {
                        ContentUnavailableView(
                            query.isEmpty ? "Brak urządzeń" : "Nic nie znaleziono",
                            systemImage: query.isEmpty ? "candybarphone" : "magnifyingglass",
                            description: Text(query.isEmpty
                                ? (filter == .all ? "Żadne urządzenie się jeszcze nie kontaktowało." : "Brak urządzeń w tej kategorii.")
                                : "Szukaj po MAC, e-mailu konta, ID konta albo licencji.")
                        )
                    }
                }
                ForEach(shown) { d in
                    NavigationLink(value: SystemRoute.device(d)) {
                        DeviceRow(device: d)
                    }
                    .onAppear {
                        if d.id == devices.last?.id && hasMore && !loading {
                            Task { await load(offset: devices.count) }
                        }
                    }
                }
                if hasMore {
                    HStack {
                        Spacer()
                        if loading { ProgressView() } else {
                            Button("Załaduj więcej") { Task { await load(offset: devices.count) } }
                        }
                        Spacer()
                    }
                }
            } header: {
                if loadedOnce {
                    Text(query.isEmpty ? "Ostatnio widziane" : "Wyniki: \(Fmt.int(total))")
                }
            }
        }
        .navigationTitle("Urządzenia")
        .searchable(text: $query, prompt: "MAC, e-mail, licencja")
        .refreshable { await reload() }
        .task(id: query) {
            if loadedOnce {
                try? await Task.sleep(for: .milliseconds(400))
                if Task.isCancelled { return }
            }
            await reload()
        }
        .systemDestinations()
        .navigationDestination(isPresented: $demoDetail) {
            if let d = devices.first(where: { $0.isPaired }) ?? devices.first {
                DeviceDetailView(deviceId: d.deviceId, initial: d)
            }
        }
        .navigationDestination(isPresented: $demoRelay) { BleRelayView() }
        .onChange(of: loadedOnce) { _, ok in
            // `-demoScreen devices-szczegoly` / `devices-ble`: otwórz podekran.
            guard ok, !demoOpened else { return }
            demoOpened = true
            switch AdminSection.devices.demoSubscreen {
            case "szczegoly": demoDetail = true
            case "ble": demoRelay = true
            default: break
            }
        }
    }

    private func reload() async {
        await load(offset: 0)
    }

    private func load(offset: Int) async {
        generation += 1
        let gen = generation
        loading = true
        defer { if gen == generation { loading = false } }
        var path = "/api/admin/devices?limit=\(Self.pageSize)&offset=\(offset)"
        let q = query.trimmingCharacters(in: .whitespaces)
        if !q.isEmpty { path += "&q=\(enc(q))" }
        do {
            let list: SysDeviceList = try await api.get(path)
            guard gen == generation else { return }
            stats = list.stats
            devices = offset == 0 ? list.devices : devices + list.devices
            total = list.total
            hasMore = list.hasMore
            error = nil
        } catch is CancellationError {
        } catch {
            guard gen == generation else { return }
            self.error = APIError.describe(error)
        }
        loadedOnce = true
    }
}

struct DeviceRow: View {
    let device: SysDevice

    var body: some View {
        let now = Date()
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 6) {
                Circle()
                    .fill(device.isActive(now: now) ? Color.green : Color.secondary.opacity(0.35))
                    .frame(width: 8, height: 8)
                    .accessibilityLabel(device.isActive(now: now) ? "Aktywne" : "Nieaktywne")
                Text(SysFmt.mac(device.deviceId))
                    .font(.subheadline.monospaced().weight(.semibold))
                Spacer()
                Text(Fmt.relative(device.lastSeen, now: now))
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            Text(device.isPaired ? device.accountLabel : "Niesparowane")
                .font(.callout)
                .foregroundStyle(device.isPaired ? .primary : .secondary)
                .lineLimit(1)
            HStack(spacing: 6) {
                StatusBadge(text: device.firmwareVersion.isEmpty ? "FW ?" : "FW \(device.firmwareVersion)", tone: .neutral)
                if device.rentalLocked {
                    StatusBadge(text: "Zablokowane", tone: .danger, symbol: "lock.fill")
                } else if let until = device.rentalUntil {
                    StatusBadge(text: device.rentalExpired(now: now) ? "Najem wygasł" : "Najem do \(Fmt.date(until))",
                                tone: device.rentalExpired(now: now) ? .danger : .info)
                }
                if device.pairLockedUntil != nil {
                    StatusBadge(text: "Blokada parowania", tone: .warning)
                }
                if device.switchLockedUntil != nil {
                    Image(systemName: "arrow.left.arrow.right.circle.fill")
                        .foregroundStyle(.orange)
                        .accessibilityLabel("Zmiana konta zablokowana")
                }
                Spacer()
                Text("\(Fmt.int(device.requestCount)) zap.")
                    .font(.caption.monospacedDigit())
                    .foregroundStyle(.secondary)
            }
        }
        .padding(.vertical, 2)
    }
}

/// Nawigacja wewnątrz sekcji grupy System (w stosie zakładki „Więcej”).
enum SystemRoute: Hashable {
    case device(SysDevice)
    case deviceId(String)
    case bleRelay
}

extension View {
    /// Cele nawigacji grupy System — dołączane raz na ekran główny sekcji.
    func systemDestinations() -> some View {
        navigationDestination(for: SystemRoute.self) { route in
            switch route {
            case .device(let d): DeviceDetailView(deviceId: d.deviceId, initial: d)
            case .deviceId(let id): DeviceDetailView(deviceId: id, initial: nil)
            case .bleRelay: BleRelayView()
            }
        }
    }
}
