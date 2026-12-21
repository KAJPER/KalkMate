import SwiftUI

/// Czat klientów — rozmowy klientów z asystentem AI na stronie (SupportWidget).
/// Odpowiednik `pages-extra/src/support.rs`. Lista odświeżana co 30 s; otwarcie rozmowy
/// oznacza ją jako przeczytaną (serwer); usuwanie z potwierdzeniem; odpowiedź admina mailem.
/// API: `GET /api/admin/support`, `GET|DELETE /api/admin/support/{id}`.
struct SupportChatsView: View {
    @Environment(APIClient.self) private var api

    @State private var chats: [SupportChat] = []
    @State private var query = ""
    @State private var onlyUnread = false
    @State private var loading = false
    @State private var loadedOnce = false
    @State private var error: String?
    @State private var toDelete: SupportChat?
    @State private var opened: SupportChatRef?
    @State private var toast: ToastMessage?
    @State private var deepLink = SupportDeepLink.shared

    private var filtered: [SupportChat] {
        let q = query.trimmingCharacters(in: .whitespaces).lowercased()
        return chats.filter { c in
            if onlyUnread && !c.isUnread { return false }
            guard !q.isEmpty else { return true }
            return c.email.lowercased().contains(q) || c.lastMessage.lowercased().contains(q) || c.firstPage.lowercased().contains(q)
        }
    }

    private var unread: Int { chats.filter(\.isUnread).count }

    var body: some View {
        List {
            if let error {
                Section {
                    ErrorBanner(message: error) { Task { await load() } }
                        .listRowInsets(EdgeInsets())
                        .listRowBackground(Color.clear)
                }
            }
            Section {
                if filtered.isEmpty {
                    if loading || !loadedOnce {
                        HStack { Spacer(); ProgressView(); Spacer() }.padding()
                    } else if error == nil {
                        ContentUnavailableView(
                            query.isEmpty ? "Brak rozmów" : "Nic nie znaleziono",
                            systemImage: query.isEmpty ? "bubble.left.and.bubble.right" : "magnifyingglass",
                            description: Text(query.isEmpty ? "Klienci jeszcze nie pisali do asystenta na stronie." : "Zmień frazę wyszukiwania.")
                        )
                    }
                }
                ForEach(filtered) { chat in
                    Button {
                        opened = SupportChatRef(id: chat.id)
                    } label: {
                        SupportChatRow(chat: chat)
                    }
                    .buttonStyle(.plain)
                    .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                        Button("Usuń", systemImage: "trash", role: .destructive) { toDelete = chat }
                    }
                    .swipeActions(edge: .leading) {
                        if chat.isUnread {
                            Button("Przeczytane", systemImage: "envelope.open") { Task { await markRead(chat) } }
                                .tint(.blue)
                        }
                    }
                }
            } header: {
                if loadedOnce {
                    Text(unread > 0 ? "\(chats.count) rozmów · \(unread) nieprzeczytanych" : "\(chats.count) rozmów")
                }
            }
        }
        .navigationTitle("Czat klientów")
        .searchable(text: $query, prompt: "E-mail, treść, strona")
        .refreshable { await load() }
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Menu {
                    Toggle("Tylko nieprzeczytane", isOn: $onlyUnread)
                    if unread > 0 {
                        Button("Oznacz wszystkie jako przeczytane", systemImage: "envelope.open") {
                            Task { await markAllRead() }
                        }
                    }
                } label: {
                    Image(systemName: onlyUnread ? "line.3.horizontal.decrease.circle.fill" : "line.3.horizontal.decrease.circle")
                }
                .accessibilityLabel("Filtr")
            }
        }
        .task {
            // Lista odświeżana co 30 s, póki ekran jest widoczny (jak w desktopie).
            while !Task.isCancelled {
                await load()
                try? await Task.sleep(for: .seconds(30))
            }
        }
        .navigationDestination(item: $opened) { ref in
            SupportChatView(chatId: ref.id) { chat in
                if let i = chats.firstIndex(where: { $0.id == chat.id }) {
                    chats[i].adminReadAt = chats[i].adminReadAt ?? Date()
                }
            } onDeleted: { id in
                chats.removeAll { $0.id == id }
                toast = ToastMessage(text: "Rozmowa usunięta")
            }
        }
        .onAppear { openDeepLink() }
        .onChange(of: deepLink.pendingChatId) { _, _ in openDeepLink() }
        .confirmationDialog("Usunąć rozmowę?", isPresented: Binding(get: { toDelete != nil }, set: { if !$0 { toDelete = nil } }),
                            titleVisibility: .visible, presenting: toDelete) { chat in
            Button("Usuń", role: .destructive) { Task { await delete(chat) } }
            Button("Anuluj", role: .cancel) {}
        } message: { chat in
            Text("Rozmowa z \(chat.title) i przebieg wizyty zostaną trwale usunięte.")
        }
        .toast($toast)
    }

    private func openDeepLink() {
        if let id = deepLink.take() { opened = SupportChatRef(id: id) }
    }

    private func load() async {
        loading = true
        defer { loading = false }
        do {
            let r = try checkOK(try await api.get("/api/admin/support"))
            chats = SupportChatList(json: r).chats
            error = nil
        } catch is CancellationError {
        } catch {
            self.error = APIError.describe(error)
        }
        if !loadedOnce, AdminSection.support.demoSubscreen == "rozmowa", let first = chats.first {
            opened = SupportChatRef(id: first.id)
        }
        loadedOnce = true
    }

    /// Serwer oznacza rozmowę jako przeczytaną przy jej pobraniu.
    private func markRead(_ chat: SupportChat) async {
        do {
            _ = try checkOK(try await api.get("/api/admin/support/\(enc(chat.id))"))
            if let i = chats.firstIndex(where: { $0.id == chat.id }) { chats[i].adminReadAt = Date() }
        } catch {
            toast = ToastMessage(text: APIError.describe(error), isError: true)
        }
    }

    private func markAllRead() async {
        for chat in chats where chat.isUnread {
            await markRead(chat)
        }
    }

    private func delete(_ chat: SupportChat) async {
        do {
            _ = try checkOK(try await api.delete("/api/admin/support/\(enc(chat.id))"))
            chats.removeAll { $0.id == chat.id }
            toast = ToastMessage(text: "Rozmowa usunięta")
        } catch {
            toast = ToastMessage(text: "Nie udało się usunąć: \(APIError.describe(error))", isError: true)
        }
    }
}

