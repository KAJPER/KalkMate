import Observation
import SwiftUI

/// Pocztamaster — nieodpowiedziane maile z kontakt@kalkmate.pl jako karty ze szkicem odpowiedzi AI.
/// Jak w `pages-extra/src/mailmaster.rs`: przeciągnij w prawo = wyślij, w lewo = pomiń,
/// potem 5 s na „Cofnij”, zanim akcja pójdzie do serwera. „Zmień” = instrukcja dla AI.
/// API (`/api/admin/mailbox/pocztamaster`): `GET` kolejka, `POST /card`, `POST /send`,
/// `POST /skip` (z `undo:true` cofa pominięcie).
struct MailmasterView: View {
    @Environment(APIClient.self) private var api
    @State private var model = MailmasterModel()
    @State private var drag: CGFloat = 0
    @State private var showOriginal = false
    @State private var editOpen = false
    @State private var instruction = ""
    @FocusState private var draftFocused: Bool
    @Environment(\.dynamicTypeSize) private var typeSize

    private static let swipe: CGFloat = 110

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                header
                if let error = model.error, model.queue.isEmpty {
                    ErrorBanner(message: error) { Task { await model.reload() } }
                }
                if let item = model.queue.first {
                    cardView(item)
                        .id(item.key)
                        .transition(.asymmetric(insertion: .scale(scale: 0.96).combined(with: .opacity),
                                                removal: .opacity))
                } else if model.loading {
                    ProgressView("Ładowanie kolejki…").padding(.top, 60)
                } else if model.error == nil {
                    ContentUnavailableView("Wszystko załatwione", systemImage: "checkmark.seal",
                                           description: Text("Brak nieodpowiedzianych maili."))
                        .padding(.top, 40)
                }
            }
            .padding()
            .animation(.snappy, value: model.queue.first?.key)
        }
        .background(Color(.systemGroupedBackground))
        .scrollDismissesKeyboard(.interactively)
        .navigationTitle("Pocztamaster")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await model.reload() }
        .task {
            model.attach(api)
            await model.reload()
        }
        .onDisappear { model.flushPending() }
        .onChange(of: model.queue.first?.key) { _, _ in
            showOriginal = false
            editOpen = false
            instruction = ""
            drag = 0
        }
        .safeAreaInset(edge: .bottom) { undoBar }
        .toast(Binding(get: { model.toast }, set: { model.toast = $0 }))
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                if model.lastSkipped != nil && model.pending == nil {
                    Button("Cofnij pominięcie", systemImage: "arrow.uturn.backward") {
                        Task { await model.undoLastSkip() }
                    }
                }
            }
        }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(model.loading && model.queue.isEmpty ? "Ładowanie…" : "\(model.queue.count) do przejrzenia")
                .font(.headline)
            HStack(spacing: 10) {
                if model.done > 0 { Text("załatwione: \(model.done)") }
                if model.skipped > 0 { Text("pominięte wcześniej: \(model.skipped)") }
                if !model.provider.isEmpty { Text("AI: \(model.provider)") }
            }
            .font(.caption)
            .foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    // MARK: - Karta

    @ViewBuilder
    private func cardView(_ item: MailmasterItem) -> some View {
        let state = model.cards[item.key]
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .firstTextBaseline) {
                Text(item.from?.full ?? "(nieznany nadawca)").font(.subheadline.weight(.semibold)).lineLimit(1)
                Spacer()
                Text(Fmt.relative(item.date)).font(.caption).foregroundStyle(.secondary)
            }
            Text(item.subject).font(.title3.weight(.semibold))

            switch state ?? .loading {
            case .loaded(let card):
                loadedCard(item, card)
            case .failed(let message):
                ErrorBanner(message: message) { Task { await model.loadCard(item, force: true) } }
            default:
                HStack(spacing: 10) {
                    ProgressView()
                    Text("AI przygotowuje szkic odpowiedzi…").foregroundStyle(.secondary)
                }
                .frame(maxWidth: .infinity, minHeight: 120)
            }
        }
        .padding(16)
        .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(alignment: .topLeading) { swipeHint }
        .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous)
            .stroke(drag > 0 ? Color.green.opacity(min(1, drag / Self.swipe)) : Color.orange.opacity(min(1, -drag / Self.swipe)), lineWidth: 3))
        .offset(x: drag)
        .rotationEffect(.degrees(Double(drag / 40)))
        .simultaneousGesture(
            DragGesture(minimumDistance: 24)
                .onChanged { v in
                    guard !draftFocused, abs(v.translation.width) > abs(v.translation.height) else { return }
                    drag = v.translation.width
                }
                .onEnded { _ in
                    let d = drag
                    if d > Self.swipe, model.canSendCurrent {
                        withAnimation(.easeOut(duration: 0.2)) { drag = 600 }
                        model.act(.send)
                    } else if d < -Self.swipe {
                        withAnimation(.easeOut(duration: 0.2)) { drag = -600 }
                        model.act(.skip)
                    } else {
                        withAnimation(.spring) { drag = 0 }
                    }
                }
        )
    }

    @ViewBuilder
    private var swipeHint: some View {
        if drag > 20 {
            StatusBadge(text: "Wyślij", tone: .success, symbol: "paperplane.fill").padding(12)
        } else if drag < -20 {
            StatusBadge(text: "Pomiń", tone: .warning, symbol: "forward.fill").padding(12)
        }
    }

    @ViewBuilder
    private func loadedCard(_ item: MailmasterItem, _ card: MailmasterCard) -> some View {
        if !card.summaryPL.isEmpty {
            Label(card.summaryPL, systemImage: "text.quote")
                .font(.callout)
                .foregroundStyle(.secondary)
        }
        FlowLayout(spacing: 6) {
            if !card.languageLabel.isEmpty { StatusBadge(text: card.languageLabel, tone: .info, symbol: "globe") }
            if !card.needsReply { StatusBadge(text: "Nie wymaga odpowiedzi", tone: .neutral) }
            if !card.orders.isEmpty {
                StatusBadge(text: Fmt.plural(card.orders.count, "zamówienie", "zamówienia", "zamówień"), tone: .success, symbol: "shippingbox")
            }
        }
        if !card.needsReply && !card.noReplyReason.isEmpty {
            Text(card.noReplyReason).font(.caption).foregroundStyle(.secondary)
        }

        DisclosureGroup(isExpanded: $showOriginal) {
            VStack(alignment: .leading, spacing: 8) {
                Text(card.bodyText.isEmpty ? "(pusta treść)" : card.bodyText)
                    .font(.callout)
                    .textSelection(.enabled)
                if card.isTranslated {
                    Divider()
                    Text("Tłumaczenie").font(.caption.weight(.semibold)).foregroundStyle(.blue)
                    Text(card.translationPL).font(.callout).textSelection(.enabled)
                }
            }
            .padding(.top, 6)
        } label: {
            Text(card.isTranslated ? "Treść maila i tłumaczenie" : "Treść maila").font(.subheadline.weight(.medium))
        }

        ForEach(card.orders, id: \.orderNumber) { o in
            HStack(alignment: .center, spacing: 6) {
                FlowLayout(spacing: 6) {
                    Text(o.orderNumber).font(.caption.monospaced().weight(.semibold))
                    StatusBadge.payment(o.status == "paid" ? "succeeded" : o.status)
                    if !o.fulfillmentStatus.isEmpty { StatusBadge.fulfillment(o.fulfillmentStatus) }
                }
                Spacer(minLength: 4)
                Text(Fmt.date(o.createdAt)).font(.caption2).foregroundStyle(.secondary).fixedSize()
            }
        }

        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text("Odpowiedź do \(card.recipient.isEmpty ? "—" : card.recipient)").font(.caption.weight(.semibold))
                Spacer()
                if model.edits[item.key] != nil {
                    Button("Przywróć szkic") { model.edits[item.key] = nil }.font(.caption)
                }
            }
            TextField("Szkic odpowiedzi", text: model.draftBinding(item.key, card), axis: .vertical)
                .lineLimit(6...24)
                .focused($draftFocused)
                .padding(10)
                .background(Color(.tertiarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 10))
            if card.showsDraftPL {
                DisclosureGroup("Szkic po polsku") {
                    Text(card.replyDraftPL).font(.caption).foregroundStyle(.secondary).textSelection(.enabled)
                }
                .font(.caption)
            }
        }

        if editOpen {
            VStack(alignment: .leading, spacing: 6) {
                TextField("Co zmienić? np. „krócej, zaproponuj wymianę”", text: $instruction, axis: .vertical)
                    .lineLimit(2...5)
                    .textFieldStyle(.roundedBorder)
                HStack {
                    Button("Popraw szkic") {
                        let t = instruction.trimmingCharacters(in: .whitespacesAndNewlines)
                        Task { await model.regenerate(item, instruction: t.isEmpty ? nil : t) }
                    }
                    .accentProminentButton()
                    Button("Nowy szkic") { Task { await model.regenerate(item, instruction: nil) } }
                        .buttonStyle(.bordered)
                    if model.regenerating { ProgressView().padding(.leading, 4) }
                }
                .disabled(model.regenerating)
            }
        }

        // Przy dużym Dynamic Type przyciski jeden pod drugim (pełne etykiety),
        // normalnie w rzędzie — etykieta sama przechodzi na „ikona nad tekstem” / „sama ikona”.
        let layout = typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(spacing: 8))
            : AnyLayout(HStackLayout(spacing: 8))
        layout {
            Button {
                model.act(.skip)
            } label: {
                AdaptiveLabel(title: "Pomiń", systemImage: "forward.fill").frame(maxWidth: .infinity)
            }
            .buttonStyle(.bordered)
            .tint(.orange)
            Button {
                editOpen.toggle()
            } label: {
                AdaptiveLabel(title: "Zmień", systemImage: "wand.and.stars").frame(maxWidth: .infinity)
            }
            .buttonStyle(.bordered)
            Button {
                draftFocused = false
                model.act(.send)
            } label: {
                AdaptiveLabel(title: "Wyślij", systemImage: "paperplane.fill").frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .tint(.green)
            .disabled(!model.canSendCurrent)
        }
        .disabled(model.regenerating)
        .controlSize(.large)
    }

    // MARK: - Cofnij

    @ViewBuilder
    private var undoBar: some View {
        if let p = model.pending {
            HStack(spacing: 12) {
                Image(systemName: p.kind == .send ? "paperplane.fill" : "forward.fill")
                    .foregroundStyle(p.kind == .send ? .green : .orange)
                VStack(alignment: .leading, spacing: 1) {
                    Text(p.kind == .send ? "Wysyłam do \(p.to)" : "Pomijam").font(.subheadline.weight(.semibold)).lineLimit(1)
                    Text(p.item.subject).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                }
                Spacer()
                TimelineView(.periodic(from: .now, by: 0.25)) { ctx in
                    let left = max(0, p.deadline.timeIntervalSince(ctx.date))
                    Text("\(Int(left.rounded(.up))) s").font(.caption.monospacedDigit()).foregroundStyle(.secondary)
                }
                Button("Cofnij") { model.undoPending() }
                    .accentProminentButton()
            }
            .padding(12)
            .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .padding(.horizontal)
            .padding(.bottom, 6)
            .transition(.move(edge: .bottom).combined(with: .opacity))
        }
    }
}

