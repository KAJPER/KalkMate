import SwiftUI

/// Szczegóły zamówienia: klient, dostawa, sztuki i personalizacje, płatność,
/// realizacja (status, numer przesyłki, śledzenie, notatki), etykieta.
/// API: `GET/PATCH /api/admin/orders/{id}`, `POST …/tracking-sync`, `…/basecourier(/label)`.
struct OrderDetailView: View {
    let orderId: String

    @Environment(APIClient.self) private var api
    @Environment(AppRouter.self) private var router

    @State private var order: Order?
    @State private var loadError: String?
    @State private var loading = false

    // Edycja (jak w Rust: status + numer przesyłki + notatki zapisywane razem).
    @State private var status = "unfulfilled"
    @State private var tracking = ""
    @State private var notes = ""
    @State private var saving = false
    @State private var confirmCancel = false

    @State private var trackingInfo: TrackingInfo?
    @State private var syncing = false
    @State private var busyLabel = false
    @State private var confirmShip = false
    @State private var labelFile: LabelFile?
    @State private var toast: ToastMessage?

    private var dirty: Bool {
        guard let o = order else { return false }
        return status != o.stage || tracking != o.trackingNumber || notes != o.adminNotes
    }

    var body: some View {
        Group {
            if let order {
                form(order)
            } else if let loadError {
                ContentUnavailableView {
                    Label("Nie udało się wczytać", systemImage: "exclamationmark.triangle")
                } description: {
                    Text(loadError)
                } actions: {
                    Button("Ponów") { Task { await load() } }
                }
            } else {
                ProgressView("Ładowanie zamówienia…")
            }
        }
        .navigationTitle(order?.orderNumber ?? "Zamówienie")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
        .refreshable { await load() }
        .toast($toast)
        .sheet(item: $labelFile) { LabelPreview(file: $0) }
    }

    // MARK: - Formularz

    private func form(_ o: Order) -> some View {
        ScrollViewReader { proxy in
            Form {
                headerSection(o)
                customerSection(o)
                deliverySection(o)
                itemsSection(o)
                paymentSection(o)
                fulfilmentSection(o).id("fulfil")
                shipmentSection(o)
                if o.attributionFirst != nil || o.attributionLast != nil {
                    attributionSection(o)
                }
            }
            .task(id: o.id) {
                // Tryb demo (`-demoScreen szczegoly-realizacja`): pokaż sekcję realizacji.
                guard api.isDemo, router.demoScrollToFulfilment else { return }
                try? await Task.sleep(for: .milliseconds(700))
                withAnimation { proxy.scrollTo("fulfil", anchor: .top) }
            }
        }
        .confirmationDialog("Anulować zamówienie?", isPresented: $confirmCancel, titleVisibility: .visible) {
            Button("Anuluj zamówienie", role: .destructive) { Task { await save() } }
            Button("Wróć", role: .cancel) {}
        } message: {
            Text("Zamówienie dostanie status „Anulowane”, a klient otrzyma automatyczny e-mail o anulowaniu.")
        }
        .confirmationDialog("Nadać paczkę?", isPresented: $confirmShip, titleVisibility: .visible) {
            Button("Nadaj InPost (płatne)") { Task { await ship(o) } }
            Button("Anuluj", role: .cancel) {}
        } message: {
            Text("Nadać paczkę InPost Paczkomat dla \(o.orderNumber) (\(o.pickupPoint)) przez Base Courier?\n\nTo PŁATNE nadanie. Po nadaniu zamówienie przejdzie w „Pakujemy”, a etykieta otworzy się jako PDF.")
        }
    }

