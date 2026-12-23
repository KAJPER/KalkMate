import KMProto
import SwiftUI

// MARK: - Kalkulatory na koncie

/// Kalkulatory przypisane do konta (z serwera) + przypisanie kalkulatora połączonego przez Bluetooth.
struct AccountDevicesView: View {
    @Environment(AppModel.self) private var model
    @State private var data: DevicesResponse?
    @State private var error: String?
    @State private var confirmUnassign: AccountDevice?
    @State private var assigning = false

    var body: some View {
        List {
            if let error {
                Section { ErrorBanner(message: error) { Task { await load() } } }.listRowBackground(Color.clear)
            }
            Section {
                if data == nil && error == nil { LoadingRow() }
                ForEach(data?.devices ?? []) { d in
                    VStack(alignment: .leading, spacing: 6) {
                        HStack {
                            Text(verbatim: "KalkMate-" + String(normalizedDeviceID(d.deviceId).suffix(4))).font(.headline)
                            Spacer()
                            if isConnected(d) { Pill(text: L("Połączony"), tone: .ok, symbol: "antenna.radiowaves.left.and.right") }
                        }
                        InfoRow(label: L("Device ID"), value: d.deviceId)
                        if let fw = d.firmwareVersion { InfoRow(label: L("Oprogramowanie"), value: "v\(fw)") }
                        InfoRow(label: L("Ostatnio online"), value: AccountFormat.date(d.lastSeen, time: true))
                    }
                    .padding(.vertical, 4)
                    .swipeActions {
                        Button(role: .destructive) { confirmUnassign = d } label: { Label("Odepnij", systemImage: "link.badge.minus") }
                    }
                    .contextMenu {
                        Button(role: .destructive) { confirmUnassign = d } label: { Label("Odepnij od konta", systemImage: "link.badge.minus") }
                    }
                }
                if let d = data, d.devices.isEmpty {
                    Text("Do konta nie jest przypisany żaden kalkulator.").foregroundStyle(Color.kmMuted)
                }
            } footer: { KMFooter {
                Text("Kalkulator przypisany do konta rozwiązuje zadania z salda tokenów AI tego konta. Przesuń w lewo, aby odpiąć.")
            }}
            .kmRow()

            if let dev = model.hello?.dev, model.account.owns(deviceId: dev) == false {
                Section {
                    Button { assigning = true } label: {
                        Label(L("Przypisz %@ do konta", model.current?.name ?? dev), systemImage: "link.badge.plus")
                    }
                } footer: { KMFooter {
                    Text("Potrzebny jest kod AI kalkulatora — ten sam, którym wchodzisz w tryb AI.")
                }}
                .kmRow()
            }
            if let lic = data?.license {
                Section {
                    InfoRow(label: L("Kod"), value: lic.code)
                    InfoRow(label: L("Aktywowana"), value: AccountFormat.date(lic.activatedAt), tone: .ok)
                } header: { KMHeader { Text("Licencja") } }
                .kmRow()
            }
        }
        .kmList()
        .navigationTitle("Kalkulatory na koncie")
        .task { await load() }
        .refreshable { await load() }
        .confirmationDialog(L("Odpiąć kalkulator od konta?"), isPresented: Binding(get: { confirmUnassign != nil },
                                                                                   set: { if !$0 { confirmUnassign = nil } }),
                            titleVisibility: .visible, presenting: confirmUnassign) { d in
            Button("Odepnij", role: .destructive) { Task { await unassign(d) } }
            Button("Anuluj", role: .cancel) {}
        } message: { _ in
            Text("Kalkulator przestanie korzystać z tokenów AI tego konta. Możesz go przypisać ponownie kodem AI.")
        }
        .sheet(isPresented: $assigning, onDismiss: { Task { await load() } }) { AssignDeviceSheet() }
    }

    private func isConnected(_ d: AccountDevice) -> Bool {
        guard model.isReady, let dev = model.hello?.dev else { return false }
        return normalizedDeviceID(dev) == normalizedDeviceID(d.deviceId)
    }

    private func load() async {
        do {
            data = try await model.account.devicesResponse()
            error = nil
        } catch {
            self.error = AccountError.describe(error)
        }
    }

    private func unassign(_ d: AccountDevice) async {
        do {
            try await model.account.unassignDevice(deviceId: d.deviceId)
            await load()
        } catch {
            self.error = AccountError.describe(error)
        }
    }
}

