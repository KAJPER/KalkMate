import SwiftUI
import UIKit

// MARK: - Poleć znajomemu

struct ReferralView: View {
    @Environment(AppModel.self) private var model
    @State private var info: ReferralInfo?
    @State private var error: String?
    @State private var copied = false

    var body: some View {
        List {
            if let error {
                Section { ErrorBanner(message: error) { Task { await load() } } }.listRowBackground(Color.clear)
            }
            if let i = info {
                if let code = i.code, i.eligible {
                    Section {
                        VStack(alignment: .leading, spacing: 12) {
                            Eyebrow(text: L("Twój kod"))
                            Text(verbatim: code).font(.system(.largeTitle, design: .monospaced).weight(.bold))
                                .lineLimit(1)
                                .minimumScaleFactor(0.5)
                                .textSelection(.enabled)
                            HStack(spacing: 10) {
                                if let s = i.shareUrl, let url = URL(string: s) {
                                    ShareLink(item: url, subject: Text("KalkMate"),
                                              message: Text(L("Kalkulator AI do matury — z moim kodem %@ masz %d%% rabatu na pierwszy KalkMate.",
                                                              code, i.config.discountPct))) {
                                        Label("Udostępnij", systemImage: "square.and.arrow.up")
                                    }
                                    .buttonStyle(.kmPrimary)
                                }
                                Button {
                                    UIPasteboard.general.string = code
                                    copied = true
                                } label: {
                                    Label(copied ? L("Skopiowano") : L("Kopiuj"), systemImage: copied ? "checkmark" : "doc.on.doc")
                                }
                                .buttonStyle(.kmSecondary)
                                .sensoryFeedback(.success, trigger: copied) { _, new in new }
                            }
                        }
                        .padding(.vertical, 6)
                    } footer: { KMFooter {
                        Text(L("Znajomy dostaje %d%% rabatu na pierwszy KalkMate, a Ty %@ tokenów AI — %d dni po jego zakupie.",
                               i.config.discountPct, AccountFormat.tokens(i.config.rewardTokens), i.config.holdDays))
                    }}
                    .kmRow()
                } else {
                    Section {
                        Label("Kod polecający pojawi się po Twoim pierwszym opłaconym zamówieniu.", systemImage: "gift")
                            .foregroundStyle(Color.kmMuted)
                    }
                    .kmRow()
                }
                Section {
                    InfoRow(label: L("Polecone osoby"), value: "\(i.stats.friends)")
                    InfoRow(label: L("Nagrody przyznane"), value: "\(i.stats.granted)", tone: i.stats.granted > 0 ? .ok : .neutral)
                    InfoRow(label: L("Czekają na przyznanie"), value: "\(i.stats.pending)")
                    InfoRow(label: L("Zdobyte tokeny"), value: AccountFormat.tokens(i.stats.tokensEarned), tone: .accent)
                    if i.stats.tokensPending > 0 {
                        InfoRow(label: L("Tokeny w drodze"), value: AccountFormat.tokens(i.stats.tokensPending))
                    }
                    if let n = i.stats.nextRewardAt, n.date != nil {
                        InfoRow(label: L("Najbliższa nagroda"), value: AccountFormat.date(n))
                    }
                } header: { KMHeader { Text("Twoje polecenia") } }
                .kmRow()
            } else if error == nil {
                Section { LoadingRow() }.kmRow()
            }
        }
        .kmList()
        .navigationTitle("Poleć znajomemu")
        .task { await load() }
        .refreshable { await load() }
    }

    private func load() async {
        do {
            info = try await model.account.referral()
            error = nil
        } catch {
            self.error = AccountError.describe(error)
        }
    }
}

// MARK: - Program partnerski

struct AffiliateView: View {
    @Environment(AppModel.self) private var model
    @State private var info: AffiliateInfo?
    @State private var error: String?
    @State private var redeem: String?