// MARK: - Model

@MainActor
@Observable
final class MailmasterModel {
    enum Kind { case send, skip }

    enum CardState {
        case loading
        case loaded(MailmasterCard)
        case failed(String)
    }

    struct Pending {
        var kind: Kind
        var item: MailmasterItem
        var text: String
        var to: String
        var deadline: Date
    }

    static let api = "/api/admin/mailbox/pocztamaster"
    static let prefetch = 3
    static let undoSeconds: Double = 5
    static let maxReplyChars = 50_000

    var queue: [MailmasterItem] = []
    var cards: [String: CardState] = [:]
    /// Poprawki szkiców wpisane ręcznie (klucz maila → tekst).
    var edits: [String: String] = [:]
    var skipped = 0
    var provider = ""
    var done = 0
    var loading = false
    var regenerating = false
    var error: String?
    var pending: Pending?
    var lastSkipped: MailmasterItem?
    var toast: ToastMessage?

    @ObservationIgnored private weak var client: APIClient?
    @ObservationIgnored private var timer: Task<Void, Never>?

    func attach(_ api: APIClient) { client = api }

    var currentCard: MailmasterCard? {
        guard let key = queue.first?.key, case .loaded(let c) = cards[key] else { return nil }
        return c
    }

    var canSendCurrent: Bool {
        guard let item = queue.first, let card = currentCard, !regenerating else { return false }
        return !draft(item.key, card).trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && !card.recipient.isEmpty
    }

