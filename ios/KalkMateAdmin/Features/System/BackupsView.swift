import SwiftUI

/// Kopie zapasowe bazy: stan (ostatnia kopia, retencja, kopia poza serwerem), lista
/// i „Zrób kopię teraz” (tylko właściciel). API: `GET /api/admin/backups`, `POST /api/admin/backups`.
/// Pobieranie pliku kopii (cała baza klientów) celowo tylko z komputera (panel WWW / desktop).
struct BackupsView: View {
    @Environment(APIClient.self) private var api

    @State private var status: SysBackupStatus?
    @State private var error: String?
    @State private var busy = false
    @State private var toast: ToastMessage?
    @State private var confirmCreate = false
    @State private var identity = AdminIdentityStore.shared

    var body: some View {
        List {
            if let error {
                Section {
                    ErrorBanner(message: error) { Task { await load() } }
                        .listRowInsets(EdgeInsets())
                        .listRowBackground(Color.clear)
                }
            }
            if let s = status {
                let now = Date()
                Section {
                    HStack(spacing: 12) {
                        Image(systemName: s.isStale(now: now) ? "exclamationmark.triangle.fill" : "checkmark.shield.fill")
                            .font(.title2)
                            .foregroundStyle(s.isStale(now: now) ? .orange : .green)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(s.isStale(now: now) ? "Brak świeżej kopii" : "Kopie działają")
                                .font(.headline)
                            Text(s.lastAt.map { "Ostatnia: \(Fmt.dateTime($0)) (\(Fmt.relative($0, now: now)))" } ?? "Nie ma jeszcze żadnej kopii")
                                .font(.caption).foregroundStyle(.secondary)
                        }
                    }
                    .padding(.vertical, 4)
                    InfoRow(label: "Liczba kopii", value: Fmt.int(s.backups.count))
                    InfoRow(label: "Łączny rozmiar", value: SysFmt.bytes(s.backups.reduce(0) { $0 + $1.size }))
                    InfoRow(label: "Przechowywanie", value: Fmt.plural(s.keepDays, "dzień", "dni", "dni"))
                    LabeledContent("Kopia poza serwerem") {
                        if let off = s.offsite {
                            StatusBadge(text: off, tone: .success, symbol: "icloud")
                        } else {
                            StatusBadge(text: "wyłączona", tone: .warning)
                        }
                    }
                    if !s.dir.isEmpty {
                        InfoRow(label: "Katalog", value: s.dir, monospaced: true, copyable: true)
                    }
                } footer: {
                    Text("Serwer robi kopię automatycznie raz na dobę.")
                }
                if identity.isOwner {
                    Section {
                        Button { confirmCreate = true } label: {
                            Label("Zrób kopię teraz", systemImage: "externaldrive.badge.plus")
                        }
                    }
                }
                Section("Kopie") {
                    if s.backups.isEmpty {
                        Text("Brak kopii.").foregroundStyle(.secondary)
                    }
                    ForEach(s.backups) { b in
                        VStack(alignment: .leading, spacing: 3) {
                            HStack {
                                Text(Fmt.dateTime(b.createdAt)).font(.subheadline.weight(.semibold))
                                Spacer()
                                Text(SysFmt.bytes(b.size)).font(.callout.monospacedDigit()).foregroundStyle(.secondary)
                            }
                            Text(b.name).font(.caption.monospaced()).foregroundStyle(.secondary)
                        }
                        .contextMenu {
                            Button("Kopiuj nazwę", systemImage: "doc.on.doc") { UIPasteboard.general.string = b.name }
                        }
                    }
                }
            } else if error == nil {
                HStack { Spacer(); ProgressView(); Spacer() }.padding()
            }
        }
        .navigationTitle("Kopie zapasowe")
        .refreshable { await load() }
        .task { await load() }
        .toast($toast)
        .disabled(busy)
        .overlay {
            if busy {
                ProgressView("Tworzę kopię…")
                    .padding()
                    .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 12))
            }
        }
        .confirmationDialog("Zrobić kopię bazy teraz?", isPresented: $confirmCreate, titleVisibility: .visible) {
            Button("Zrób kopię") { Task { await create() } }
        } message: {
            Text("Może potrwać kilkanaście sekund. Limit: 6 kopii na godzinę.")
        }
    }

    private func load() async {
        do {
            status = try await api.get("/api/admin/backups", as: SysBackupStatus.self)
            error = nil
        } catch is CancellationError {
        } catch {
            self.error = APIError.describe(error)
        }
    }

    private func create() async {
        busy = true
        defer { busy = false }
        do {
            let r = try await api.post("/api/admin/backups")
            let b = SysBackup(json: r["backup"])
            toast = ToastMessage(text: b.name.isEmpty ? "Kopia utworzona" : "Kopia utworzona (\(SysFmt.bytes(b.size)))")
            await load()
        } catch {
            toast = ToastMessage(text: APIError.describe(error), isError: true)
        }
    }
}
