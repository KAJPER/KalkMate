import KMProto
import SwiftUI

// dane tylko w pamięci, nic nie trafia na dysk telefonu
struct NotebookView: View {
    @Environment(AppModel.self) private var model
    enum Segment: Hashable { case history, notes, tests }
    @State private var segment: Segment = .history

    var body: some View {
        VStack(spacing: 0) {
            Picker("Sekcja", selection: $segment) {
                Text("Historia").tag(Segment.history)
                Text("Notatki").tag(Segment.notes)
                Text("Sprawdziany").tag(Segment.tests)
            }
            .pickerStyle(.segmented)
            .frame(maxWidth: 640)
            .padding(.horizontal, 16)
            .padding(.vertical, 8)
            if !model.isReady {
                ContentUnavailableView("Brak połączenia", systemImage: "antenna.radiowaves.left.and.right.slash",
                                       description: Text("Połącz się z kalkulatorem, aby zobaczyć zeszyt."))
                    .frame(maxHeight: .infinity)
            } else if model.locked {
                ContentUnavailableView {
                    Label("Kalkulator zablokowany", systemImage: "lock")
                } description: {
                    Text("Odblokuj kodem AI, aby zobaczyć historię i notatki.")
                } actions: {
                    Button("Odblokuj") { model.showUnlock = true }.buttonStyle(.kmPrimary).frame(maxWidth: 240)
                }
                .frame(maxHeight: .infinity)
            } else {
                switch segment {
                case .history: HistoryList()
                case .notes: NotesList()
                case .tests: TestsList()
                }
            }
        }
        .background(Color.kmBackground.ignoresSafeArea())
        .navigationTitle("Zeszyt")
        .navigationBarTitleDisplayMode(.inline)
        .onAppear {
            if model.demoScreen == "notatki" { segment = .notes }
            if model.demoScreen == "sprawdziany" { segment = .tests }
        }
    }
}

private struct HistoryList: View {
    @Environment(AppModel.self) private var model
    @State private var items: [HistoryItem] = []
    @State private var loading = true
    @State private var error: String?

    var body: some View {
        List {
            if let error { Section { ErrorBanner(message: error) { Task { await load() } } }.listRowBackground(Color.clear) }
            Section {
                if loading { LoadingRow() }
                ForEach(items) { h in
                    NavigationLink(value: Route.history(h.idx)) {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(h.q == "[Zdjecie]" ? L("Zadanie ze zdjęcia") : h.q.mathPreview)
                                .lineLimit(2)
                            HStack(spacing: 6) {
                                if h.q == "[Zdjecie]" { Image(systemName: "camera").accessibilityHidden(true) }
                                Text(h.idx == 0 ? L("Najnowsze") : L("%d. od końca", h.idx + 1))
                            }
                            .font(.caption)
                            .foregroundStyle(Color.kmMuted)
                        }
                        .padding(.vertical, 2)
                    }
                }
                if !loading && items.isEmpty && error == nil {
                    Text("Historia jest pusta.").foregroundStyle(Color.kmMuted)
                }
            } footer: { KMFooter {
                Text("Kalkulator przechowuje 5 ostatnich rozwiązań.")
            }}
            .kmRow()
        }
        .kmList()
        .task(id: model.canUse) { if model.canUse { await load() } }
        .refreshable { await load() }
    }

    private func load() async {
        do {
            items = try await model.run { try await $0.call(HistoryListResponse.self, "hist.list") }.items
            error = nil
        } catch { self.error = ErrorText.describe(error) }
        loading = false
    }
}