    var body: some View {
        List {
            if let error {
                Section { ErrorBanner(message: error) { Task { await load() } } }.listRowBackground(Color.clear)
            }
            if let i = info {
                Section {
                    VStack(alignment: .leading, spacing: 10) {
                        HStack {
                            Text(verbatim: i.code ?? "—").font(.system(.title, design: .monospaced).weight(.bold))
                            Spacer()
                            Pill(text: i.active ? L("aktywny") : L("wyłączony"), tone: i.active ? .ok : .warn)
                        }
                        if let s = i.shareUrl, let url = URL(string: s) {
                            ShareLink(item: url) { Label("Udostępnij link", systemImage: "square.and.arrow.up") }
                                .buttonStyle(.kmSecondary)
                        }
                    }
                    .padding(.vertical, 4)
                } footer: { KMFooter {
                    Text(L("Kupujący z Twoim kodem dostaje %@%% rabatu. Prowizja jest do wypłaty po %d dniach.",
                           pct(i.config.buyerDiscountPct), i.config.holdDays))
                }}
                .kmRow()

                Section {
                    InfoRow(label: L("Aktualny poziom"), value: L("%@ · %@%% prowizji", tierName(i.tier.key), pct(i.tier.pct)), tone: .accent)
                    InfoRow(label: L("Sprzedane sztuki"), value: "\(i.units)")
                    if let n = i.next {
                        InfoRow(label: L("Następny poziom"), value: L("%@ od %d szt.", tierName(n.key), n.minUnits))
                        KMProgress(value: n.minUnits > 0 ? Double(i.units) / Double(n.minUnits) : 1)
                    }
                } header: { KMHeader { Text("Poziom") } }
                .kmRow()

                Section {
                    InfoRow(label: L("Do wypłaty"), value: AccountFormat.money(i.balance.availableCents), tone: .ok)
                    InfoRow(label: L("W okresie oczekiwania"), value: AccountFormat.money(i.balance.pendingCents))
                    InfoRow(label: L("Wypłacono"), value: AccountFormat.money(i.balance.paidOutCents))
                    Button { redeem = "tokens" } label: { Label("Zamień na tokeny AI", systemImage: "sparkles") }
                        .disabled(i.balance.availableCents < i.config.minTokenCents)
                    Button { redeem = "cash" } label: { Label("Wypłata na konto bankowe", systemImage: "banknote") }
                        .disabled(i.balance.availableCents < i.config.minCashCents)
                } header: { KMHeader {
                    Text("Saldo")
                }} footer: { KMFooter {
                    Text(L("Wypłata na konto od %@, zamiana na tokeny od %@.",
                           AccountFormat.money(i.config.minCashCents), AccountFormat.money(i.config.minTokenCents)))
                }}
                .kmRow()

                Section {
                    if i.commissions.isEmpty { Text("Brak prowizji.").foregroundStyle(Color.kmMuted) }
                    ForEach(Array(i.commissions.enumerated()), id: \.offset) { _, c in
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(verbatim: c.orderNumber ?? "—").font(.subheadline.monospaced())
                                Text(verbatim: AccountFormat.date(c.createdAt)).font(.caption).foregroundStyle(Color.kmMuted)
                            }
                            Spacer()
                            VStack(alignment: .trailing, spacing: 2) {
                                Text(verbatim: AccountFormat.money(c.amountCents)).font(.subheadline.monospacedDigit())
                                Text(verbatim: commissionStatus(c.status)).font(.caption)
                                    .foregroundStyle(c.status == "available" ? Color.kmOk : c.status == "reversed" ? Color.kmDanger : Color.kmMuted)
                            }
                        }
                    }
                } header: { KMHeader { Text("Prowizje") } }
                .kmRow()

                if !i.payouts.isEmpty {
                    Section {
                        ForEach(Array(i.payouts.enumerated()), id: \.offset) { _, p in
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(verbatim: p.kind == "tokens"
                                         ? L("Tokeny AI: %@", AccountFormat.tokens(p.tokens ?? 0))
                                         : L("Przelew %@", p.iban ?? ""))
                                        .font(.subheadline)
                                    Text(verbatim: AccountFormat.date(p.createdAt)).font(.caption).foregroundStyle(Color.kmMuted)
                                }
                                Spacer()
                                VStack(alignment: .trailing, spacing: 2) {
                                    Text(verbatim: AccountFormat.money(p.amountCents)).font(.subheadline.monospacedDigit())
                                    Text(verbatim: payoutStatus(p.status)).font(.caption).foregroundStyle(Color.kmMuted)
                                }
                            }
                        }
                    } header: { KMHeader { Text("Wypłaty") } }
                    .kmRow()
                }
            } else if error == nil {
                Section { LoadingRow() }.kmRow()
            }
        }
        .kmList()
        .navigationTitle("Program partnerski")
        .task { await load() }
        .refreshable { await load() }
        .sheet(item: Binding(get: { redeem.map { RedeemKind(kind: $0) } }, set: { redeem = $0?.kind }),
               onDismiss: { Task { await load() } }) { k in
            if let i = info { RedeemSheet(kind: k.kind, info: i) }
        }
    }

    private func pct(_ v: Double) -> String {
        v.rounded() == v ? String(Int(v)) : String(format: "%.1f", v)
    }

    private func load() async {
        do {
            info = try await model.account.affiliate()
            error = nil
        } catch {
            self.error = AccountError.describe(error)
        }
    }
}

