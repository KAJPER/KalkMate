import SwiftUI

/// Szczegóły konta: dane (edycja imienia i e-maila), tokeny AI (saldo i korekta), sparowane
/// kalkulatory (odpięcie, blokada), historia zakupów, usunięcie konta.
/// API: `PATCH /api/admin/users/{id}` (`updateUser`, `addTokens`), `DELETE /api/admin/users/{id}`,
/// `GET /api/admin/users/{id}/purchases`, `GET /api/admin/devices?q={id}`,
/// `PATCH /api/admin/devices?deviceId=&action=unpair|rental`.
struct UserDetailView: View {
    @Environment(APIClient.self) private var api
    @Environment(\.dismiss) private var dismiss

    @State var user: AdminUser
    var onUpdated: (AdminUser) -> Void = { _ in }
    var onDeleted: (String) -> Void = { _ in }

    @State private var purchases: UserPurchases?
    @State private var purchasesError: String?
    @State private var devices: [UserDevice] = []
    @State private var devicesError: String?
    @State private var loading = false

    @State private var editing = false
    @State private var tokenSheet = false
    @State private var confirmDelete = false
    @State private var deviceToUnpair: UserDevice?
    @State private var deviceToToggle: UserDevice?
    @State private var deviceToUnlockSwitch: UserDevice?
    @State private var toast: ToastMessage?