struct HistoryDetailView: View {
    @Environment(AppModel.self) private var model
    let idx: Int
    @State private var entry: HistoryEntry?
    // to samo zadanie na koncie, bo kalkulator nie trzyma zdjęć
    @State private var solve: AccountSolve?
    @State private var progress: Double = 0
    @State private var error: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                if let error { ErrorBanner(message: error) { Task { await load() } } }
                if let e = entry {
                    VStack(alignment: .leading, spacing: 8) {
                        Eyebrow(text: L("Zadanie"))
                        if e.q == "[Zdjecie]" {
                            if let photo = solve?.photo {
                                TaskPhoto(file: photo)
                            } else {
                                Label("Zadanie ze zdjęcia", systemImage: "camera")
                                if !model.account.isSignedIn {
                                    Text("Zaloguj się na konto, aby zobaczyć zdjęcie.")
                                        .font(.footnote).foregroundStyle(Color.kmMuted)
                                }
                            }
                        } else {
                            MathText(source: e.q, font: .headline)
                        }
                    }
                    .kmCard()
                    VStack(alignment: .leading, spacing: 8) {
                        Eyebrow(text: L("Rozwiązanie"))
                        SolutionText(source: e.a, figures: solve?.figures ?? [])
                    }
                    .kmCard()
                } else if error == nil {
                    VStack(spacing: 10) {
                        KMProgress(value: progress)
                        Text("Pobieranie z kalkulatora…").font(.footnote).foregroundStyle(Color.kmMuted)
                    }
                    .padding(.top, 40)
                }
            }
            .padding(16)
        }
        .kmReadable()
        .background(Color.kmBackground.ignoresSafeArea())
        .navigationTitle("Rozwiązanie")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if let e = entry {
                ShareLink(item: Solution.plainText(e.a).mathPreview) { Image(systemName: "square.and.arrow.up") }
                    .accessibilityLabel(L("Udostępnij"))
            }
        }
        .task(id: model.canUse) { if model.canUse { await load() } }
        .task(id: entry?.a) {
            guard let e = entry, let dev = model.hello?.dev else { return }
            solve = await model.account.solve(deviceId: dev, answer: e.a)
        }
    }

    private func load() async {
        do {
            let data = try await model.run {
                try await $0.fetchBlob("hist.get", ["idx": .num(idx), "img": .bool(true)]) { got, total in
                    Task { @MainActor in progress = Double(got) / Double(max(1, total)) }
                }
            }
            entry = try JSONDecoder().decode(HistoryEntry.self, from: data)
            error = nil
        } catch { self.error = ErrorText.describe(error) }
    }
}

private struct TestsList: View {
    @Environment(AppModel.self) private var model
    @State private var items: [TestItem] = []
    @State private var loading = true
    @State private var syncing = false
    @State private var error: String?

    var body: some View {
        List {
            if let error { Section { ErrorBanner(message: error) }.listRowBackground(Color.clear) }
            Section {
                if loading { LoadingRow() }
                ForEach(items) { t in
                    NavigationLink(value: Route.test(t.idx)) {
                        Label { Text(verbatim: t.t) } icon: { Image(systemName: "doc.text").foregroundStyle(Color.kmLime) }
                    }
                }
                if !loading && items.isEmpty { Text("Brak sprawdzianów.").foregroundStyle(Color.kmMuted) }
            } footer: { KMFooter {
                Text("Sprawdziany dodaje nauczyciel lub rodzic w panelu kalkmate.pl.")
            }}
            .kmRow()
        }
        .kmList()
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button { Task { await sync() } } label: {
                    if syncing { ProgressView().tint(.kmLime) } else { Image(systemName: "arrow.triangle.2.circlepath") }
                }
                .accessibilityLabel(L("Synchronizuj z serwerem"))
            }
        }
        .task(id: model.canUse) { if model.canUse { await load() } }
    }

    private func load() async {
        do {
            items = try await model.run { try await $0.call(TestsListResponse.self, "tests.list") }.tests
            error = nil
        } catch { self.error = ErrorText.describe(error) }
        loading = false
    }

    private func sync() async {
        syncing = true
        defer { syncing = false }
        do {
            _ = try await model.run { try await $0.call("tests.sync") }
            await load()
        } catch { self.error = ErrorText.describe(error) }
    }
}

struct TestDetailView: View {
    @Environment(AppModel.self) private var model
    let idx: Int
    @State private var entry: TestEntry?
    @State private var error: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if let error { ErrorBanner(message: error) }
                if let e = entry {
                    Text(verbatim: e.t).font(.title2.bold())
                    MathText(source: e.c).kmCard()
                } else if error == nil {
                    LoadingRow()
                }
            }
            .padding(16)
        }
        .kmReadable()
        .background(Color.kmBackground.ignoresSafeArea())
        .navigationTitle("Sprawdzian")
        .navigationBarTitleDisplayMode(.inline)
        .task(id: model.canUse) {
            guard model.canUse else { return }
            do {
                let d = try await model.run { try await $0.fetchBlob("tests.get", ["idx": .num(idx)]) }
                entry = try JSONDecoder().decode(TestEntry.self, from: d)
            } catch { self.error = ErrorText.describe(error) }
        }
    }
}