private struct RedeemKind: Identifiable {
    let kind: String
    var id: String { kind }
}

func tierName(_ key: String) -> String {
    switch key {
    case "start": return L("Start")
    case "bronze": return L("Brąz")
    case "silver": return L("Srebro")
    case "gold": return L("Złoto")
    case "diamond": return L("Diament")
    default: return key
    }
}

private func commissionStatus(_ s: String) -> String {
    switch s {
    case "available": return L("do wypłaty")
    case "pending": return L("oczekuje")
    case "reversed": return L("cofnięta")
    default: return s
    }
}

private func payoutStatus(_ s: String) -> String {
    switch s {
    case "pending", "requested": return L("w realizacji")
    case "done", "paid", "completed": return L("zrealizowana")
    case "rejected": return L("odrzucona")
    default: return s
    }
}

/// Zgłoszenie wypłaty prowizji (tokeny od razu, przelew — zlecenie realizowane ręcznie).
private struct RedeemSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let kind: String
    let info: AffiliateInfo
    @State private var amount = ""
    @State private var iban = ""
    @State private var holder = ""
    @State private var adult = false
    @State private var busy = false
    @State private var error: String?
    @State private var done = false

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField(L("Kwota w zł"), text: $amount)
                        .keyboardType(.decimalPad)
                    InfoRow(label: L("Dostępne"), value: AccountFormat.money(info.balance.availableCents))
                    if kind == "tokens", let c = cents {
                        InfoRow(label: L("Otrzymasz tokenów"), value: AccountFormat.tokens(Int(Double(c) * info.config.tokensPerGrosz)), tone: .accent)
                    }
                } footer: { KMFooter {
                    Text(kind == "tokens" ? L("Tokeny trafią na konto od razu.")
                                          : L("Przelew zlecamy ręcznie, zwykle w ciągu kilku dni roboczych."))
                }}
                .kmRow()
                if kind == "cash" {
                    Section {
                        TextField(L("Imię i nazwisko właściciela konta"), text: $holder)
                            .textContentType(.name)
                        TextField(L("Numer konta (IBAN)"), text: $iban)
                            .textInputAutocapitalization(.characters)
                            .autocorrectionDisabled()
                        Toggle("Mam ukończone 18 lat (albo zgodę rodzica)", isOn: $adult).tint(.kmLime)
                    } header: { KMHeader { Text("Dane do przelewu") } }
                    .kmRow()
                }
                if let error { Section { ErrorBanner(message: error) }.listRowBackground(Color.clear) }
                if done {
                    Section { Label("Zgłoszenie przyjęte.", systemImage: "checkmark.circle.fill").foregroundStyle(Color.kmOk) }.kmRow()
                }
            }
            .kmList()
            .navigationTitle(kind == "tokens" ? L("Zamień na tokeny AI") : L("Wypłata na konto"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button(done ? L("Zamknij") : L("Anuluj")) { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    if busy { ProgressView() } else {
                        Button("Zgłoś") { Task { await submit() } }.disabled(!valid || done)
                    }
                }
            }
            .onAppear { amount = String(format: "%.2f", Double(info.balance.availableCents) / 100) }
        }
        .presentationBackground(Color.kmBackground)
    }

    private var cents: Int? {
        let v = Double(amount.replacingOccurrences(of: ",", with: ".").trimmingCharacters(in: .whitespaces))
        return v.map { Int(($0 * 100).rounded()) }
    }

    private var valid: Bool {
        guard let c = cents, c > 0, c <= info.balance.availableCents else { return false }
        if kind == "cash" { return c >= info.config.minCashCents && iban.count >= 15 && holder.count >= 3 && adult }
        return c >= info.config.minTokenCents
    }

    private func submit() async {
        guard let c = cents else { return }
        busy = true
        defer { busy = false }
        do {
            try await model.account.redeemAffiliate(kind: kind, amountCents: c, iban: iban, holder: holder, adult: adult)
            error = nil
            done = true
        } catch {
            self.error = AccountError.describe(error)
        }
    }
}