/// Przypisanie kalkulatora połączonego przez Bluetooth do konta (kod AI jako dowód posiadania — jak na www).
/// Kod fabryczny serwer odrzuca, więc wtedy ten sam arkusz prosi o własny kod, ustawia go
/// (potwierdzenie na klawiaturze kalkulatora) i od razu kończy przypisanie.
struct AssignDeviceSheet: View {
    static let factoryCode = "1111"

    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var code = ""
    @State private var newCode = ""
    @State private var confirm = ""
    @State private var settingCode = false      // krok „ustaw własny kod AI”
    @State private var codeJustChanged = false  // serwer może jeszcze nie znać nowego kodu
    @State private var busy = false
    @State private var waiting: String?
    @State private var error: String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    Image(systemName: settingCode ? "lock.circle.fill" : "link.circle.fill")
                        .font(.system(size: 52)).foregroundStyle(Color.kmLime)
                        .accessibilityHidden(true)
                    if settingCode { newCodeStep } else { assignStep }
                }
                .padding(20)
            }
            .background(Color.kmBackground.ignoresSafeArea())
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Anuluj") { dismiss() }.disabled(busy) } }
        }
        .overlay { if let waiting { WaitingOverlay(text: waiting) } }
        .interactiveDismissDisabled(busy)
        .presentationDetents([.medium, .large])
        .presentationBackground(Color.kmBackground)
    }

    @ViewBuilder private var assignStep: some View {
        Text("Przypisz kalkulator do konta").font(.title2.bold())
        Text(L("Kalkulator %@ będzie rozwiązywał zadania z salda tokenów konta %@.",
               model.current?.name ?? "KalkMate", model.account.user?.email ?? ""))
            .foregroundStyle(Color.kmMuted)
        codeField("Kod AI", $code)
        if let error { ErrorBanner(message: error) }
        submitButton("Przypisz", enabled: code.count >= 4) { await submit() }
        Text("Masz jeszcze kod fabryczny 1111? Wpisz go — w następnym kroku ustawisz własny.")
            .font(.footnote).foregroundStyle(Color.kmMuted)
    }

    @ViewBuilder private var newCodeStep: some View {
        Text("Ustaw własny kod AI").font(.title2.bold())
        Text("Kalkulator ma kod fabryczny, który zna każdy. Wymyśl własny (4–11 cyfr) — potem wpiszesz go jeszcze raz na kalkulatorze i przypiszemy go do konta.")
            .foregroundStyle(Color.kmMuted)
        codeField("Nowy kod AI (4–11 cyfr)", $newCode)
        codeField("Powtórz nowy kod", $confirm)
        if let error { ErrorBanner(message: error) }
        submitButton("Ustaw kod i przypisz",
                     enabled: newCode.count >= 4 && newCode != Self.factoryCode && newCode == confirm) { await setCodeAndAssign() }
    }

    private func codeField(_ title: LocalizedStringKey, _ text: Binding<String>) -> some View {
        SecureField(title, text: text)
            .keyboardType(.numberPad)
            .textContentType(.oneTimeCode)
            .font(.title2.monospacedDigit())
            .kmField()
            .onChange(of: text.wrappedValue) { _, v in text.wrappedValue = String(v.filter(\.isNumber).prefix(11)) }
    }

    private func submitButton(_ title: LocalizedStringKey, enabled: Bool, _ action: @escaping () async -> Void) -> some View {
        Button { Task { await action() } } label: {
            if busy { ProgressView().tint(Color.kmInk) } else { Text(title) }
        }
        .buttonStyle(.kmPrimary)
        .disabled(!enabled || busy)
    }

    private func submit() async {
        error = nil
        // Kod fabryczny: bez pytania serwera, żeby nie zużywać prób przypisania.
        if code == Self.factoryCode { settingCode = true; return }
        busy = true
        defer { busy = false }
        await assign()
    }

    private func setCodeAndAssign() async {
        error = nil
        guard model.isReady else { error = L("Połącz się z kalkulatorem przez Bluetooth."); return }
        guard model.canUse else { error = L("Odblokuj kalkulator kodem AI."); return }
        busy = true
        defer { busy = false }
        waiting = L("Na kalkulatorze wpisz NOWY kod AI i naciśnij „=”.\nC/CE anuluje.")
        do {
            _ = try await model.run {
                try await $0.call("sec.setAiCode", ["current": .string(Self.factoryCode), "new": .string(newCode)])
            }
            waiting = nil
        } catch {
            waiting = nil
            self.error = ErrorText.describe(error)
            // Kalkulator ma już inny kod niż fabryczny — wróć do wpisania obecnego.
            if case KMError.remote("E_AUTH", _, _) = error { settingCode = false; code = "" }
            return
        }
        model.updateSavedCode(newCode)
        // Kod już zmieniony: jeśli przypisanie się nie uda, „Przypisz” ponowi je z nowym kodem.
        code = newCode
        newCode = ""; confirm = ""
        codeJustChanged = true
        settingCode = false
        await assign()
    }

    private func assign() async {
        guard let dev = model.hello?.dev ?? model.current?.deviceId else {
            error = L("Połącz się z kalkulatorem przez Bluetooth.")
            return
        }
        // Kalkulator najpierw zgłasza serwerowi obecny kod AI (mógł być właśnie zmieniony).
        if model.canUse || codeJustChanged {
            do {
                _ = try await model.run { try await $0.call("account.refresh") }
                codeJustChanged = false
            } catch {
                // Serwer na pewno nie zna nowego kodu — próba przypisania tylko zużyłaby limit.
                if codeJustChanged { self.error = ErrorText.describe(error); return }
            }
        }
        do {
            try await model.account.assignDevice(deviceId: dev, aiCode: code)
        } catch {
            if (error as? AccountError)?.code == "default_unlock_code" { settingCode = true; return }
            self.error = AccountError.describe(error)
            return
        }
        // Kalkulator pobierze nowy stan konta.
        if model.canUse, let r = try? await model.run({ try await $0.call("account.refresh") }),
           let a = r["account"].flatMap({ try? $0.decode(AccountState.self) }) {
            model.status?.account = a
        }
        dismiss()
    }
}