    var body: some View {
        List {
            accountSection
            tokensSection
            devicesSection
            ordersSection
            tokenPurchasesSection
            licensesSection
            Section {
                Button("Usuń konto", systemImage: "trash", role: .destructive) { confirmDelete = true }
            } footer: {
                Text("Usuwa konto klienta, tokeny i historię z kalkulatora. Opłacone zamówienia zostają (dane księgowe).")
            }
        }
        .navigationTitle(user.displayName)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button("Edytuj") { editing = true }
            }
        }
        .refreshable { await loadAll() }
        .task { await loadAll() }
        .sheet(isPresented: $editing) {
            UserEditSheet(user: user) { updated in
                user = updated
                onUpdated(updated)
                toast = ToastMessage(text: "Zapisano zmiany")
            }
        }
        .sheet(isPresented: $tokenSheet) {
            TokenAdjustSheet(user: user) { balance in
                user.tokenBalance = balance
                onUpdated(user)
                toast = ToastMessage(text: "Nowe saldo: \(Fmt.int(balance)) tokenów")
            }
        }
        .confirmationDialog("Usunąć użytkownika?", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("Usuń konto", role: .destructive) { Task { await deleteUser() } }
            Button("Anuluj", role: .cancel) {}
        } message: {
            Text("Konto \(user.email) zostanie trwale usunięte razem z powiązanymi danymi. Tej operacji nie można cofnąć.")
        }
        .modifier(UnlockSwitchDialog(device: $deviceToUnlockSwitch) { d in Task { await unlockSwitch(d) } })
        .confirmationDialog("Odpiąć kalkulator?", isPresented: Binding(get: { deviceToUnpair != nil }, set: { if !$0 { deviceToUnpair = nil } }),
                            titleVisibility: .visible, presenting: deviceToUnpair) { d in
            Button("Odepnij", role: .destructive) { Task { await unpair(d) } }
            Button("Anuluj", role: .cancel) {}
        } message: { d in
            Text("Kalkulator \(d.deviceId) zostanie odłączony od konta \(user.email) i będzie można go sparować ponownie.")
        }
        .confirmationDialog(deviceToToggle?.rentalLocked == true ? "Odblokować kalkulator?" : "Zablokować kalkulator?",
                            isPresented: Binding(get: { deviceToToggle != nil }, set: { if !$0 { deviceToToggle = nil } }),
                            titleVisibility: .visible, presenting: deviceToToggle) { d in
            Button(d.rentalLocked ? "Odblokuj" : "Zablokuj", role: d.rentalLocked ? nil : .destructive) {
                Task { await toggleLock(d) }
            }
            Button("Anuluj", role: .cancel) {}
        } message: { d in
            Text(d.rentalLocked
                 ? "Kalkulator \(d.deviceId) znowu będzie mógł korzystać z AI."
                 : "Kalkulator \(d.deviceId) przestanie odpowiadać na zadania (blokada najmu) do odblokowania.")
        }
        .toast($toast)
    }

    // MARK: - Sekcje

    private var accountSection: some View {
        Section("Konto") {
            InfoRow(label: "Imię", value: user.name)
            InfoRow(label: "E-mail", value: user.email, copyable: true)
            InfoRow(label: "Dołączył", value: Fmt.dateTime(user.createdAt))
            InfoRow(label: "ID konta", value: user.id, monospaced: true, copyable: true)
            if let sub = user.subscriptionLabel {
                LabeledContent("Subskrypcja (wycofana)") { StatusBadge(text: sub.0, tone: sub.1) }
            }
        }
    }

    private var tokensSection: some View {
        Section {
            LabeledContent("Saldo") {
                Text("\(Fmt.int(user.tokenBalance))")
                    .font(.body.monospacedDigit().weight(.semibold))
                    .foregroundStyle(user.tokenBalance > 0 ? Color.green : Color.secondary)
            }
            LabeledContent("Kupione łącznie") {
                Text(user.tokenPurchaseCount > 0
                     ? "\(TokenFmt.short(user.tokensPurchased)) (\(user.tokenPurchaseCount)×)"
                     : "—")
                    .monospacedDigit()
            }
            Button("Korekta salda", systemImage: "plusminus.circle") { tokenSheet = true }
        } header: {
            Text("Tokeny AI")
        } footer: {
            Text("Ręczne doładowanie lub odjęcie tokenów (reklamacja, niedoliczona płatność).")
        }
    }

    private var devicesSection: some View {
        Section("Kalkulatory") {
            if let devicesError {
                Text(devicesError).font(.callout).foregroundStyle(.orange)
            } else if devices.isEmpty {
                Text(loading ? "Ładowanie…" : "Brak sparowanych kalkulatorów").foregroundStyle(.secondary)
            }
            ForEach(devices) { d in
                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        Text(d.deviceId).font(.body.monospaced().weight(.semibold))
                        Spacer()
                        if !d.firmwareVersion.isEmpty {
                            Text("fw \(d.firmwareVersion)").font(.caption).foregroundStyle(.secondary)
                        }
                    }
                    HStack(spacing: 6) {
                        Text("Ostatnio: \(Fmt.relative(d.lastSeen))").font(.caption).foregroundStyle(.secondary)
                        Text("· \(Fmt.int(d.requestCount)) zadań").font(.caption).foregroundStyle(.secondary)
                        Spacer()
                        if d.rentalLocked { StatusBadge(text: "Zablokowany", tone: .danger, symbol: "lock.fill") }
                        if let until = d.pairLockedUntil, until > Date() {
                            StatusBadge(text: "Blokada parowania", tone: .warning, symbol: "hand.raised")
                        }
                    }
                    if let until = d.rentalUntil {
                        Text("Najem do \(Fmt.date(until))").font(.caption).foregroundStyle(.secondary)
                    }
                    if let until = d.switchLockedUntil, until > Date() {
                        Text("Na inne konto od \(Fmt.dateTime(until))").font(.caption).foregroundStyle(.secondary)
                    }
                }
                .contextMenu {
                    Button("Kopiuj ID", systemImage: "doc.on.doc") { UIPasteboard.general.string = d.deviceId }
                }
                .swipeActions(edge: .leading, allowsFullSwipe: false) {
                    if d.switchLockedUntil != nil {
                        Button("Zmiana konta", systemImage: "arrow.left.arrow.right") { deviceToUnlockSwitch = d }.tint(.blue)
                    }
                }
                .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                    Button("Odepnij", systemImage: "xmark.circle", role: .destructive) { deviceToUnpair = d }
                    Button(d.rentalLocked ? "Odblokuj" : "Zablokuj", systemImage: d.rentalLocked ? "lock.open" : "lock") {
                        deviceToToggle = d
                    }
                    .tint(d.rentalLocked ? .green : .orange)
                }
            }
        }
    }

    private var ordersSection: some View {
        Section("Zamówienia kalkulatora (\(purchases?.orders.count ?? user.ordersCount))") {
            if let purchasesError {
                ErrorBanner(message: purchasesError) { Task { await loadPurchases() } }
                    .listRowInsets(EdgeInsets())
                    .listRowBackground(Color.clear)
            } else if let p = purchases {
                if p.orders.isEmpty {
                    Text("Brak zamówień").foregroundStyle(.secondary)
                }
                ForEach(p.orders) { o in
                    NavigationLink {
                        OrderDetailView(orderId: o.id)
                    } label: {
                        VStack(alignment: .leading, spacing: 4) {
                            HStack {
                                Text(o.orderNumber.isEmpty ? o.id : o.orderNumber).font(.body.monospaced().weight(.semibold))
                                Spacer()
                                Text(Fmt.money(o.amount, o.currency)).font(.subheadline.monospacedDigit())
                            }
                            HStack(spacing: 6) {
                                StatusBadge(text: o.statusLabel.0, tone: o.statusLabel.1)
                                if !o.paymentProvider.isEmpty {
                                    Text(o.paymentProvider).font(.caption).foregroundStyle(.secondary)
                                }
                                Spacer()
                                Text(Fmt.date(o.createdAt)).font(.caption).foregroundStyle(.secondary)
                            }
                        }
                    }
                    .disabled(o.id.isEmpty)
                }
            } else {
                HStack { Spacer(); ProgressView(); Spacer() }
            }
        }
    }

    @ViewBuilder
    private var tokenPurchasesSection: some View {
        if let p = purchases {
            Section("Doładowania tokenów (\(p.tokenPurchases.count))") {
                if p.tokenPurchases.isEmpty {
                    Text("Brak doładowań").foregroundStyle(.secondary)
                }
                ForEach(p.tokenPurchases) { t in
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("+\(TokenFmt.short(t.tokens))").font(.body.monospacedDigit().weight(.semibold)).foregroundStyle(.green)
                            Text([Fmt.date(t.paidAt), t.provider].filter { !$0.isEmpty }.joined(separator: " · "))
                                .font(.caption).foregroundStyle(.secondary)
                        }
                        Spacer()
                        Text(Fmt.money(t.amount, t.currency)).font(.subheadline.monospacedDigit())
                    }
                }
            }
        }
    }

    @ViewBuilder
    private var licensesSection: some View {
        if let p = purchases, !p.licenses.isEmpty {
            Section("Licencje AI wykorzystane (\(p.licenses.count))") {
                ForEach(p.licenses) { l in
                    VStack(alignment: .leading, spacing: 2) {
                        Text(l.code).font(.body.monospaced())
                        Text([l.description, "użyto \(Fmt.date(l.usedAt))"].filter { !$0.isEmpty }.joined(separator: " · "))
                            .font(.caption).foregroundStyle(.secondary)
                    }
                }
            }
        }
    }

    // MARK: - Akcje

    private func loadAll() async {
        loading = true
        defer { loading = false }
        await loadPurchases()
        await loadDevices()
    }

    private func loadPurchases() async {
        do {
            purchases = try await api.get("/api/admin/users/\(enc(user.id))/purchases", as: UserPurchases.self)
            purchasesError = nil
        } catch is CancellationError {
        } catch {
            purchasesError = APIError.describe(error)
        }
    }

    private func loadDevices() async {
        do {
            let r = try await api.get("/api/admin/devices?q=\(enc(user.id))&limit=50")
            devices = UserDevice.list(r).filter { $0.userId == user.id }
            devicesError = nil
        } catch is CancellationError {
        } catch {
            devicesError = APIError.describe(error)
        }
    }

    private func unpair(_ d: UserDevice) async {
        do {
            _ = try checkOK(try await api.patch("/api/admin/devices?deviceId=\(enc(d.deviceId))&action=unpair", .object([:])))
            devices.removeAll { $0.id == d.id }
            toast = ToastMessage(text: "Odpięto \(d.deviceId)")
        } catch {
            toast = ToastMessage(text: APIError.describe(error), isError: true)
        }
    }

    private func unlockSwitch(_ d: UserDevice) async {
        do {
            _ = try checkOK(try await api.patch("/api/admin/devices?deviceId=\(enc(d.deviceId))&action=unlock_switch", .object([:])))
            if let i = devices.firstIndex(where: { $0.id == d.id }) { devices[i].switchLockedUntil = nil }
            toast = ToastMessage(text: "Zdjęto blokadę zmiany konta")
        } catch {
            toast = ToastMessage(text: APIError.describe(error), isError: true)
        }
    }

    private func toggleLock(_ d: UserDevice) async {
        let lock = !d.rentalLocked
        do {
            _ = try checkOK(try await api.patch("/api/admin/devices?deviceId=\(enc(d.deviceId))&action=rental",
                                                ["rentalLocked": .bool(lock)]))
            if let i = devices.firstIndex(where: { $0.id == d.id }) { devices[i].rentalLocked = lock }
            toast = ToastMessage(text: lock ? "Zablokowano \(d.deviceId)" : "Odblokowano \(d.deviceId)")
        } catch {
            toast = ToastMessage(text: APIError.describe(error), isError: true)
        }
    }

    private func deleteUser() async {
        do {
            _ = try await api.delete("/api/admin/users/\(enc(user.id))")
            onDeleted(user.id)
            dismiss()
        } catch {
            toast = ToastMessage(text: "Nie udało się usunąć: \(APIError.describe(error))", isError: true)
        }
    }
}

