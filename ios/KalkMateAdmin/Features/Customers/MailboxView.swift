import SwiftUI

/// Poczta (kontakt@kalkmate.pl, IMAP przez API admina): foldery, lista wiadomości z wyszukiwaniem,
/// nowa wiadomość. Odpowiednik `pages-mail/src/mailbox.rs`.
/// API: `GET /api/admin/mailbox?folder=&limit=`.
struct MailboxView: View {
    @Environment(APIClient.self) private var api

    @State private var folder: MailFolder = .inbox
    @State private var messages: [MailSummary] = []
    @State private var total = 0
    @State private var query = ""
    @State private var onlyUnread = false
    @State private var loading = false
    @State private var loadedOnce = false
    @State private var error: String?
    @State private var generation = 0
    @State private var loadedFolder: MailFolder?
    @State private var composing = false
    @State private var toast: ToastMessage?
    /// Tryb demo `-demoScreen mailbox-wiadomosc`: od razu otwarta wiadomość.
    @State private var demoMessage: MailSummary?

    private var filtered: [MailSummary] {
        let q = query.trimmingCharacters(in: .whitespaces).lowercased()
        return messages.filter { m in
            if onlyUnread && m.seen { return false }
            guard !q.isEmpty else { return true }
            let who = folder == .sent ? m.to.map(\.full).joined(separator: " ") : (m.from?.full ?? "")
            return m.subject.lowercased().contains(q) || who.lowercased().contains(q)
        }
    }

    private var unreadCount: Int { messages.filter { !$0.seen }.count }

    var body: some View {
        List {
            Section {
                folderChips
                    .listRowInsets(EdgeInsets())
                    .listRowBackground(Color.clear)
            }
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
                            query.isEmpty ? "Pusto" : "Nic nie znaleziono",
                            systemImage: query.isEmpty ? folder.symbol : "magnifyingglass",
                            description: Text(query.isEmpty ? "W folderze „\(folder.label)” nie ma wiadomości." : "Spróbuj innego tematu lub nadawcy.")
                        )
                    }
                }
                ForEach(filtered) { m in
                    NavigationLink {
                        MailMessageView(uid: m.uid, folder: folder) {
                            markSeen(m.uid)
                        } onReplied: {
                            markAnswered(m.uid)
                        }
                    } label: {
                        MailRow(message: m, outgoing: folder == .sent || folder == .drafts)
                    }
                }
            } header: {
                if loadedOnce {
                    Text(unreadCount > 0
                         ? "\(Fmt.int(total)) wiadomości · \(unreadCount) nieprzeczytanych"
                         : "\(Fmt.int(total)) wiadomości")
                }
            }
        }
        .navigationTitle("Poczta")
        .searchable(text: $query, prompt: "Temat lub nadawca")
        .refreshable { await load() }
        .task(id: folder) { await load() }
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button("Nowa wiadomość", systemImage: "square.and.pencil") { composing = true }
            }
            ToolbarItem(placement: .secondaryAction) {
                Toggle("Tylko nieprzeczytane", isOn: $onlyUnread)
            }
        }
        .sheet(isPresented: $composing) {
            MailComposerView(mode: .new, to: "", subject: "") {
                toast = ToastMessage(text: "Wysłano wiadomość")
            }
        }
        .navigationDestination(item: $demoMessage) { m in
            MailMessageView(uid: m.uid, folder: .inbox)
        }
        .toast($toast)
    }

    private var folderChips: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(MailFolder.allCases) { f in
                    let selected = f == folder
                    Button {
                        folder = f
                    } label: {
                        Label(f.label, systemImage: f.symbol)
                            .font(.subheadline.weight(selected ? .semibold : .regular))
                            .padding(.horizontal, 12)
                            .padding(.vertical, 7)
                            .background(selected ? Color.accentColor.opacity(0.22) : Color(.secondarySystemGroupedBackground),
                                        in: Capsule())
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(selected ? .isSelected : [])
                }
            }
            .padding(.vertical, 6)
        }
    }

    private func load() async {
        generation += 1
        let gen = generation
        loading = true
        defer { if gen == generation { loading = false } }
        if loadedFolder != folder {
            messages = []
            loadedFolder = folder
        }
        do {
            let r = try checkOK(try await api.get("/api/admin/mailbox?folder=\(enc(folder.rawValue))&limit=150"))
            guard gen == generation else { return }
            let list = MailListResponse(json: r)
            messages = list.messages
            total = list.total
            error = nil
        } catch is CancellationError {
        } catch {
            guard gen == generation else { return }
            messages = []
            self.error = APIError.describe(error)
        }
        if !loadedOnce, AdminSection.mailbox.demoSubscreen == "wiadomosc" {
            demoMessage = messages.first { $0.uid == 4809 } ?? messages.first
        }
        loadedOnce = true
    }

    private func markSeen(_ uid: Int) {
        if let i = messages.firstIndex(where: { $0.uid == uid }) { messages[i].seen = true }
    }

    private func markAnswered(_ uid: Int) {
        if let i = messages.firstIndex(where: { $0.uid == uid }) { messages[i].answered = true }
    }
}

struct MailRow: View {
    let message: MailSummary
    var outgoing = false

    private var who: String {
        if outgoing { return "Do: " + (message.to.first?.short ?? "—") }
        return message.from?.short ?? "(brak nadawcy)"
    }

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            Circle()
                .fill(message.seen ? Color.clear : Color.accentColor)
                .frame(width: 8, height: 8)
                .padding(.top, 6)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 3) {
                HStack(alignment: .firstTextBaseline) {
                    Text(who)
                        .font(.body.weight(message.seen ? .regular : .semibold))
                        .lineLimit(1)
                    Spacer()
                    Text(Fmt.relative(message.date)).font(.caption).foregroundStyle(.secondary)
                }
                HStack(spacing: 4) {
                    if message.answered {
                        Image(systemName: "arrowshape.turn.up.left.fill").font(.caption2).foregroundStyle(.green)
                            .accessibilityLabel("Odpowiedziano")
                    }
                    if message.flagged {
                        Image(systemName: "flag.fill").font(.caption2).foregroundStyle(.orange)
                            .accessibilityLabel("Oznaczona")
                    }
                    Text(message.subject)
                        .font(.subheadline)
                        .foregroundStyle(message.seen ? .secondary : .primary)
                        .lineLimit(2)
                }
            }
        }
        .padding(.vertical, 2)
        .accessibilityElement(children: .combine)
        .accessibilityHint(message.seen ? "" : "Nieprzeczytana")
    }
}