// MARK: - Tokeny AI

/// Saldo i historia tokenów AI. Bez zakupu w aplikacji (wytyczne App Store 3.1.1) — tylko informacja.
struct TokensView: View {
    @Environment(AppModel.self) private var model
    @State private var info: TokensInfo?
    @State private var error: String?

    var body: some View {
        List {
            if let error {
                Section { ErrorBanner(message: error) { Task { await load() } } }.listRowBackground(Color.clear)
            }
            Section {
                TokenBalanceCard(balance: info?.balance ?? model.account.user?.tokenBalance ?? 0,
                                 estimatedTasks: info?.estimatedTasks,
                                 low: info.map { i in i.minForAi.map { i.balance < $0 } ?? false } ?? false)
                    .listRowInsets(EdgeInsets())
                    .listRowBackground(Color.clear)
            } footer: { KMFooter {
                Text("Każde rozwiązanie zadania przez AI zużywa tokeny z salda konta — wspólnego dla wszystkich Twoich kalkulatorów.")
                    .padding(.top, 6)
            }}

            if let i = info {
                Section {
                    if i.usage.isEmpty {
                        Text("Brak rozwiązań w tym okresie.").foregroundStyle(Color.kmMuted)
                    }
                    let maxCount = max(1, i.usage.map(\.solves).max() ?? 1)
                    ForEach(i.usage, id: \.day) { u in
                        UsageRow(day: AccountFormat.date(FlexDate(FlexDate.parse(u.day))), solves: u.solves, maxCount: maxCount)
                    }
                } header: { KMHeader {
                    Text(L("Zużycie — ostatnie %d dni", i.usageDays ?? 30))
                }} footer: { KMFooter {
                    Text(L("Rozwiązania zadań w tym okresie: %d", i.solvesInPeriod ?? 0))
                }}
                .kmRow()

                Section {
                    if i.credits.isEmpty && (i.referralTokens ?? 0) == 0 {
                        Text("Brak doładowań.").foregroundStyle(Color.kmMuted)
                    }
                    ForEach(Array(i.credits.enumerated()), id: \.offset) { _, c in
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(verbatim: creditLabel(c.kind))
                                Text(verbatim: AccountFormat.date(c.at)).font(.caption).foregroundStyle(Color.kmMuted)
                            }
                            Spacer()
                            Text(verbatim: "+" + AccountFormat.tokens(c.tokens)).font(.body.monospacedDigit().weight(.semibold)).foregroundStyle(Color.kmOk)
                        }
                    }
                    if let r = i.referralTokens, r > 0 {
                        HStack {
                            Text("Nagrody za polecenia")
                            Spacer()
                            Text(verbatim: "+" + AccountFormat.tokens(r)).font(.body.monospacedDigit()).foregroundStyle(Color.kmOk)
                        }
                    }
                } header: { KMHeader { Text("Doładowania") } }
                .kmRow()
            } else if error == nil {
                Section { LoadingRow() }.kmRow()
            }
        }
        .kmList()
        .navigationTitle("Tokeny AI")
        .task { await load() }
        .refreshable { await load() }
    }

    private func creditLabel(_ kind: String) -> String {
        switch kind {
        case "license": return L("Kod z pudełka kalkulatora")
        case "topup": return L("Doładowanie")
        case "affiliate": return L("Z programu partnerskiego")
        default: return kind
        }
    }

    private func load() async {
        do {
            info = try await model.account.tokensInfo()
            error = nil
        } catch {
            self.error = AccountError.describe(error)
        }
    }
}