struct SupportChatRef: Identifiable, Hashable {
    let id: String
}

struct SupportChatRow: View {
    let chat: SupportChat

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            Circle()
                .fill(chat.isUnread ? Color.accentColor : Color.clear)
                .frame(width: 8, height: 8)
                .padding(.top, 6)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 3) {
                HStack(alignment: .firstTextBaseline) {
                    Text(chat.title)
                        .font(.body.weight(chat.isUnread ? .semibold : .regular))
                        .foregroundStyle(chat.email.isEmpty ? .secondary : .primary)
                        .lineLimit(1)
                    Spacer()
                    Text(Fmt.relative(chat.lastMessageAt)).font(.caption).foregroundStyle(.secondary)
                }
                Text(chat.lastMessage.isEmpty ? "—" : chat.lastMessage)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .lineLimit(2)
                HStack(spacing: 6) {
                    StatusBadge(text: Fmt.plural(chat.userMessages, "wiadomość", "wiadomości", "wiadomości"), tone: .neutral)
                    if !chat.lang.isEmpty { StatusBadge(text: chat.lang.uppercased(), tone: .info) }
                    if !chat.firstPage.isEmpty {
                        Text(chat.firstPage).font(.caption2.monospaced()).foregroundStyle(.secondary).lineLimit(1)
                    }
                }
            }
        }
        .contentShape(Rectangle())
        .padding(.vertical, 2)
        .accessibilityElement(children: .combine)
        .accessibilityHint(chat.isUnread ? "Nieprzeczytana" : "")
    }
}

/// Jedna rozmowa: wiadomości klienta i asystenta, przebieg wizyty, odpowiedź admina mailem.
struct SupportChatView: View {
    @Environment(APIClient.self) private var api
    @Environment(\.dismiss) private var dismiss

    let chatId: String
    var onRead: (SupportChat) -> Void = { _ in }
    var onDeleted: (String) -> Void = { _ in }

    @State private var detail: SupportChatDetail?
    @State private var error: String?
    @State private var replying = false
    @State private var confirmDelete = false
    @State private var toast: ToastMessage?

