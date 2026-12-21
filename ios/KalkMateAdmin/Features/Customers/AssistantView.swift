import SwiftUI

/// Asystent AI — czat z bazą wiedzy KalkMate do pisania odpowiedzi na maile spoza Poczty
/// (np. z prywatnej skrzynki, Allegro, Messengera). Odpowiednik `pages-extra/src/assistant.rs`.
/// Serwer niczego nie wysyła — dociąga dane (zamówienie, konto, kalkulator) i pyta model.
/// API: `POST /api/admin/assistant` `{messages:[{role,content}]}` → `{ok, reply, lookups}`.
/// Historia (ostatnie 40 wiadomości) zostaje na telefonie.
struct AssistantView: View {
    @Environment(APIClient.self) private var api

    struct Message: Identifiable, Hashable, Codable {
        var id = UUID()
        var role: String
        var content: String
        var lookups: [AssistantLookup] = []
        var error = false
        var isUser: Bool { role == "user" }
    }

    static let historyKey = "assistantHistory"
    static let keep = 40
    static let starters: [(String, String)] = [
        ("Odpisz na maila", "Napisz odpowiedź na tego maila:\n\n"),
        ("Status zamówienia", "Co się dzieje z zamówieniem "),
        ("Wysyłka za granicę", "Ile kosztuje i ile trwa wysyłka do Niemiec?"),
        ("Tokeny", "Jak działają tokeny i ile kosztuje doładowanie?"),
    ]

