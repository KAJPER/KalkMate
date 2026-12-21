import SwiftUI
import UIKit

/// Moderatorzy panelu (tylko właściciel): lista, nowe konto z wybranymi sekcjami,
/// zmiana uprawnień, nowy kod Authenticatora (QR — pokazywany jeden raz), usunięcie.
/// API: `GET/POST /api/admin/moderators`, `PATCH/POST/DELETE /api/admin/moderators/{id}`.
struct ModeratorsView: View {
    @Environment(APIClient.self) private var api

    @State private var moderators: [SysModerator] = []
    @State private var loaded = false
    @State private var error: String?
    @State private var busy = false
    @State private var toast: ToastMessage?
    @State private var addSheet = false
    @State private var editing: SysModerator?
    @State private var totp: SysTotpSetup?
    @State private var confirmReset: SysModerator?
    @State private var confirmDelete: SysModerator?
    @State private var identity = AdminIdentityStore.shared

    var body: some View {
        List {
            if let id = identity.identity, !id.owner {
                ContentUnavailableView("Tylko właściciel", systemImage: "lock",
                                       description: Text("Moderatorami zarządza wyłącznie właściciel panelu."))
            } else {
                if let error {
                    Section {
                        ErrorBanner(message: error) { Task { await load() } }
                            .listRowInsets(EdgeInsets())
                            .listRowBackground(Color.clear)
                    }
                }
                Section {
                    if !loaded {
                        HStack { Spacer(); ProgressView(); Spacer() }.padding()
                    } else if moderators.isEmpty && error == nil {
                        ContentUnavailableView("Brak moderatorów", systemImage: "person.badge.shield.checkmark",
                                               description: Text("Dodaj konto dla osoby, która ma obsługiwać wybrane sekcje panelu (np. czat i pocztę)."))
                    }
                    ForEach(moderators) { m in
                        Button { editing = m } label: { row(m) }
                            .buttonStyle(.plain)
                            .swipeActions(edge: .trailing) {
                                Button(role: .destructive) { confirmDelete = m } label: { Label("Usuń", systemImage: "trash") }
                                Button { confirmReset = m } label: { Label("Nowy kod", systemImage: "qrcode") }
                                    .tint(.orange)
                            }
                            .contextMenu {
                                Button("Uprawnienia", systemImage: "checklist") { editing = m }
                                Button("Nowy kod Authenticatora", systemImage: "qrcode") { confirmReset = m }
                                Button("Usuń", systemImage: "trash", role: .destructive) { confirmDelete = m }
                            }
                    }
                } footer: {
                    if loaded && !moderators.isEmpty {
                        Text("Moderator loguje się w aplikacji przełącznikiem „Loguję się jako moderator” — swoim loginem i kodem z Authenticatora.")
                    }
                }
            }
        }
        .navigationTitle("Moderatorzy")
        .toolbar {
            if identity.isOwner {
                ToolbarItem(placement: .primaryAction) {
                    Button { addSheet = true } label: { Label("Dodaj", systemImage: "plus") }
                }
            }
        }
        .refreshable { await load() }
        .task { await load() }
        .toast($toast)
        .disabled(busy)
        .overlay { if busy { ProgressView().controlSize(.large) } }
        .sheet(isPresented: $addSheet) {
            ModeratorEditor(moderator: nil) { username, perms in
                await create(username: username, permissions: perms)
            }
        }
        .sheet(item: $editing) { m in
            ModeratorEditor(moderator: m) { _, perms in
                await update(m, permissions: perms)
            }
        }
        .sheet(item: $totp) { t in ModeratorTotpSheet(setup: t) }
        .confirmationDialog("Nowy kod Authenticatora?", isPresented: Binding(get: { confirmReset != nil }, set: { if !$0 { confirmReset = nil } }),
                            titleVisibility: .visible, presenting: confirmReset) { m in
            Button("Wygeneruj nowy kod", role: .destructive) { Task { await reset(m) } }
            Button("Anuluj", role: .cancel) {}
        } message: { m in
            Text("Stary kod przestanie działać, a „\(m.username)” zostanie wylogowany ze wszystkich urządzeń.")
        }
        .confirmationDialog("Usunąć moderatora?", isPresented: Binding(get: { confirmDelete != nil }, set: { if !$0 { confirmDelete = nil } }),
                            titleVisibility: .visible, presenting: confirmDelete) { m in
            Button("Usuń „\(m.username)”", role: .destructive) { Task { await delete(m) } }
            Button("Anuluj", role: .cancel) {}
        } message: { _ in
            Text("Konto zostanie usunięte, a otwarte sesje wylogowane.")
        }
    }