    func draft(_ key: String, _ card: MailmasterCard) -> String {
        edits[key] ?? card.replyDraft
    }

    func draftBinding(_ key: String, _ card: MailmasterCard) -> Binding<String> {
        Binding(get: { self.draft(key, card) }, set: { self.edits[key] = $0 })
    }

    // MARK: Sieć

    func reload() async {
        guard let client else { return }
        loading = true
        defer { loading = false }
        do {
            let q = MailmasterQueue(json: try checkOK(try await client.get(Self.api)))
            // Karta czekająca na „Cofnij” nie wraca do kolejki.
            queue = q.items.filter { $0.key != pending?.item.key }
            skipped = q.skipped
            provider = q.provider
            let keys = Set(queue.map(\.key))
            cards = cards.filter { keys.contains($0.key) }
            error = nil
        } catch is CancellationError {
        } catch {
            self.error = APIError.describe(error)
        }
        await prefetchCards()
    }

    func prefetchCards() async {
        await withTaskGroup(of: Void.self) { group in
            for item in queue.prefix(Self.prefetch) where cards[item.key] == nil {
                cards[item.key] = .loading
                group.addTask { await self.loadCard(item, force: false) }
            }
        }
    }

    func loadCard(_ item: MailmasterItem, force: Bool, extra: [String: JSON] = [:]) async {
        guard let client else { return }
        if force { cards[item.key] = .loading }
        var body: [String: JSON] = ["uid": .number(Double(item.uid)), "key": .string(item.key)]
        for (k, v) in extra { body[k] = v }
        do {
            let r = try checkOK(try await client.post("\(Self.api)/card", .object(body)))
            cards[item.key] = .loaded(MailmasterCard(json: r))
        } catch is CancellationError {
            cards[item.key] = nil
        } catch {
            cards[item.key] = .failed(APIError.describe(error))
        }
    }

