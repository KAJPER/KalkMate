import SwiftUI

/// Szczegóły wypożyczenia: klient, dostawa, najem, kalkulator, obciążenia i akcje
/// (przypisz kalkulator, odebrano, przedłuż, przyjmij zwrot, kaucja, obciąż, anuluj).
struct RentalDetailView: View {
    let store: RentalsStore
    let rentalId: String

    @Environment(APIClient.self) private var api
    @Environment(AppRouter.self) private var router

    @State private var deviceInput = ""
    @State private var prompt: SalesPrompt?
    @State private var confirm: SalesConfirm?
    @State private var toast: ToastMessage?
    @State private var chargeFormOpen = false
    /// Obciążenie zapisane, ale mail nie wyszedł — link do zapłaty do skopiowania.
    @State private var payLink: String?

    var body: some View {
        Group {
            if let r = store.rental(rentalId) {
                form(r)
            } else if !store.loadedOnce {
                ProgressView("Ładowanie…")
            } else {
                ContentUnavailableView("Nie ma takiego wypożyczenia", systemImage: "calendar.badge.exclamationmark")
            }
        }
        .navigationTitle(store.rental(rentalId)?.rentalNumber ?? "Wypożyczenie")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await store.load(api) }
        .toast($toast)
        .salesPrompt($prompt)
        .salesConfirm($confirm)
        .sheet(isPresented: $chargeFormOpen) {
            if let r = store.rental(rentalId) {
                RentalChargeView(rental: r) { body in
                    await sendCharge(r, body)
                }
            }
        }
        .alert("Mail NIE wyszedł", isPresented: Binding(get: { payLink != nil }, set: { if !$0 { payLink = nil } })) {
            Button("Kopiuj link do zapłaty") { UIPasteboard.general.string = payLink }
            Button("Zamknij", role: .cancel) {}
        } message: {
            Text("Obciążenie zapisane, ale mail do klienta nie wyszedł. Wyślij mu link do zapłaty:\n\(payLink ?? "")")
        }
    }

    private var busy: Bool { store.busyId == rentalId }

    // MARK: - Formularz

    private func form(_ r: Sales.Rental) -> some View {
        let now = Date()
        return Form {
            Section {
                HStack {
                    Text(r.rentalNumber).font(.title3.monospaced().weight(.semibold))
                    Spacer()
                    StatusBadge(Sales.Rental.statusBadge(r.status))
                }
                if let id = Sales.Rental.identityBadge(r.identityStatus) {
                    HStack {
                        Text("Tożsamość")
                        Spacer()
                        StatusBadge(id, symbol: "person.text.rectangle")
                    }
                }
                if r.isOverdue(now: now), let left = r.daysLeft(now: now) {
                    Label("Po terminie od \(Fmt.plural(abs(left), "dnia", "dni", "dni"))", systemImage: "exclamationmark.triangle.fill")
                        .foregroundStyle(.red)
                } else if r.status == "active", let left = r.daysLeft(now: now), r.pickedUpAt != nil {
                    Label("Zostało \(Fmt.plural(left, "dzień", "dni", "dni"))", systemImage: "hourglass")
                }
                if r.status == "active" && r.pickedUpAt == nil {
                    Label("Najem ruszy po odbiorze paczki (InPost zgłasza odbiór co godzinę).", systemImage: "shippingbox")
                        .font(.footnote).foregroundStyle(.secondary)
                }
            }

            Section("Klient") {
                InfoRow(label: "Imię i nazwisko", value: r.customerName, copyable: true)
                if !r.identityName.isEmpty && r.identityName != r.customerName {
                    InfoRow(label: "Z dowodu", value: r.identityName)
                }
                emailRow(r.customerEmail)
                if !r.customerPhone.isEmpty {
                    LabeledContent("Telefon") {
                        Link(r.customerPhone, destination: URL(string: "tel:\(r.customerPhone.filter { !$0.isWhitespace })") ?? URL(string: "tel:0")!)
                    }
                    .contextMenu { Button("Kopiuj", systemImage: "doc.on.doc") { UIPasteboard.general.string = r.customerPhone } }
                }
            }

            Section("Dostawa") {
                if !r.pickupPoint.isEmpty {
                    InfoRow(label: "Paczkomat", value: r.pickupPoint, monospaced: true, copyable: true)
                    if !r.pickupPointAddress.isEmpty { InfoRow(label: "Adres", value: r.pickupPointAddress) }
                } else {
                    InfoRow(label: "Adres", value: r.address, copyable: true)
                }
                if let orderId = r.orderId {
                    Button {
                        router.presentedOrder = OrderRef(id: orderId)
                    } label: {
                        Label("Zamówienie (wysyłka, paragon)", systemImage: "shippingbox")
                    }
                }
            }

            Section("Najem") {
                InfoRow(label: "Okres", value: Fmt.plural(r.days, "dzień", "dni", "dni"))
                InfoRow(label: "Opłata", value: Fmt.money(r.fee, "pln"))
                InfoRow(label: "Kaucja", value: Fmt.money(r.deposit, "pln"))
                InfoRow(label: "Utworzono", value: Fmt.dateTime(r.createdAt))
                Group {
                    if r.paidAt != nil { InfoRow(label: "Opłacono", value: Fmt.dateTime(r.paidAt)) }
                    if r.pickedUpAt != nil { InfoRow(label: "Odebrano", value: Fmt.dateTime(r.pickedUpAt)) }
                    if r.startAt != nil { InfoRow(label: "Start", value: Fmt.date(r.startAt)) }
                    if r.endAt != nil { InfoRow(label: "Koniec", value: Fmt.date(r.endAt)) }
                    if r.returnedAt != nil { InfoRow(label: "Zwrócono", value: Fmt.dateTime(r.returnedAt)) }
                    if r.depositRefundedAt != nil { InfoRow(label: "Kaucja zwrócona", value: Fmt.dateTime(r.depositRefundedAt)) }
                }
                if !r.notes.isEmpty {
                    Text(r.notes).font(.footnote.monospaced()).foregroundStyle(.secondary).textSelection(.enabled)
                }
            }

            Section {
                if let dev = r.deviceId {
                    InfoRow(label: "Device ID", value: dev, monospaced: true, copyable: true)
                } else if let pending = r.pendingDeviceId {
                    InfoRow(label: "Czeka na rejestrację", value: pending, monospaced: true, copyable: true)
                } else {
                    Text("Kalkulator nie jest jeszcze przypisany.").foregroundStyle(.secondary)
                }
                if r.canAssign {
                    HStack {
                        TextField("Device ID (12 znaków)", text: $deviceInput)
                            .font(.body.monospaced())
                            .textInputAutocapitalization(.characters)
                            .autocorrectionDisabled()
                            .onChange(of: deviceInput) { _, v in
                                let up = String(v.uppercased().filter { !$0.isWhitespace }.prefix(12))
                                if up != v { deviceInput = up }
                            }
                        Button(r.deviceId == nil ? "Przypisz" : "Zmień") { askAssign(r) }
                            .buttonStyle(.borderedProminent)
                            .disabled(busy || deviceInput.isEmpty)
                    }
                }
            } header: {
                Text("Kalkulator")
            } footer: {
                if r.canAssign {
                    Text("Device ID: menu kalkulatora → Device ID. Jeśli kalkulator nie był jeszcze włączony z WiFi, przypisze się sam przy pierwszym połączeniu.")
                }
            }

            if !r.charges.isEmpty {
                chargesSection(r)
            }

            actionsSection(r)
        }
        .disabled(busy)
        .overlay(alignment: .top) {
            if busy { ProgressView().padding(8).background(.regularMaterial, in: Capsule()).padding(.top, 8) }
        }
    }

    @ViewBuilder
    private func emailRow(_ email: String) -> some View {
        if !email.isEmpty {
            LabeledContent("E-mail") {
                Link(email, destination: URL(string: "mailto:\(email)") ?? URL(string: "mailto:")!)
                    .lineLimit(1)
            }
            .contextMenu { Button("Kopiuj", systemImage: "doc.on.doc") { UIPasteboard.general.string = email } }
        }
    }

    private func chargesSection(_ r: Sales.Rental) -> some View {
        Section("Obciążenia") {
            ForEach(r.charges) { c in
                VStack(alignment: .leading, spacing: 6) {
                    HStack {
                        StatusBadge(c.statusBadge)
                        Spacer()
                        Text(Fmt.money(c.amount, "pln")).font(.headline.monospacedDigit())
                    }
                    Text(c.linesText).font(.subheadline)
                    if !c.note.trimmingCharacters(in: .whitespaces).isEmpty {
                        Text("Opis: \(c.note)").font(.footnote).foregroundStyle(.secondary)
                    }
                    Text(chargeMeta(c)).font(.caption).foregroundStyle(.secondary)
                    if c.isOpen {
                        HStack {
                            Button("Zapłacone ręcznie", systemImage: "checkmark") { askChargePaid(r, c) }
                                .buttonStyle(.bordered)
                            Button("Anuluj", systemImage: "xmark", role: .destructive) { askChargeCancel(r, c) }
                                .buttonStyle(.bordered)
                        }
                        .controlSize(.small)
                    }
                }
                .padding(.vertical, 4)
            }
        }
    }

    private func chargeMeta(_ c: Sales.Charge) -> String {
        var meta = Fmt.date(c.createdAt) + (c.emailedAt != nil ? " · mail wysłany" : " · mail NIE wysłany")
        if c.paidAt != nil {
            meta += " · zapłacone \(Fmt.date(c.paidAt)) (\(c.paidManually ? "ręcznie" : "P24"))"
        }
        return meta
    }

    @ViewBuilder
    private func actionsSection(_ r: Sales.Rental) -> some View {
        let any = r.status == "active" || r.depositRefundable || r.canCharge || r.canCancel
        if any {
            Section("Akcje") {
                if r.status == "active" && r.pickedUpAt == nil && r.deviceId != nil {
                    Button("Odebrano (start najmu teraz)", systemImage: "shippingbox") {
                        confirm = SalesConfirm(title: "Klient odebrał paczkę?", message: "Najem zacznie się liczyć od teraz. Normalnie zapisuje się samo, gdy InPost zgłosi odbiór.",
                                               confirm: "Odebrano") {
                            run(r, ["action": "pickup"], ok: "odbiór zapisany — najem liczy się od teraz.")
                        }
                    }
                }
                if r.status == "active" {
                    Button("Przedłuż", systemImage: "calendar.badge.plus") {
                        prompt = SalesPrompt(title: "Przedłuż · \(r.rentalNumber)",
                                             message: "Najem zostanie przedłużony od obecnego końca. Rób to po dopłacie klienta. O ile dni (1–365)?",
                                             placeholder: "1–365", text: "7", confirm: "Przedłuż", numeric: true) { text in
                            guard let d = Int(text.trimmingCharacters(in: .whitespaces)), (1...365).contains(d) else {
                                toast = ToastMessage(text: "Podaj liczbę dni 1–365.", isError: true)
                                return
                            }
                            run(r, ["action": "extend", "days": .number(Double(d))], ok: "przedłużono o \(Fmt.plural(d, "dzień", "dni", "dni")).")
                        }
                    }
                    Button("Przyjmij zwrot", systemImage: "arrow.uturn.down") {
                        confirm = SalesConfirm(title: "Przyjąć zwrot?",
                                               message: "Kalkulator dotarł z powrotem? Zostanie odpięty od konta najemcy i zablokowany do następnego najmu.",
                                               confirm: "Przyjmij zwrot") {
                            run(r, ["action": "return"], ok: "zwrot przyjęty — zrób reset fabryczny i zwróć kaucję.")
                        }
                    }
                }
                if r.depositRefundable {
                    Button("Kaucja zwrócona (\(Fmt.money(r.deposit, "pln")))", systemImage: "banknote") {
                        prompt = SalesPrompt(title: "Kaucja zwrócona · \(r.rentalNumber)",
                                             message: "Potwierdź, że kaucja wróciła do klienta. Jeśli coś potrąciłeś, wpisz ile i za co (puste = zwrot w całości).",
                                             placeholder: "np. potrącono 30 zł za brak pudełka", confirm: "Kaucja zwrócona") { text in
                            run(r, ["action": "deposit", "note": .string(text.trimmingCharacters(in: .whitespaces))], ok: "kaucja rozliczona.")
                        }
                    }
                }
                if r.canCharge {
                    Button("Obciąż najemcę", systemImage: "receipt") { chargeFormOpen = true }
                }
                if r.canCancel {
                    Button("Anuluj wypożyczenie", systemImage: "nosign", role: .destructive) {
                        prompt = SalesPrompt(title: "Anulować \(r.rentalNumber)?",
                                             message: "Np. zwrot pieniędzy przed wysyłką. Tej operacji nie da się cofnąć. Podaj powód.",
                                             placeholder: "np. klient zrezygnował", confirm: "Anuluj wypożyczenie", destructive: true) { text in
                            run(r, ["action": "cancel", "reason": .string(text.trimmingCharacters(in: .whitespaces))], ok: "anulowane.")
                        }
                    }
                }
            }
        }
    }

    // MARK: - Akcje

    private func askAssign(_ r: Sales.Rental) {
        let id = deviceInput.trimmingCharacters(in: .whitespaces)
        guard !id.isEmpty else { return }
        confirm = SalesConfirm(title: r.deviceId == nil ? "Przypisać kalkulator?" : "Zmienić kalkulator?",
                               message: "Kalkulator \(id) zostanie powiązany z wypożyczeniem \(r.rentalNumber).",
                               confirm: "Przypisz") {
            let ok = r.pickedUpAt != nil ? "kalkulator zmieniony." : "kalkulator przypisany — najem ruszy po odbiorze paczki."
            run(r, ["action": "assign", "deviceId": .string(id)], ok: ok) { deviceInput = "" }
        }
    }

    private func askChargePaid(_ r: Sales.Rental, _ c: Sales.Charge) {
        prompt = SalesPrompt(title: "Obciążenie zapłacone ręcznie",
                             message: "Zapłacone poza linkiem P24 (np. zwykły przelew)? Wpisz jak i kiedy.",
                             placeholder: "przelew na konto", text: "przelew na konto", confirm: "Oznacz jako zapłacone") { text in
            run(r, ["action": "chargePaid", "chargeId": .string(c.id), "reason": .string(text)], ok: "obciążenie oznaczone jako zapłacone.")
        }
    }

    private func askChargeCancel(_ r: Sales.Rental, _ c: Sales.Charge) {
        prompt = SalesPrompt(title: "Anulować obciążenie?",
                             message: "Powód zostanie zapisany (np. klient wykazał niższy koszt — wyślij nowe obciążenie).",
                             placeholder: "np. błędna pozycja", confirm: "Anuluj obciążenie", destructive: true) { text in
            run(r, ["action": "chargeCancel", "chargeId": .string(c.id), "reason": .string(text)], ok: "obciążenie anulowane.")
        }
    }

    private func run(_ r: Sales.Rental, _ body: JSON, ok: String, onSuccess: (@MainActor () -> Void)? = nil) {
        Task {
            do {
                let resp = try await store.act(api, id: r.id, body)
                // Serwer może zwrócić własny komunikat (np. kalkulator czeka na rejestrację).
                toast = ToastMessage(text: "\(r.rentalNumber): \(resp["message"].string ?? ok)")
                onSuccess?()
            } catch {
                toast = ToastMessage(text: "\(r.rentalNumber): \(APIError.describe(error))", isError: true)
            }
        }
    }

    /// Wysyła obciążenie; `true` = zamknij formularz.
    private func sendCharge(_ r: Sales.Rental, _ body: JSON) async -> String? {
        do {
            let v = try await store.act(api, id: r.id, body)
            let total = v["charge"]["amountGrosze"].int ?? 0
            if v["mailOk"].bool ?? false {
                toast = ToastMessage(text: "\(r.rentalNumber): obciążenie \(Fmt.money(total, "pln")) wysłane do klienta.")
            } else {
                payLink = v["payUrl"].string ?? ""
                toast = ToastMessage(text: "Obciążenie zapisane, ale mail nie wyszedł (\(v["mailError"].string ?? "błąd"))", isError: true)
            }
            return nil
        } catch {
            return APIError.describe(error)
        }
    }
}