    private func row(_ m: SysModerator) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Image(systemName: "person.crop.circle").foregroundStyle(.secondary)
                Text(m.username).font(.headline)
                Spacer()
                Text(m.lastLoginAt.map { "logowanie \(Fmt.relative($0))" } ?? "nigdy się nie logował")
                    .font(.caption).foregroundStyle(.secondary)
            }
            Text(m.permissions.map(ModeratorPermission.label).joined(separator: " · "))
                .font(.caption)
                .foregroundStyle(.secondary)
                .lineLimit(3)
        }
        .contentShape(Rectangle())
        .padding(.vertical, 2)
    }

    // MARK: - API

    private func load() async {
        if let id = identity.identity, !id.owner { loaded = true; return }
        do {
            moderators = SysModerator.list(try await api.get("/api/admin/moderators"))
            error = nil
        } catch is CancellationError {
        } catch {
            self.error = APIError.describe(error)
        }
        loaded = true
    }

    private func create(username: String, permissions: [String]) async {
        busy = true
        defer { busy = false }
        do {
            let r = try await api.post("/api/admin/moderators",
                                       ["username": .string(username), "permissions": .array(permissions.map { .string($0) })])
            await load()
            totp = SysTotpSetup(json: r, username: username)
            toast = ToastMessage(text: "Dodano moderatora \(username)")
        } catch {
            toast = ToastMessage(text: APIError.describe(error), isError: true)
        }
    }

    private func update(_ m: SysModerator, permissions: [String]) async {
        busy = true
        defer { busy = false }
        do {
            _ = try await api.patch("/api/admin/moderators/\(enc(m.id))",
                                    ["permissions": .array(permissions.map { .string($0) })])
            await load()
            toast = ToastMessage(text: "Zapisano uprawnienia")
        } catch {
            toast = ToastMessage(text: APIError.describe(error), isError: true)
        }
    }

    private func reset(_ m: SysModerator) async {
        busy = true
        defer { busy = false }
        do {
            let r = try await api.post("/api/admin/moderators/\(enc(m.id))", ["action": "reset2fa"])
            totp = SysTotpSetup(json: r, username: m.username)
        } catch {
            toast = ToastMessage(text: APIError.describe(error), isError: true)
        }
    }

    private func delete(_ m: SysModerator) async {
        busy = true
        defer { busy = false }
        do {
            _ = try await api.delete("/api/admin/moderators/\(enc(m.id))")
            moderators.removeAll { $0.id == m.id }
            toast = ToastMessage(text: "Usunięto \(m.username)")
        } catch {
            toast = ToastMessage(text: APIError.describe(error), isError: true)
        }
    }
}

/// Nowy moderator (login + sekcje) albo zmiana sekcji istniejącego.
private struct ModeratorEditor: View {
    let moderator: SysModerator?
    let save: (String, [String]) async -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var username = ""
    @State private var selected: Set<String>
    @State private var saving = false

    init(moderator: SysModerator?, save: @escaping (String, [String]) async -> Void) {
        self.moderator = moderator
        self.save = save
        _username = State(initialValue: moderator?.username ?? "")
        _selected = State(initialValue: Set(moderator?.permissions ?? []))
    }