/// Potwierdzenie zdjęcia blokady zmiany konta kalkulatora.
private struct UnlockSwitchDialog: ViewModifier {
    @Binding var device: UserDevice?
    var onConfirm: (UserDevice) -> Void

    func body(content: Content) -> some View {
        content.confirmationDialog(
            "Zdjąć blokadę zmiany konta?",
            isPresented: Binding(get: { device != nil }, set: { if !$0 { device = nil } }),
            titleVisibility: .visible,
            presenting: device
        ) { d in
            Button("Zdejmij blokadę") { onConfirm(d) }
            Button("Anuluj", role: .cancel) {}
        } message: { _ in
            Text("Kalkulator będzie można od razu przypisać do innego konta. Kolejna zmiana — znów po 30 dniach.")
        }
    }
}

// MARK: - Edycja konta

struct UserEditSheet: View {
    @Environment(APIClient.self) private var api
    @Environment(\.dismiss) private var dismiss

    let user: AdminUser
    var onSaved: (AdminUser) -> Void

    @State private var name = ""
    @State private var email = ""
    @State private var saving = false
    @State private var error: String?

    private var emailValid: Bool {
        let e = email.trimmingCharacters(in: .whitespaces)
        return e.contains("@") && e.contains(".") && !e.contains(" ")
    }

