import KMProto
import SwiftUI

struct RelayView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        List {
            Section {
                CalculatorRender(kind: .internet)
                    .frame(maxWidth: 300)
                    .frame(maxWidth: .infinity)
                    .padding(16)
                    .background(HeroBackground(glow: 0.12))
                    .listRowInsets(EdgeInsets())
            }
            .listRowBackground(Color.clear)

            if model.aiConsent != true {
                Section {
                    Text("Internet przez telefon jest wyłączony, bo nie ma zgody na wysyłanie zadań do AI.")
                    Button("Pokaż szczegóły i włącz") { model.askAIConsent() }
                }
                .kmRow()
            }

            Section {
                InfoRow(label: L("Internet w telefonie"), value: netLabel, tone: model.net.online ? .ok : .warn)
                InfoRow(label: L("Otwarte połączenia"), value: "\(model.tunnelActivity.open)")
                InfoRow(label: L("Przesłano przez telefon"),
                        value: ByteCountFormatter.string(fromByteCount: Int64(model.tunnelActivity.totalUp + model.tunnelActivity.totalDown),
                                                         countStyle: .binary))
            } header: { KMHeader {
                Text("Stan")
            }} footer: { KMFooter {
                Text("Telefon przekazuje wyłącznie zaszyfrowane dane między kalkulatorem a serwerem KalkMate (api.kalkmate.pl). Nie widzi treści zadań ani rozwiązań i niczego nie zapisuje. Rozwiązanie przygotowuje zewnętrzny model AI, domyślnie Google (Gemini) przez OpenRouter.")
            }}
            .kmRow()

            Section {
                if model.solves.isEmpty {
                    Text("Brak — zadania wysłane przez Wi-Fi kalkulatora nie pojawiają się tutaj.")
                        .foregroundStyle(Color.kmMuted)
                }
                ForEach(model.solves) { s in
                    HStack {
                        Image(systemName: icon(s.phase))
                            .foregroundStyle(s.phase == "done" ? Color.kmOk : s.phase == "error" || s.phase == "queued" ? Color.kmWarn : Color.kmLime)
                            .accessibilityHidden(true)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(solvePhaseLabel(s.phase))
                            Text(s.date, style: .time).font(.caption).foregroundStyle(Color.kmMuted)
                        }
                        Spacer()
                        if let b = s.bytes {
                            Text(ByteCountFormatter.string(fromByteCount: Int64(b), countStyle: .binary))
                                .font(.caption.monospacedDigit()).foregroundStyle(Color.kmMuted)
                        }
                    }
                    .accessibilityElement(children: .combine)
                }
            } header: { KMHeader { Text("Ostatnie zadania") } }
            .kmRow()

            Section {
                NavigationLink(value: Route.bluetooth) {
                    Label("Wysyłka zadań i Bluetooth", systemImage: "slider.horizontal.3")
                }
            }
            .kmRow()

            Section {
                Group {
                Label("Działa przy otwartej aplikacji i gdy jest w tle — iPhone budzi ją, gdy kalkulator poprosi o połączenie.", systemImage: "checkmark.circle")
                Label("Działa przy zablokowanym ekranie, jeśli aplikacja nie została zamknięta.", systemImage: "checkmark.circle")
                Label {
                    Text("Nie działa po ręcznym zamknięciu aplikacji (przesunięciu w górę w przełączniku). Kalkulator poczeka 20 s i odłoży zadanie do kolejki — otwórz wtedy aplikację.")
                } icon: {
                    Image(systemName: "xmark.circle").foregroundStyle(Color.kmWarn)
                }
                Label {
                    Text("Tryb niskiego zużycia energii i brak zasięgu mogą wydłużyć wysyłkę.")
                } icon: {
                    Image(systemName: "info.circle").foregroundStyle(Color.kmMuted)
                }
                }
                .font(.callout)
            } header: { KMHeader {
                Text("Praca w tle")
            }}
            .kmRow()

            if model.demo {
                Section {
                    Button("Symuluj wysyłkę zadania") { model.demoRelaySolve() }
                } footer: { KMFooter {
                    Text("Tryb demo: emulowany kalkulator wysyła przykładowe zadanie przez „telefon”.")
                }}
                .kmRow()
            }
        }
        .kmList()
        .navigationTitle("Internet przez telefon")
        .navigationBarTitleDisplayMode(.inline)
    }

    private var netLabel: String {
        guard model.net.online else { return L("brak") }
        switch model.net.kind {
        case "wifi": return L("Wi-Fi")
        case "cell": return L("komórkowy")
        default: return L("dostępny")
        }
    }

    private func icon(_ p: String) -> String {
        switch p {
        case "done": return "checkmark.circle.fill"
        case "queued": return "tray.and.arrow.down"
        case "error": return "exclamationmark.triangle"
        default: return "arrow.up.circle"
        }
    }
}