    private func headerSection(_ o: Order) -> some View {
        Section {
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Text(o.orderNumber).font(.title3.monospaced().weight(.bold)).textSelection(.enabled)
                    Spacer()
                    Text(o.amountText).font(.title3.monospacedDigit().weight(.semibold))
                }
                HStack(spacing: 6) {
                    StatusBadge.payment(o.status)
                    StatusBadge.fulfillment(o.stage)
                    if loading { ProgressView().controlSize(.small) }
                }
                Text("Złożone \(Fmt.dateTime(o.created))")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            .padding(.vertical, 4)
            .contextMenu {
                Button("Kopiuj numer zamówienia", systemImage: "doc.on.doc") {
                    UIPasteboard.general.string = o.orderNumber
                }
            }
        }
    }

    private func customerSection(_ o: Order) -> some View {
        Section("Klient") {
            InfoRow(label: "Imię i nazwisko", value: o.customerName, copyable: true)
            if !o.customerEmail.isEmpty, let url = URL(string: "mailto:\(o.customerEmail)") {
                LabeledContent("E-mail") {
                    Link(o.customerEmail, destination: url).lineLimit(1)
                }
                .contextMenu {
                    Button("Kopiuj", systemImage: "doc.on.doc") { UIPasteboard.general.string = o.customerEmail }
                }
            }
            if !o.customerPhone.isEmpty {
                let digits = o.customerPhone.filter { $0.isNumber || $0 == "+" }
                if let url = URL(string: "tel:\(digits)") {
                    LabeledContent("Telefon") {
                        Link(o.customerPhone, destination: url)
                    }
                    .contextMenu {
                        Button("Kopiuj", systemImage: "doc.on.doc") { UIPasteboard.general.string = o.customerPhone }
                    }
                }
            }
            InfoRow(label: "Kraj", value: o.country)
        }
    }

    private func deliverySection(_ o: Order) -> some View {
        Section("Dostawa") {
            if !o.pickupPoint.isEmpty {
                InfoRow(label: "Paczkomat", value: o.pickupPoint, monospaced: true, copyable: true)
                if !o.pickupPointAddress.isEmpty {
                    Text(o.pickupPointAddress).font(.callout).foregroundStyle(.secondary)
                }
            } else {
                LabeledContent("Kurier", value: o.country == "PL" ? "Kurier krajowy" : "Wysyłka zagraniczna")
                VStack(alignment: .leading, spacing: 2) {
                    if !o.addressStreet.isEmpty { Text(o.addressStreet) }
                    let city = [o.addressPostcode, o.addressCity].filter { !$0.isEmpty }.joined(separator: " ")
                    if !city.isEmpty { Text(city) }
                    if o.addressStreet.isEmpty && city.isEmpty { Text(o.customerAddress.isEmpty ? "—" : o.customerAddress) }
                }
                .textSelection(.enabled)
                .contextMenu {
                    Button("Kopiuj adres", systemImage: "doc.on.doc") {
                        UIPasteboard.general.string = [o.customerName, o.addressStreet,
                                                       [o.addressPostcode, o.addressCity].joined(separator: " "), o.country]
                            .filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }
                            .joined(separator: "\n")
                    }
                }
            }
        }
    }

    private func itemsSection(_ o: Order) -> some View {
        Section {
            LabeledContent(o.product, value: o.quantityText)
            ForEach(Array(o.units.enumerated()), id: \.offset) { i, unit in
                VStack(alignment: .leading, spacing: 4) {
                    Text("Sztuka \(i + 1)").font(.caption).foregroundStyle(.secondary)
                    HStack {
                        Label(unit.code.isEmpty ? "—" : unit.code, systemImage: "key")
                            .font(.body.monospaced())
                        Spacer()
                        Text(unit.name.isEmpty ? "bez imienia" : unit.name)
                            .foregroundStyle(unit.name.isEmpty ? Color.secondary : Color.primary)
                    }
                }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("Sztuka \(i + 1): kod \(unit.code.isEmpty ? "brak" : unit.code), imię \(unit.name.isEmpty ? "brak" : unit.name)")
                .contextMenu {
                    if !unit.code.isEmpty {
                        Button("Kopiuj kod AI", systemImage: "doc.on.doc") { UIPasteboard.general.string = unit.code }
                    }
                    if !unit.name.isEmpty {
                        Button("Kopiuj imię", systemImage: "doc.on.doc") { UIPasteboard.general.string = unit.name }
                    }
                }
            }
        } header: {
            Text("Pozycje")
        } footer: {
            if !o.units.isEmpty {
                Text("Kod AI wgrywasz flasherem do kolejnych egzemplarzy; imię trafia na etykietę.")
            }
        }
    }

    private func paymentSection(_ o: Order) -> some View {
        Section("Płatność") {
            LabeledContent("Status") { StatusBadge.payment(o.status) }
            InfoRow(label: "Kwota", value: o.amountText)
            InfoRow(label: "Operator", value: PaymentStatus.providerLabel(o.paymentProvider))
            if let paid = o.paidAt { InfoRow(label: "Opłacone", value: Fmt.dateTime(paid)) }
            if let inv = o.invoiceSentAt { InfoRow(label: "Faktura wysłana", value: Fmt.dateTime(inv)) }
        }
    }

    private func fulfilmentSection(_ o: Order) -> some View {
        Section {
            Picker("Status realizacji", selection: $status) {
                ForEach(FulfillmentStatus.all, id: \.key) { s in
                    Text(s.label).tag(s.key)
                }
            }
            VStack(alignment: .leading, spacing: 4) {
                Text("Numer przesyłki").font(.caption).foregroundStyle(.secondary)
                TextField("np. 620012345678901234567890", text: $tracking)
                    .font(.body.monospaced())
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .keyboardType(.asciiCapable)
            }
            if !o.trackingNumber.isEmpty {
                Button {
                    Task { await syncTracking() }
                } label: {
                    HStack {
                        Label(syncing ? "Sprawdzam…" : "Sprawdź status przesyłki", systemImage: "arrow.triangle.2.circlepath")
                        if syncing { Spacer(); ProgressView() }
                    }
                }
                .disabled(syncing)
                if o.looksLikeInPostNumber, let url = o.trackingURL {
                    Link(destination: url) {
                        Label("Śledź na inpost.pl", systemImage: "safari")
                    }
                }
            }
            if let t = trackingInfo {
                trackingBox(t)
            }
            VStack(alignment: .leading, spacing: 4) {
                Text("Notatki wewnętrzne").font(.caption).foregroundStyle(.secondary)
                TextField("Notatki…", text: $notes, axis: .vertical)
                    .lineLimit(3...10)
            }
            if let s = o.shippedAt {
                InfoRow(label: "Wysłano", value: Fmt.dateTime(s))
            }
            Button {
                if status == "cancelled" && o.stage != "cancelled" {
                    confirmCancel = true
                } else {
                    Task { await save() }
                }
            } label: {
                HStack {
                    Spacer()
                    if saving { ProgressView().padding(.trailing, 6) }
                    Text(saving ? "Zapisywanie…" : "Zapisz").font(.headline)
                    Spacer()
                }
            }
            .disabled(!dirty || saving)
        } header: {
            Text("Realizacja")
        } footer: {
            if status != o.stage {
                Text("Zmiana statusu wyśle klientowi e-mail.")
            } else {
                Text("Numery InPost i przesyłki Base Courier są sprawdzane automatycznie co godzinę.")
            }
        }
    }

    private func trackingBox(_ t: TrackingInfo) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(t.title).font(.subheadline.weight(.semibold))
                if !t.status.isEmpty {
                    Text(t.status).font(.caption.monospaced()).foregroundStyle(.orange)
                }
                if !t.targetMachine.isEmpty {
                    Text("· \(t.targetMachine)").font(.caption.monospaced()).foregroundStyle(.secondary)
                }
                Spacer()
                if let u = t.updatedAt { Text(Fmt.shortDateTime(u)).font(.caption2).foregroundStyle(.secondary) }
            }
            if t.events.isEmpty {
                Text("Brak zdarzeń śledzenia.").font(.caption).foregroundStyle(.secondary)
            }
            ForEach(Array(t.events.prefix(12).enumerated()), id: \.offset) { _, e in
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text(e.when.map { Fmt.shortDateTime($0) } ?? (e.whenRaw.isEmpty ? "—" : e.whenRaw))
                        .font(.caption.monospacedDigit())
                        .foregroundStyle(.secondary)
                    Text(e.text).font(.caption)
                }
            }
        }
        .padding(.vertical, 4)
    }

    @ViewBuilder private func shipmentSection(_ o: Order) -> some View {
        Section {
            if o.shipmentUncertain {
                Label("Nadanie w toku / niepewne — sprawdź w aplikacji desktop, zanim nadasz ponownie.",
                      systemImage: "exclamationmark.triangle")
                    .foregroundStyle(.orange)
            } else if o.hasShipment {
                Button {
                    Task { await fetchLabel(o) }
                } label: {
                    HStack {
                        Label("Pobierz etykietę PDF", systemImage: "doc.richtext")
                        if busyLabel { Spacer(); ProgressView() }
                    }
                }
                .disabled(busyLabel)
            } else if o.canShipInPost {
                Button {
                    confirmShip = true
                } label: {
                    HStack {
                        Label("Nadaj InPost Paczkomat (płatne)", systemImage: "shippingbox.and.arrow.backward")
                        if busyLabel { Spacer(); ProgressView() }
                    }
                }
                .disabled(busyLabel)
            } else if o.isPaid && o.stage != "cancelled" {
                Label("Kurier / wysyłka zagraniczna — nadaj w aplikacji desktop (wybór kuriera).",
                      systemImage: "desktopcomputer")
                    .foregroundStyle(.secondary)
            } else {
                Text("Nadanie możliwe po opłaceniu zamówienia.").foregroundStyle(.secondary)
            }
        } header: {
            Text("Przesyłka i etykieta")
        }
    }

    private func attributionSection(_ o: Order) -> some View {
        Section("Skąd przyszedł klient") {
            if let f = o.attributionFirst {
                InfoRow(label: "Pierwsza wizyta", value: touchText(f))
            }
            if let l = o.attributionLast {
                InfoRow(label: "Ostatnia wizyta", value: touchText(l))
            }
        }
    }

    private func touchText(_ t: AttributionTouch) -> String {
        [t.channel, t.source, t.campaign].filter { !$0.isEmpty }.joined(separator: " · ")
    }

    // MARK: - Dane i akcje

    private func apply(_ o: Order) {
        order = o
        status = o.stage
        tracking = o.trackingNumber
        notes = o.adminNotes
    }

    private func load() async {
        loading = true
        defer { loading = false }
        do {
            let r = try await api.get(OrderActions.path(orderId), as: OrderDetailResponse.self)
            // Nie nadpisuj niezapisanych zmian przy odświeżeniu.
            if order == nil || !dirty {
                apply(r.order)
            } else {
                order = r.order
            }
            loadError = nil
            // Demo: od razu pokaż śledzenie przesyłki.
            if api.isDemo && trackingInfo == nil && !r.order.trackingNumber.isEmpty {
                await syncTracking()
            }
        } catch is CancellationError {
        } catch {
            if order == nil {
                loadError = APIError.describe(error)
            } else {
                toast = ToastMessage(text: APIError.describe(error), isError: true)
            }
        }
    }

    private func save() async {
        guard let o = order else { return }
        saving = true
        defer { saving = false }
        do {
            let r = try await OrderActions.save(api, orderId: o.id, status: status, tracking: tracking, notes: notes)
            toast = ToastMessage(text: "Zapisano")
            UINotificationFeedbackGenerator().notificationOccurred(.success)
            // Odpowiedź PATCH ma surowy rekord Prisma — pełne dane bierzemy z GET.
            if let sync = TrackingInfo(response: r["trackingSync"]) { trackingInfo = sync }
            await reloadAfterSave()
        } catch {
            toast = ToastMessage(text: APIError.describe(error), isError: true)
        }
    }

    private func reloadAfterSave() async {
        do {
            let r = try await api.get(OrderActions.path(orderId), as: OrderDetailResponse.self)
            apply(r.order)
        } catch {}
    }

    private func syncTracking() async {
        guard let o = order else { return }
        syncing = true
        defer { syncing = false }
        do {
            let r = try await OrderActions.syncTracking(api, orderId: o.id)
            if r["ok"].bool == false {
                throw APIError.message(r["error"].string ?? "Nie udało się sprawdzić przesyłki")
            }
            trackingInfo = TrackingInfo(response: r)
            if trackingInfo == nil {
                toast = ToastMessage(text: "Przewoźnik nie zwrócił danych śledzenia", isError: true)
            }
            if !dirty { await reloadAfterSave() }
        } catch {
            toast = ToastMessage(text: APIError.describe(error), isError: true)
        }
    }

    private func fetchLabel(_ o: Order) async {
        busyLabel = true
        defer { busyLabel = false }
        do {
            labelFile = try await OrderActions.fetchLabel(api, order: o)
        } catch {
            toast = ToastMessage(text: APIError.describe(error), isError: true)
        }
    }

    private func ship(_ o: Order) async {
        busyLabel = true
        defer { busyLabel = false }
        do {
            let (file, message) = try await OrderActions.shipInPost(api, order: o)
            toast = ToastMessage(text: message)
            if let file { labelFile = file }
        } catch {
            toast = ToastMessage(text: APIError.describe(error), isError: true)
        }
        await reloadAfterSave()
    }
}