    var body: some View {
        Group {
            if let d = detail {
                content(d)
            } else if let error {
                ContentUnavailableView {
                    Label("Nie udało się otworzyć", systemImage: "bubble.left.and.exclamationmark.bubble.right")
                } description: {
                    Text(error)
                } actions: {
                    Button("Ponów") { Task { await load() } }.buttonStyle(.bordered)
                }
            } else {
                ProgressView()
            }
        }
        .navigationTitle(detail?.chat.title ?? "Rozmowa")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Menu {
                    if let email = detail?.chat.email, !email.isEmpty {
                        Button("Odpowiedz mailem", systemImage: "envelope") { replying = true }
                        Button("Kopiuj e-mail", systemImage: "doc.on.doc") { UIPasteboard.general.string = email }
                    }
                    if let t = detail?.transcript, !t.isEmpty {
                        Button("Kopiuj rozmowę", systemImage: "text.bubble") { UIPasteboard.general.string = t }
                    }
                    Button("Usuń rozmowę", systemImage: "trash", role: .destructive) { confirmDelete = true }
                } label: {
                    Image(systemName: "ellipsis.circle")
                }
                .accessibilityLabel("Akcje")
            }
        }
        .sheet(isPresented: $replying) {
            if let d = detail {
                MailComposerView(mode: .new, to: d.chat.email,
                                 subject: "Odpowiedź na pytanie z czatu KalkMate",
                                 aiContext: d.transcript) {
                    toast = ToastMessage(text: "Wysłano odpowiedź do \(d.chat.email)")
                }
            }
        }
        .confirmationDialog("Usunąć rozmowę?", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("Usuń", role: .destructive) { Task { await delete() } }
            Button("Anuluj", role: .cancel) {}
        } message: {
            Text("Rozmowa i przebieg wizyty zostaną trwale usunięte.")
        }
        .toast($toast)
    }

    @ViewBuilder
    private func content(_ d: SupportChatDetail) -> some View {
        List {
            Section {
                ForEach(d.messages) { m in
                    SupportBubble(message: m)
                        .listRowSeparator(.hidden)
                        .listRowBackground(Color.clear)
                }
                if d.messages.isEmpty {
                    Text("Brak wiadomości").foregroundStyle(.secondary)
                }
            } header: {
                Text("Rozmowa (\(d.messages.count))")
            } footer: {
                if !d.chat.email.isEmpty {
                    Button {
                        replying = true
                    } label: {
                        Label("Odpowiedz klientowi mailem", systemImage: "envelope")
                    }
                    .font(.footnote)
                    .textCase(nil)
                    .padding(.top, 4)
                } else {
                    Text("Klient nie podał e-maila — odpowiedzieć można tylko przez asystenta na stronie.")
                }
            }

            Section("Klient") {
                InfoRow(label: "E-mail", value: d.chat.email, copyable: true)
                InfoRow(label: "Język", value: d.chat.lang.uppercased())
                InfoRow(label: "Początek", value: Fmt.dateTime(d.chat.createdAt))
                InfoRow(label: "Pierwsza strona", value: d.chat.firstPage, monospaced: true)
                LabeledContent("Zgoda na śledzenie", value: d.chat.trackingConsent ? "Tak" : "Nie")
                if !d.userAgent.isEmpty {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Przeglądarka").font(.caption).foregroundStyle(.secondary)
                        Text(d.userAgent).font(.caption2.monospaced()).textSelection(.enabled)
                    }
                }
            }

            if !d.journey.isEmpty {
                Section("Przebieg wizyty (\(d.journey.count))") {
                    ForEach(Array(d.journey.enumerated()), id: \.offset) { _, e in
                        HStack(alignment: .firstTextBaseline) {
                            Text(e.time.map { Fmt.shortDateTime($0) } ?? "—")
                                .font(.caption.monospacedDigit())
                                .foregroundStyle(.secondary)
                                .frame(width: 80, alignment: .leading)
                            Image(systemName: e.kind == "section" ? "rectangle.split.1x2" : "doc")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                            Text(e.kind == "section" && !e.section.isEmpty ? "\(e.path) § \(e.section)" : e.path)
                                .font(.caption.monospaced())
                                .lineLimit(2)
                        }
                    }
                }
            }
        }
        .refreshable { await load() }
    }

    private func load() async {
        do {
            let r = try checkOK(try await api.get("/api/admin/support/\(enc(chatId))"))
            let d = SupportChatDetail(json: r)
            detail = d
            error = nil
            onRead(d.chat)
        } catch is CancellationError {
        } catch {
            if detail == nil { self.error = APIError.describe(error) }
        }
    }

    private func delete() async {
        do {
            _ = try checkOK(try await api.delete("/api/admin/support/\(enc(chatId))"))
            onDeleted(chatId)
            dismiss()
        } catch {
            toast = ToastMessage(text: "Nie udało się usunąć: \(APIError.describe(error))", isError: true)
        }
    }
}

struct SupportBubble: View {
    let message: SupportMessage

    var body: some View {
        HStack {
            if !message.isCustomer { Spacer(minLength: 40) }
            VStack(alignment: message.isCustomer ? .leading : .trailing, spacing: 3) {
                Text(message.content)
                    .textSelection(.enabled)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 8)
                    .foregroundStyle(message.isCustomer ? Color.primary : Color.white)
                    .background(message.isCustomer ? Color(.secondarySystemGroupedBackground) : Color.blue,
                                in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                HStack(spacing: 4) {
                    Text(message.isCustomer ? "Klient" : "Asystent AI")
                    Text("· \(Fmt.shortDateTime(message.createdAt))")
                    if !message.page.isEmpty { Text("· \(message.page)").lineLimit(1) }
                }
                .font(.caption2)
                .foregroundStyle(.secondary)
            }
            if message.isCustomer { Spacer(minLength: 40) }
        }
        .accessibilityElement(children: .combine)
    }
}