// MARK: - Powiadomienia e-mail

struct NotificationsView: View {
    @Environment(AppModel.self) private var model
    @State private var prefs: NotificationPrefs?
    @State private var error: String?
    @State private var saving = false

    var body: some View {
        List {
            if let error {
                Section { ErrorBanner(message: error) { Task { await load() } } }.listRowBackground(Color.clear)
            }
            if let p = prefs {
                Section {
                    Toggle("Nowości i promocje KalkMate", isOn: Binding(get: { p.marketing },
                                                                        set: { v in Task { await save(marketing: v) } }))
                        .tint(.kmLime)
                } footer: { KMFooter {
                    if p.marketing, p.marketingConsentedAt?.date != nil {
                        Text(L("Zgoda wyrażona: %@. Możesz ją wycofać w każdej chwili — tak samo łatwo, jak ją wyraziłeś.",
                               AccountFormat.date(p.marketingConsentedAt)))
                    } else {
                        Text("Newsletter z poradami do matury, nowościami i promocjami. Bez spamu, rezygnacja jednym przełącznikiem.")
                    }
                }}
                .kmRow()
                if let s = p.affiliateSummaries {
                    Section {
                        Toggle("Podsumowania programu partnerskiego", isOn: Binding(get: { s },
                                                                                    set: { v in Task { await save(affiliate: v) } }))
                            .tint(.kmLime)
                    } footer: { KMFooter {
                        Text("Okresowe zestawienia prowizji. Wiadomości o wypłatach dostaniesz zawsze.")
                    }}
                    .kmRow()
                }
                Section {
                    Label("Wiadomości o zamówieniach, płatnościach i bezpieczeństwie konta wysyłamy zawsze — są potrzebne do realizacji usługi.",
                          systemImage: "info.circle")
                        .font(.footnote)
                        .foregroundStyle(Color.kmMuted)
                }
                .kmRow()
            } else if error == nil {
                Section { LoadingRow() }.kmRow()
            }
        }
        .kmList()
        .navigationTitle("Powiadomienia e-mail")
        .overlay(alignment: .top) { if saving { ProgressView().tint(.kmLime).padding(8) } }
        .task { await load() }
    }

    private func load() async {
        do {
            prefs = try await model.account.notificationPrefs()
            error = nil
        } catch {
            self.error = AccountError.describe(error)
        }
    }

    private func save(marketing: Bool? = nil, affiliate: Bool? = nil) async {
        saving = true
        defer { saving = false }
        do {
            prefs = try await model.account.setNotificationPrefs(marketing: marketing, affiliateSummaries: affiliate)
            error = nil
        } catch {
            self.error = AccountError.describe(error)
        }
    }
}

// MARK: - Profil, wylogowanie, usunięcie konta

struct ProfileView: View {
    @Environment(AppModel.self) private var model
    @State private var name = ""
    @State private var savingName = false
    @State private var error: String?
    @State private var confirmDelete = false
    @State private var askPassword = false
    @State private var password = ""
    @State private var deleting = false