/// Wiersz wykresu zużycia (przy dużym tekście data nad paskiem).
private struct UsageRow: View {
    let day: String
    let solves: Int
    let maxCount: Int
    @Environment(\.dynamicTypeSize) private var typeSize
    /// Stała kolumna daty — paski zaczynają się w jednym miejscu.
    @ScaledMetric(relativeTo: .subheadline) private var dateWidth: CGFloat = 96

    var body: some View {
        let bar = GeometryReader { g in
            Capsule().fill(Color.kmLime)
                .frame(width: max(6, g.size.width * CGFloat(solves) / CGFloat(max(maxCount, 1))), height: 8)
                .frame(maxHeight: .infinity, alignment: .center)
        }
        .frame(height: 16)
        let count = Text(verbatim: "\(solves)").font(.subheadline.monospacedDigit().weight(.semibold))
        Group {
            if typeSize.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 6) {
                    Text(verbatim: day).font(.subheadline)
                    HStack(spacing: 10) { bar; count }
                }
            } else {
                HStack(spacing: 10) {
                    Text(verbatim: day).font(.subheadline).lineLimit(1).minimumScaleFactor(0.8)
                        .frame(width: dateWidth, alignment: .leading)
                    bar
                    count.frame(minWidth: 24, alignment: .trailing)
                }
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(L("%@: rozwiązania %d", day, solves))
    }
}

/// Saldo tokenów AI — ciemna karta-bohater (w obu trybach) z limonkową liczbą.
struct TokenBalanceCard: View {
    let balance: Int
    var estimatedTasks: Int?
    var low = false

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Eyebrow(text: L("Saldo tokenów AI"), color: .kmSignal)
                Spacer()
                Image(systemName: "sparkles").foregroundStyle(Color.kmSignal).accessibilityHidden(true)
            }
            Text(verbatim: AccountFormat.tokens(balance))
                .font(.system(size: 44, weight: .bold, design: .rounded).monospacedDigit())
                .foregroundStyle(Color.kmText)
                .lineLimit(1)
                .minimumScaleFactor(0.5)
                .contentTransition(.numericText(value: Double(balance)))
            if let t = estimatedTasks {
                Text(L("Szacunkowo wystarczy na zadania maturalne: ok. %@", AccountFormat.tokens(t)))
                    .font(.subheadline).foregroundStyle(Color.kmMuted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if low {
                Pill(text: L("Za mało tokenów na kolejne zadanie"), tone: .warn, symbol: "exclamationmark.triangle")
            }
        }
        .padding(20)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(HeroBackground(glow: 0.3))
        .environment(\.colorScheme, .dark)
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Historia rozwiązań z konta

struct SolvesView: View {
    @Environment(AppModel.self) private var model
    @State private var items: [AccountSolve] = []
    @State private var next: String?
    @State private var loading = true
    @State private var loadingMore = false
    @State private var error: String?

    var body: some View {
        List {
            if let error {
                Section { ErrorBanner(message: error) { Task { await load() } } }.listRowBackground(Color.clear)
            }
            Section {
                if loading && items.isEmpty { LoadingRow() }
                ForEach(items) { s in
                    NavigationLink(value: AccountRoute.solve(s)) {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(verbatim: s.isPhoto ? L("Zadanie ze zdjęcia") : s.question.mathPreview).lineLimit(2)
                            HStack(spacing: 6) {
                                if s.isPhoto { Image(systemName: "camera").accessibilityHidden(true) }
                                Text(verbatim: AccountFormat.date(s.createdAt, time: true))
                            }
                            .font(.caption)
                            .foregroundStyle(Color.kmMuted)
                        }
                        .padding(.vertical, 2)
                    }
                }
                if next != nil {
                    Button {
                        Task { await loadMore() }
                    } label: {
                        if loadingMore { ProgressView().tint(.kmLime) } else { Text("Wczytaj starsze") }
                    }
                    .frame(maxWidth: .infinity)
                }
                if !loading && items.isEmpty && error == nil {
                    Text("Brak rozwiązań zapisanych na koncie.").foregroundStyle(Color.kmMuted)
                }
            } footer: { KMFooter {
                Text("Rozwiązania z kalkulatorów przypisanych do konta, zapisane na serwerze KalkMate.")
            }}
            .kmRow()
        }
        .kmList()
        .navigationTitle("Historia rozwiązań")
        .task { await load() }
        .refreshable { await load() }
    }

    private func load() async {
        do {
            let p = try await model.account.solves()
            items = p.items
            next = p.nextBefore
            error = nil
        } catch {
            self.error = AccountError.describe(error)
        }
        loading = false
    }

    private func loadMore() async {
        guard let n = next, !loadingMore else { return }
        loadingMore = true
        defer { loadingMore = false }
        do {
            let p = try await model.account.solves(before: n)
            items += p.items.filter { s in !items.contains { $0.id == s.id } }
            next = p.nextBefore
        } catch {
            self.error = AccountError.describe(error)
        }
    }
}