    private var normalized: String? { ModeratorPermission.normalizeUsername(username) }

    var body: some View {
        NavigationStack {
            Form {
                if moderator == nil {
                    Section {
                        TextField("login", text: $username)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .font(.body.monospaced())
                    } header: {
                        Text("Login")
                    } footer: {
                        Text("3–32 znaki: małe litery, cyfry, kropka, myślnik, podkreślnik.")
                            .foregroundStyle(username.isEmpty || normalized != nil ? Color.secondary : Color.red)
                    }
                }
                Section {
                    ForEach(ModeratorPermission.all, id: \.key) { p in
                        Toggle(p.label, isOn: Binding(
                            get: { selected.contains(p.key) },
                            set: { on in if on { selected.insert(p.key) } else { selected.remove(p.key) } }
                        ))
                    }
                } header: {
                    HStack {
                        Text("Sekcje (\(selected.count))")
                        Spacer()
                        Button(selected.count == ModeratorPermission.all.count ? "Odznacz" : "Wszystkie") {
                            if selected.count == ModeratorPermission.all.count { selected = [] }
                            else { selected = Set(ModeratorPermission.all.map(\.key)) }
                        }
                        .font(.caption)
                        .textCase(nil)
                    }
                } footer: {
                    Text("Zmiana działa od razu, także w otwartych sesjach. Moderatorzy, sklep, blog i mailing są zawsze tylko dla właściciela.")
                }
            }
            .navigationTitle(moderator == nil ? "Nowy moderator" : moderator!.username)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Anuluj") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button(moderator == nil ? "Dodaj" : "Zapisz") {
                        saving = true
                        let perms = ModeratorPermission.all.map(\.key).filter { selected.contains($0) }
                        let user = normalized ?? username
                        Task {
                            await save(user, perms)
                            saving = false
                            dismiss()
                        }
                    }
                    .disabled(saving || selected.isEmpty || (moderator == nil && normalized == nil))
                }
            }
        }
    }
}

/// Kod do Authenticatora — pokazywany jeden raz (po dodaniu / resecie).
private struct ModeratorTotpSheet: View {
    let setup: SysTotpSetup
    @Environment(\.dismiss) private var dismiss
    @State private var copied = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 16) {
                    Text("Zeskanuj kod w Google Authenticator na telefonie moderatora „\(setup.username)”.")
                        .multilineTextAlignment(.center)
                    if let png = setup.qrPNG, let img = UIImage(data: png) {
                        Image(uiImage: img)
                            .interpolation(.none)
                            .resizable()
                            .scaledToFit()
                            .frame(maxWidth: 240)
                            .padding(12)
                            .background(Color.white, in: RoundedRectangle(cornerRadius: 12))
                            .accessibilityLabel("Kod QR do Authenticatora")
                    }
                    VStack(spacing: 6) {
                        Text("Albo wpisz klucz ręcznie:").font(.caption).foregroundStyle(.secondary)
                        Text(setup.secret)
                            .font(.body.monospaced())
                            .textSelection(.enabled)
                            .multilineTextAlignment(.center)
                        Button(copied ? "Skopiowano" : "Kopiuj klucz", systemImage: copied ? "checkmark" : "doc.on.doc") {
                            UIPasteboard.general.string = setup.secret
                            copied = true
                        }
                        .buttonStyle(.bordered)
                    }
                    if let url = URL(string: setup.otpauth), !setup.otpauth.isEmpty {
                        ShareLink(item: url) { Label("Wyślij link otpauth", systemImage: "square.and.arrow.up") }
                    }
                    Label("Ten kod nie zostanie pokazany ponownie.", systemImage: "exclamationmark.triangle.fill")
                        .font(.callout)
                        .foregroundStyle(.orange)
                }
                .padding()
            }
            .navigationTitle("Kod Authenticatora")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Gotowe") { dismiss() } }
            }
        }
        .interactiveDismissDisabled()
    }
}