    func regenerate(_ item: MailmasterItem, instruction: String?) async {
        guard let client else { return }
        regenerating = true
        defer { regenerating = false }
        var body: [String: JSON] = ["uid": .number(Double(item.uid)), "key": .string(item.key)]
        if let instruction { body["instruction"] = .string(instruction) } else { body["regenerate"] = true }
        do {
            let r = try checkOK(try await client.post("\(Self.api)/card", .object(body)))
            cards[item.key] = .loaded(MailmasterCard(json: r))
            edits[item.key] = nil
        } catch {
            toast = ToastMessage(text: "AI: \(APIError.describe(error))", isError: true)
        }
    }

    // MARK: Akcje z odliczaniem

    /// Karta znika, akcja czeka 5 s na „Cofnij”.
    func act(_ kind: Kind) {
        guard let item = queue.first, !regenerating else { return }
        var text = ""
        var to = ""
        if kind == .send {
            guard let card = currentCard else { return }
            to = card.recipient
            text = draft(item.key, card)
            if text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                toast = ToastMessage(text: "Szkic odpowiedzi jest pusty — dopisz treść albo pomiń.", isError: true)
                return
            }
            if text.count > Self.maxReplyChars {
                toast = ToastMessage(text: "Odpowiedź jest za długa (limit 50 000 znaków).", isError: true)
                return
            }
        }
        flushPending()
        queue.removeFirst()
        withAnimation(.snappy) {
            pending = Pending(kind: kind, item: item, text: text, to: to, deadline: Date().addingTimeInterval(Self.undoSeconds))
        }
        timer?.cancel()
        timer = Task { [weak self] in
            try? await Task.sleep(for: .seconds(Self.undoSeconds))
            guard !Task.isCancelled else { return }
            self?.flushPending()
        }
        Task { await prefetchCards() }
    }

    /// „Cofnij” w trakcie odliczania: karta wraca na wierzch (z poprawkami szkicu).
    func undoPending() {
        guard let p = pending else { return }
        timer?.cancel()
        withAnimation(.snappy) { pending = nil }
        if p.kind == .send { edits[p.item.key] = p.text }
        queue.removeAll { $0.key == p.item.key }
        queue.insert(p.item, at: 0)
    }

    /// Akcja idzie do serwera od razu (koniec odliczania, kolejna akcja, wyjście z ekranu).
    func flushPending() {
        guard let p = pending else { return }
        timer?.cancel()
        withAnimation(.snappy) { pending = nil }
        Task { await commit(p) }
    }

    private func commit(_ p: Pending) async {
        guard let client else { return }
        let subject = p.item.subject
        do {
            switch p.kind {
            case .send:
                let r = try checkOK(try await client.post("\(Self.api)/send", [
                    "uid": .number(Double(p.item.uid)), "key": .string(p.item.key), "text": .string(p.text),
                ]))
                done += 1
                edits[p.item.key] = nil
                cards[p.item.key] = nil
                toast = ToastMessage(text: "Wysłano do \(r["to"].string ?? p.to)")
            case .skip:
                _ = try checkOK(try await client.post("\(Self.api)/skip", [
                    "uid": .number(Double(p.item.uid)), "key": .string(p.item.key), "subject": .string(subject),
                    "fromAddress": .string(p.item.from?.address ?? ""),
                ]))
                done += 1
                skipped += 1
                cards[p.item.key] = nil
                lastSkipped = p.item
            }
        } catch {
            // Nie udało się — karta wraca na wierzch.
            queue.removeAll { $0.key == p.item.key }
            queue.insert(p.item, at: 0)
            if p.kind == .send { edits[p.item.key] = p.text }
            let what = p.kind == .send ? "Nie wysłano" : "Nie udało się pominąć"
            toast = ToastMessage(text: "\(what) „\(subject)”: \(APIError.describe(error))", isError: true)
        }
    }

    /// Cofnięcie ostatniego pominięcia, które już poszło do serwera.
    func undoLastSkip() async {
        guard let client, let item = lastSkipped else { return }
        do {
            _ = try checkOK(try await client.post("\(Self.api)/skip", [
                "uid": .number(Double(item.uid)), "key": .string(item.key), "subject": .string(item.subject),
                "fromAddress": .string(item.from?.address ?? ""), "undo": true,
            ]))
            lastSkipped = nil
            done = max(0, done - 1)
            skipped = max(0, skipped - 1)
            queue.removeAll { $0.key == item.key }
            queue.insert(item, at: 0)
            await prefetchCards()
        } catch {
            toast = ToastMessage(text: "Nie udało się cofnąć: \(APIError.describe(error))", isError: true)
        }
    }
}