struct SolveDetailView: View {
    let solve: AccountSolve

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                VStack(alignment: .leading, spacing: 8) {
                    Eyebrow(text: L("Zadanie"))
                    if solve.isPhoto {
                        if let file = solve.photo {
                            TaskPhoto(file: file)
                        } else {
                            Label("Zadanie ze zdjęcia", systemImage: "camera")
                        }
                    } else {
                        MathText(source: solve.question, font: .headline)
                    }
                }
                .kmCard()
                VStack(alignment: .leading, spacing: 8) {
                    Eyebrow(text: L("Rozwiązanie"))
                    MathText(source: solve.answer)
                }
                .kmCard()
                Text(verbatim: AccountFormat.date(solve.createdAt, time: true))
                    .font(.footnote).foregroundStyle(Color.kmMuted)
            }
            .padding(16)
        }
        .background(Color.kmBackground.ignoresSafeArea())
        .navigationTitle(L("Rozwiązanie"))
        .navigationBarTitleDisplayMode(.inline)
    }
}

// MARK: - Notatki i sprawdziany z konta

struct AccountNotesView: View {
    @Environment(AppModel.self) private var model
    enum Segment: Hashable { case notes, tests }
    @State private var segment: Segment = .notes
    @State private var notes: [AccountNote]?
    @State private var tests: [AccountNote]?
    @State private var error: String?

    var body: some View {
        VStack(spacing: 0) {
            Picker("Sekcja", selection: $segment) {
                Text("Notatki").tag(Segment.notes)
                Text("Sprawdziany").tag(Segment.tests)
            }
            .pickerStyle(.segmented)
            .padding(.horizontal, 16)
            .padding(.vertical, 8)
            List {
                if let error {
                    Section { ErrorBanner(message: error) { Task { await load() } } }.listRowBackground(Color.clear)
                }
                Section {
                    let items = segment == .notes ? notes : tests
                    if items == nil && error == nil { LoadingRow() }
                    ForEach(items ?? []) { n in
                        NavigationLink(value: AccountRoute.note(n)) {
                            VStack(alignment: .leading, spacing: 4) {
                                Text(verbatim: n.title.isEmpty ? L("(bez tytułu)") : n.title).font(.headline).lineLimit(1)
                                Text(verbatim: n.content.mathPreview).font(.subheadline).foregroundStyle(Color.kmMuted).lineLimit(2)
                            }
                            .padding(.vertical, 2)
                        }
                    }
                    if let items, items.isEmpty {
                        Text(segment == .notes ? L("Brak notatek na koncie.") : L("Brak sprawdzianów na koncie."))
                            .foregroundStyle(Color.kmMuted)
                    }
                } footer: { KMFooter {
                    Text("Notatki i sprawdziany z konta synchronizują się z kalkulatorem przypisanym do konta.")
                }}
                .kmRow()
            }
            .kmList()
        }
        .background(Color.kmBackground.ignoresSafeArea())
        .navigationTitle("Notatki i sprawdziany")
        .task { await load() }
        .refreshable { await load() }
    }

    private func load() async {
        do {
            async let n = model.account.notes()
            async let t = model.account.tests()
            let (a, b) = try await (n, t)
            notes = a
            tests = b
            error = nil
        } catch {
            self.error = AccountError.describe(error)
        }
    }
}

struct AccountNoteDetailView: View {
    let note: AccountNote

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                Text(verbatim: note.title.isEmpty ? L("(bez tytułu)") : note.title).font(.title2.bold())
                MathText(source: note.content).kmCard()
                if note.updatedAt?.date != nil {
                    Text(L("Zmieniono: %@", AccountFormat.date(note.updatedAt, time: true)))
                        .font(.footnote).foregroundStyle(Color.kmMuted)
                }
            }
            .padding(16)
        }
        .background(Color.kmBackground.ignoresSafeArea())
        .navigationTitle(L("Notatka"))
        .navigationBarTitleDisplayMode(.inline)
    }
}