    private var emailChanged: Bool {
        email.trimmingCharacters(in: .whitespaces).lowercased() != user.email.lowercased()
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("Dane") {
                    TextField("Imię", text: $name).textContentType(.name)
                    TextField("E-mail", text: $email)
                        .keyboardType(.emailAddress)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                }
                if emailChanged {
                    Section {
                        Label("Zmiana e-maila wyloguje klienta ze wszystkich urządzeń. Może ją zrobić tylko właściciel panelu.",
                              systemImage: "exclamationmark.triangle")
                            .font(.callout)
                            .foregroundStyle(.orange)
                    }
                }
                if let error {
                    Section { Text(error).foregroundStyle(.red) }
                }
            }
            .navigationTitle("Edytuj użytkownika")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Anuluj") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    if saving { ProgressView() } else {
                        Button("Zapisz") { Task { await save() } }.disabled(!emailValid)
                    }
                }
            }
            .onAppear {
                name = user.name
                email = user.email
            }
        }
        .presentationDetents([.medium, .large])
    }

    private func save() async {
        saving = true
        defer { saving = false }
        let mail = email.trimmingCharacters(in: .whitespaces).lowercased()
        do {
            let r = try await api.patch("/api/admin/users/\(enc(user.id))", [
                "action": "updateUser",
                "data": ["name": .string(name), "email": .string(mail)],
            ])
            var updated = user
            updated.name = r["user"]["name"].string ?? name
            updated.email = r["user"]["email"].string ?? mail
            onSaved(updated)
            dismiss()
        } catch {
            self.error = APIError.describe(error)
        }
    }
}