    @State private var messages: [Message] = []
    @State private var input = ""
    @State private var sending = false
    @State private var confirmClear = false
    @State private var composeDraft: String?
    @State private var toast: ToastMessage?
    @FocusState private var inputFocused: Bool

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 12) {
                    if messages.isEmpty { intro }
                    ForEach(messages) { m in
                        bubble(m).id(m.id)
                    }
                    if sending {
                        HStack(spacing: 8) {
                            ProgressView()
                            Text("Asystent sprawdza bazę i pisze…").font(.callout).foregroundStyle(.secondary)
                        }
                        .id("typing")
                    }
                }
                .padding()
            }
            .scrollDismissesKeyboard(.interactively)
            .onChange(of: messages.count) { _, _ in
                if let id = messages.last?.id {
                    withAnimation { proxy.scrollTo(id, anchor: .bottom) }
                }
            }
            .onChange(of: sending) { _, s in
                if s { withAnimation { proxy.scrollTo("typing", anchor: .bottom) } }
            }
        }
        .background(Color(.systemGroupedBackground))
        .safeAreaInset(edge: .bottom) { inputBar }
        .navigationTitle("Asystent AI")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button("Wyczyść", systemImage: "trash") { confirmClear = true }
                    .disabled(messages.isEmpty || sending)
            }
        }
        .confirmationDialog("Wyczyścić rozmowę?", isPresented: $confirmClear, titleVisibility: .visible) {
            Button("Wyczyść", role: .destructive) {
                messages = []
                save()
            }
            Button("Anuluj", role: .cancel) {}
        }
        .sheet(item: Binding(get: { composeDraft.map { DraftRef(text: $0) } }, set: { composeDraft = $0?.text })) { d in
            MailComposerView(mode: .new, to: "", subject: "", text: d.text) {
                toast = ToastMessage(text: "Wysłano wiadomość")
            }
        }
        .onAppear(perform: restore)
        .toast($toast)
    }

    private struct DraftRef: Identifiable {
        let text: String
        var id: String { text }
    }

    private var intro: some View {
        VStack(alignment: .leading, spacing: 10) {
            Label("Wklej maila klienta albo zadaj pytanie", systemImage: "sparkles").font(.headline)
            Text("Asystent zna ofertę, regulamin i FAQ, a numery zamówień, e-maile i ID kalkulatorów z wiadomości sam sprawdzi w bazie. Niczego nie wysyła — gotową odpowiedź skopiuj albo wyślij z Poczty.")
                .font(.callout)
                .foregroundStyle(.secondary)
            FlowButtons(items: Self.starters.map(\.0)) { i in
                input = Self.starters[i].1
                inputFocused = true
            }
        }
        .padding(14)
        .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
    }

    @ViewBuilder
    private func bubble(_ m: Message) -> some View {
        if m.isUser {
            HStack {
                Spacer(minLength: 40)
                Text(m.content)
                    .textSelection(.enabled)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 8)
                    .foregroundStyle(.white)
                    .background(Color.blue, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            }
        } else {
            let parts = AssistantReply.splitDraft(m.content)
            VStack(alignment: .leading, spacing: 8) {
                if !m.lookups.isEmpty {
                    FlowLayoutBadges(lookups: m.lookups)
                }
                if !parts.before.isEmpty {
                    Text(Self.rich(parts.before)).textSelection(.enabled)
                        .foregroundStyle(m.error ? Color.red : Color.primary)
                }
                if let draft = parts.draft {
                    VStack(alignment: .leading, spacing: 8) {
                        Text(draft).textSelection(.enabled)
                        HStack {
                            Button("Kopiuj odpowiedź", systemImage: "doc.on.doc") {
                                UIPasteboard.general.string = draft
                                toast = ToastMessage(text: "Skopiowano odpowiedź")
                            }
                            Button("Wyślij mailem", systemImage: "paperplane") { composeDraft = draft }
                        }
                        .buttonStyle(.bordered)
                        .controlSize(.small)
                    }
                    .padding(12)
                    .background(Color.accentColor.opacity(0.1), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                }
                if !parts.after.isEmpty {
                    Text(Self.rich(parts.after)).font(.callout).foregroundStyle(.secondary).textSelection(.enabled)
                }
                if parts.draft == nil && !m.error {
                    Button("Kopiuj", systemImage: "doc.on.doc") {
                        UIPasteboard.general.string = m.content
                        toast = ToastMessage(text: "Skopiowano")
                    }
                    .font(.caption)
                }
            }
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        }
    }

    private var inputBar: some View {
        HStack(alignment: .bottom, spacing: 8) {
            TextField("Wklej maila albo zapytaj…", text: $input, axis: .vertical)
                .lineLimit(1...8)
                .focused($inputFocused)
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
                .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            Button {
                Task { await send() }
            } label: {
                Image(systemName: "arrow.up.circle.fill").font(.system(size: 32))
            }
            .disabled(sending || input.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            .accessibilityLabel("Wyślij")
        }
        .padding(.horizontal)
        .padding(.vertical, 8)
        .background(.bar)
    }

    /// `**pogrubienia**` z odpowiedzi modelu (bez pełnego Markdown).
    static func rich(_ text: String) -> AttributedString {
        (try? AttributedString(markdown: text, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace)))
            ?? AttributedString(text)
    }

    // MARK: - Wysyłka i historia

    private func send() async {
        let text = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty, !sending else { return }
        input = ""
        messages.append(Message(role: "user", content: text))
        sending = true
        defer { sending = false }
        // Do modelu idą tylko udane wymiany (bez komunikatów o błędach).
        let history: [JSON] = messages.filter { !$0.error }.suffix(Self.keep).map {
            ["role": .string($0.role), "content": .string($0.content)]
        }
        do {
            let r = try checkOK(try await api.post("/api/admin/assistant", ["messages": .array(history)]))
            let reply = AssistantReply(json: r)
            messages.append(Message(role: "assistant", content: reply.reply.isEmpty ? "(pusta odpowiedź)" : reply.reply,
                                    lookups: reply.lookups))
        } catch {
            messages.append(Message(role: "assistant", content: APIError.describe(error), error: true))
        }
        save()
    }

    private func restore() {
        if DemoMode.isOn, messages.isEmpty, AdminSection.assistant.demoSubscreen == "rozmowa" {
            input = "Klient pyta, kiedy dostanie zamówienie KM-2026-1201 — napisz mu odpowiedź."
            Task { await send() }
            return
        }
        guard messages.isEmpty, !DemoMode.isOn,
              let data = UserDefaults.standard.data(forKey: Self.historyKey),
              let list = try? JSONDecoder().decode([Message].self, from: data) else { return }
        messages = list
    }

    private func save() {
        if DemoMode.isOn { return }
        let list = Array(messages.suffix(Self.keep))
        if let data = try? JSONEncoder().encode(list) {
            UserDefaults.standard.set(data, forKey: Self.historyKey)
        }
    }
}

/// Przyciski-podpowiedzi zawijane w wiersze.
private struct FlowButtons: View {
    let items: [String]
    var action: (Int) -> Void

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack { buttons }
            VStack(alignment: .leading) { buttons }
        }
    }

    private var buttons: some View {
        ForEach(Array(items.enumerated()), id: \.offset) { i, title in
            Button(title) { action(i) }
                .buttonStyle(.bordered)
                .controlSize(.small)
        }
    }
}

/// Odznaki tego, co asystent sprawdził w bazie.
private struct FlowLayoutBadges: View {
    let lookups: [AssistantLookup]

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                ForEach(lookups, id: \.self) { l in
                    StatusBadge(text: l.text, tone: l.tone)
                }
            }
        }
    }
}
