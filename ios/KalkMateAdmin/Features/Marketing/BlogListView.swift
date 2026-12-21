import SwiftUI

/// Blog (SEO) — lista wpisów: filtr (wszystkie / szkice / opublikowane), wyszukiwarka,
/// nowy wpis, usuwanie (z potwierdzeniem). Edycja w `BlogEditorView`.
/// API: `GET /api/admin/blog?status=&q=`, `DELETE /api/admin/blog/{id}`.
struct BlogListView: View {
    enum Filter: String, CaseIterable, Identifiable {
        case all = "", draft, published
        var id: String { rawValue }
        var label: String {
            switch self {
            case .all: return "Wszystkie"
            case .draft: return "Szkice"
            case .published: return "Opublikowane"
            }
        }
    }

    @Environment(APIClient.self) private var api

    @State private var posts: [BlogPost] = []
    @State private var filter: Filter = .all
    @State private var query = ""
    @State private var loading = false
    @State private var loadedOnce = false
    @State private var error: String?
    @State private var toast: ToastMessage?
    @State private var pendingDelete: BlogPost?
    @State private var creating = AdminSection.blog.demoSubscreen == "nowy"

    var body: some View {
        List {
            Section {
                Picker("Filtr", selection: $filter) {
                    ForEach(Filter.allCases) { Text($0.label).tag($0) }
                }
                .pickerStyle(.segmented)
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
                if posts.isEmpty {
                    if loading || !loadedOnce {
                        HStack { Spacer(); ProgressView(); Spacer() }.padding()
                    } else if error == nil {
                        ContentUnavailableView(query.isEmpty ? "Brak wpisów" : "Nic nie znaleziono",
                                               systemImage: query.isEmpty ? "doc.richtext" : "magnifyingglass",
                                               description: Text(query.isEmpty ? "Dodaj pierwszy wpis przyciskiem +." : "Spróbuj innego tytułu."))
                    }
                }
                ForEach(posts) { post in
                    NavigationLink {
                        BlogEditorView(postId: post.id) { await load() }
                    } label: {
                        BlogPostRow(post: post)
                    }
                    .swipeActions(edge: .trailing) {
                        Button(role: .destructive) { pendingDelete = post } label: { Label("Usuń", systemImage: "trash") }
                    }
                    .contextMenu {
                        if let url = publicURL(post) {
                            Link(destination: url) { Label("Otwórz na stronie", systemImage: "safari") }
                        }
                        Button(role: .destructive) { pendingDelete = post } label: { Label("Usuń", systemImage: "trash") }
                    }
                }
            } footer: {
                if !posts.isEmpty {
                    Text("\(Fmt.plural(posts.count, "wpis", "wpisy", "wpisów")) · zaplanowane = opublikowane z datą w przyszłości")
                }
            }
        }
        .navigationTitle("Blog")
        .searchable(text: $query, prompt: "Szukaj w tytułach")
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button { creating = true } label: { Label("Nowy wpis", systemImage: "square.and.pencil") }
            }
        }
        .navigationDestination(isPresented: $creating) {
            BlogEditorView(postId: nil) { await load() }
        }
        .refreshable { await load() }
        .task(id: "\(filter.rawValue)|\(query)") {
            if loadedOnce && !query.isEmpty {
                try? await Task.sleep(for: .milliseconds(350))
                if Task.isCancelled { return }
            }
            await load()
        }
        .confirmationDialog("Usunąć wpis?", isPresented: Binding(get: { pendingDelete != nil }, set: { if !$0 { pendingDelete = nil } }),
                            titleVisibility: .visible, presenting: pendingDelete) { post in
            Button("Usuń wpis", role: .destructive) { Task { await delete(post) } }
        } message: { post in
            Text("„\(post.title)” zostanie usunięty na stałe razem z treścią. Tej operacji nie można cofnąć.")
        }
        .toast($toast)
    }

    private func publicURL(_ post: BlogPost) -> URL? {
        guard post.isPublished, !post.slug.isEmpty else { return nil }
        return api.url("/blog/\(enc(post.slug))")
    }

    private func load() async {
        loading = true
        defer { loading = false }
        var path = "/api/admin/blog"
        var params: [String] = []
        if filter != .all { params.append("status=\(filter.rawValue)") }
        let q = query.trimmingCharacters(in: .whitespaces)
        if !q.isEmpty { params.append("q=\(enc(q))") }
        if !params.isEmpty { path += "?" + params.joined(separator: "&") }
        do {
            posts = try await api.get(path, as: BlogListResponse.self).posts
            error = nil
        } catch is CancellationError {
        } catch {
            self.error = APIError.describe(error)
        }
        loadedOnce = true
    }

    private func delete(_ post: BlogPost) async {
        let ok = await mkRun($toast, success: "Usunięto wpis") {
            _ = try await api.delete("/api/admin/blog/\(enc(post.id))")
        }
        if ok { posts.removeAll { $0.id == post.id } }
    }
}

struct BlogPostRow: View {
    let post: BlogPost

    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(post.title.isEmpty ? "(bez tytułu)" : post.title).font(.body.weight(.semibold)).lineLimit(2)
            Text("/blog/\(post.slug)").font(.caption.monospaced()).foregroundStyle(.secondary).lineLimit(1)
            // Odznaka, liczba słów i data zawsze w całości; tagi zajmują resztę miejsca i skracają się
            // (idealna szerokość 0 — nie wpływają na wybór układu). Przy dużym Dynamic Type — zawijanie.
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 6) {
                    badge
                    words
                    tags.frame(minWidth: 0, idealWidth: 0, maxWidth: .infinity, alignment: .leading)
                    date
                }
                FlowLayout(spacing: 6) {
                    badge
                    words
                    date
                }
            }
        }
        .padding(.vertical, 2)
        .accessibilityElement(children: .combine)
    }

    private var badge: some View {
        StatusBadge(text: post.statusBadge.0, tone: post.statusBadge.1).fixedSize()
    }

    private var words: some View {
        Text("\(Fmt.int(post.wordCount))\(Fmt.nbsp)słów").font(.caption2).foregroundStyle(.secondary).fixedSize()
    }

    private var tags: some View {
        Text(post.tags.prefix(3).joined(separator: ", ")).font(.caption2).foregroundStyle(.secondary).lineLimit(1)
    }

    private var date: some View {
        Text(post.isPublished ? Fmt.date(post.publishedAt) : Fmt.relative(post.updatedAt))
            .font(.caption2).foregroundStyle(.secondary).fixedSize()
    }
}