// MARK: - Korekta tokenów

struct TokenAdjustSheet: View {
    @Environment(APIClient.self) private var api
    @Environment(\.dismiss) private var dismiss

    static let maxPerOperation = 1_000_000_000
    static let presets = [100_000, 500_000, 1_000_000, 2_000_000, 5_000_000]

    let user: AdminUser
    var onDone: (Int) -> Void

    @State private var subtract = false
    @State private var amountText = "1000000"
    @State private var confirm = false
    @State private var saving = false
    @State private var error: String?

    private var amount: Int? {
        let digits = amountText.filter(\.isNumber)
        guard let n = Int(digits), n > 0, n <= Self.maxPerOperation else { return nil }
        return n
    }

    private var delta: Int { (amount ?? 0) * (subtract ? -1 : 1) }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    LabeledContent("Obecne saldo", value: Fmt.int(user.tokenBalance))
                    Picker("Operacja", selection: $subtract) {
                        Text("Dodaj").tag(false)
                        Text("Odejmij").tag(true)
                    }
                    .pickerStyle(.segmented)
                    TextField("Liczba tokenów", text: $amountText)
                        .keyboardType(.numberPad)
                        .font(.body.monospacedDigit())
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack {
                            ForEach(Self.presets, id: \.self) { p in
                                Button(TokenFmt.short(p)) { amountText = String(p) }
                                    .buttonStyle(.bordered)
                                    .controlSize(.small)
                            }
                        }
                    }
                } footer: {
                    if amount == nil {
                        Text("Podaj liczbę od 1 do \(Fmt.int(Self.maxPerOperation)).").foregroundStyle(.red)
                    } else {
                        Text("Saldo po zmianie: \(Fmt.int(max(0, user.tokenBalance + delta)))")
                    }
                }
                if let error {
                    Section { Text(error).foregroundStyle(.red) }
                }
            }
            .navigationTitle("Korekta tokenów")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Anuluj") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    if saving { ProgressView() } else {
                        Button("Zastosuj") { confirm = true }.disabled(amount == nil)
                    }
                }
            }
            .confirmationDialog("Potwierdź korektę", isPresented: $confirm, titleVisibility: .visible) {
                Button(subtract ? "Odejmij \(Fmt.int(amount ?? 0))" : "Dodaj \(Fmt.int(amount ?? 0))",
                       role: subtract ? .destructive : nil) { Task { await apply() } }
                Button("Anuluj", role: .cancel) {}
            } message: {
                Text("\(subtract ? "Odjąć" : "Dodać") \(Fmt.int(amount ?? 0)) tokenów na koncie \(user.email)?")
            }
        }
        .presentationDetents([.medium, .large])
    }

    private func apply() async {
        guard amount != nil else { return }
        saving = true
        defer { saving = false }
        do {
            let r = try await api.patch("/api/admin/users/\(enc(user.id))", [
                "action": "addTokens",
                "data": ["tokens": .number(Double(delta))],
            ])
            onDone(r["tokenBalance"].int ?? max(0, user.tokenBalance + delta))
            dismiss()
        } catch {
            self.error = APIError.describe(error)
        }
    }
}
