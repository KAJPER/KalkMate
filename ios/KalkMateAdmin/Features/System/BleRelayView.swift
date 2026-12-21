import SwiftUI

/// „Internet przez telefon” — kalkulatory łączące się z serwerem przez aplikację
/// klienta po Bluetooth (docs/ble-protocol.md 17.1). API: `GET /api/admin/devices/ble-relay`.
struct BleRelayView: View {
    @Environment(APIClient.self) private var api

    @State private var stats: BleRelayStats?
    @State private var error: String?

    var body: some View {
        List {
            if let error {
                Section {
                    ErrorBanner(message: error) { Task { await load() } }
                        .listRowInsets(EdgeInsets())
                        .listRowBackground(Color.clear)
                }
            }
            if let s = stats {
                Section {
                    TileGrid {
                        StatTile(title: "Przez telefon — 24 h", value: Fmt.pct(s.day.pct),
                                 subtitle: "\(Fmt.int(s.day.ble)) z \(Fmt.int(s.day.total)) rozwiązań",
                                 tone: .info, symbol: "iphone.radiowaves.left.and.right")
                        StatTile(title: "Przez telefon — 7 dni", value: Fmt.pct(s.week.pct),
                                 subtitle: "\(Fmt.int(s.week.ble)) z \(Fmt.int(s.week.total)) rozwiązań",
                                 tone: .info, symbol: "calendar")
                        StatTile(title: "Kalkulatory z relay (7 dni)", value: Fmt.int(s.relayDevicesWeek),
                                 symbol: "candybarphone")
                        StatTile(title: "Aplikacje", value: Fmt.int(s.apps.count),
                                 subtitle: "wersje w ostatnim tygodniu", symbol: "apps.iphone")
                    }
                    .listRowInsets(EdgeInsets(top: 4, leading: 0, bottom: 4, trailing: 0))
                    .listRowBackground(Color.clear)
                }
                Section("Rozwiązania przez telefon wg aplikacji (7 dni)") {
                    if s.apps.isEmpty {
                        Text("Brak rozwiązań przez telefon w ostatnim tygodniu.").foregroundStyle(.secondary)
                    }
                    let maxCount = max(1, s.apps.map { $0.count }.max() ?? 1)
                    ForEach(s.apps, id: \.app) { a in
                        VStack(alignment: .leading, spacing: 4) {
                            HStack {
                                Text(BleRelayStats.appLabel(a.app))
                                Spacer()
                                Text(Fmt.int(a.count)).monospacedDigit().foregroundStyle(.secondary)
                            }
                            ProgressView(value: Double(a.count), total: Double(maxCount))
                                .tint(Color.accentColor)
                        }
                        .accessibilityElement(children: .combine)
                    }
                }
                Section("Ostatnio przez telefon") {
                    if s.devices.isEmpty {
                        Text("Żaden kalkulator nie korzystał jeszcze z relay.").foregroundStyle(.secondary)
                    }
                    ForEach(s.devices) { d in
                        NavigationLink(value: SystemRoute.deviceId(d.deviceId)) {
                            VStack(alignment: .leading, spacing: 3) {
                                HStack {
                                    Text(SysFmt.mac(d.deviceId)).font(.subheadline.monospaced().weight(.semibold))
                                    Spacer()
                                    Text(Fmt.relative(d.lastBleRelayAt)).font(.caption).foregroundStyle(.secondary)
                                }
                                HStack(spacing: 6) {
                                    StatusBadge(text: BleRelayStats.appLabel(d.lastRelayApp.isEmpty ? "?" : d.lastRelayApp), tone: .info)
                                    if !d.firmwareVersion.isEmpty {
                                        StatusBadge(text: "FW \(d.firmwareVersion)", tone: .neutral)
                                    }
                                    if d.lastTransport == "wifi" {
                                        StatusBadge(text: "teraz Wi-Fi", tone: .neutral, symbol: "wifi")
                                    }
                                }
                            }
                        }
                    }
                }
            } else if error == nil {
                HStack { Spacer(); ProgressView(); Spacer() }.padding()
            }
        }
        .navigationTitle("Internet przez telefon")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await load() }
        .task { await load() }
    }

    private func load() async {
        do {
            stats = try await api.get("/api/admin/devices/ble-relay", as: BleRelayStats.self)
            error = nil
        } catch is CancellationError {
        } catch {
            self.error = APIError.describe(error)
        }
    }
}