    var body: some View {
        let u = model.account.user
        List {
            if let error {
                Section { ErrorBanner(message: error) }.listRowBackground(Color.clear)
            }
            Section {
                HStack {
                    Text("Imię").foregroundStyle(Color.kmMuted)
                    TextField("Imię", text: $name)
                        .multilineTextAlignment(.trailing)
                        .textContentType(.givenName)
                        .submitLabel(.done)
                        .onSubmit { Task { await saveName() } }
                    if savingName {
                        ProgressView().tint(.kmLime)
                    } else if name.trimmingCharacters(in: .whitespaces) != (u?.name ?? "") {
                        Button("Zapisz") { Task { await saveName() } }.tint(.kmLime)
                    }
                }
                InfoRow(label: L("E-mail"), value: u?.email ?? "—")
                InfoRow(label: L("Adres e-mail"), value: u?.emailVerified == true ? L("potwierdzony") : L("niepotwierdzony"),
                        tone: u?.emailVerified == true ? .ok : .warn)
                if let c = u?.createdAt, c.date != nil {
                    InfoRow(label: L("Konto od"), value: AccountFormat.date(c))
                }
            } header: { KMHeader { Text("Profil") } }
            .kmRow()

            Section {
                if u?.hasPassword == true { Label("E-mail i hasło", systemImage: "key") }
                if u?.providers.contains("apple") == true { Label("Zaloguj się przez Apple", systemImage: "apple.logo") }
                if u?.providers.contains("google") == true { Label("Zaloguj się przez Google", systemImage: "globe") }
            } header: { KMHeader {
                Text("Sposoby logowania")
            }} footer: { KMFooter {
                if u?.privateRelayEmail == true {
                    Text("Używasz „Ukryj mój e-mail” — wiadomości od KalkMate trafiają na Twój adres przez Apple.")
                }
            }}
            .kmRow()

            Section {
                Button {
                    Task { await model.account.signOut() }
                } label: {
                    Label("Wyloguj się", systemImage: "rectangle.portrait.and.arrow.right")
                }
            }
            .kmRow()

            Section {
                Button(role: .destructive) { confirmDelete = true } label: {
                    if deleting { ProgressView() } else { Label("Usuń konto", systemImage: "trash") }
                }
                .disabled(deleting)
            } footer: { KMFooter {
                Text("Usuniemy konto, notatki, sprawdziany, historię rozwiązań, zgody i saldo tokenów. Zamówienia zachowamy (obowiązek księgowy), ale odepniemy je od konta. Kalkulatory zostaną odpięte. Tej operacji nie można cofnąć.")
            }}
            .kmRow()
        }
        .kmList()
        .navigationTitle("Profil i logowanie")
        .onAppear {
            name = u?.name ?? ""
            if model.demoScreen == "profil-usun" { confirmDelete = true }
        }
        .confirmationDialog(L("Usunąć konto KalkMate?"), isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("Usuń konto na zawsze", role: .destructive) {
                if model.account.user?.hasPassword == true {
                    password = ""
                    askPassword = true
                } else {
                    Task { await delete(password: nil) }
                }
            }
            Button("Anuluj", role: .cancel) {}
        } message: {
            Text("Tej operacji nie można cofnąć.")
        }
        .alert(L("Potwierdź hasłem"), isPresented: $askPassword) {
            SecureField("Hasło", text: $password)
            Button("Usuń konto", role: .destructive) { Task { await delete(password: password) } }
            Button("Anuluj", role: .cancel) {}
        } message: {
            Text("Wpisz hasło do konta KalkMate, aby je usunąć.")
        }
    }

    private func saveName() async {
        savingName = true
        defer { savingName = false }
        do {
            try await model.account.updateName(name)
            error = nil
        } catch {
            self.error = AccountError.describe(error)
        }
    }

    private func delete(password: String?) async {
        deleting = true
        defer { deleting = false }
        do {
            try await model.account.deleteAccount(password: password)
        } catch {
            self.error = AccountError.describe(error)
        }
    }
}
