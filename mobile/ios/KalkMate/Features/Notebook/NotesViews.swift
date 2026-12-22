import KMProto
import SwiftUI

/// Lista notatek (`notes.list`) z limitami jak na serwerze (12.2).
struct NotesList: View {
    @Environment(AppModel.self) private var model
    @State private var resp: NotesListResponse?
    @State private var loading = true
    @State private var syncing = false
    @State private var error: String?

    var body: some View {
        List {
            if let error { Section { ErrorBanner(message: error) }.listRowBackground(Color.clear) }
            if let r = resp, r.claimed == false {
                Section {
                    Label("Kalkulator nie jest połączony z kontem — notatki zapisują się tylko w kalkulatorze.", systemImage: "info.circle")
                        .font(.footnote)
                }
                .kmRow()
            }
            Section {
                if loading { LoadingRow() }
                ForEach(resp?.notes ?? []) { n in
                    NavigationLink(value: Route.note(n.idx)) {
                        VStack(alignment: .leading, spacing: 3) {
                            Text(verbatim: n.t).lineLimit(1)
                            Text(L("%d znaków", n.cLen ?? 0)).font(.caption).foregroundStyle(Color.kmMuted)
                        }
                    }
                }
                if !loading && (resp?.notes.isEmpty ?? true) && error == nil {
                    Text("Brak notatek.").foregroundStyle(Color.kmMuted)
                }
            } header: { KMHeader {
                if let r = resp {
                    Text(L("Notatki: %d z %d · %@ z %@", r.notes.count, r.max ?? 50,
                           ByteCountFormatter.string(fromByteCount: Int64(r.bytes ?? 0), countStyle: .binary),
                           ByteCountFormatter.string(fromByteCount: Int64(r.maxBytes ?? 61440), countStyle: .binary)))
                }
            }}
            .kmRow()
        }
        .kmList()
        .toolbar {
            ToolbarItemGroup(placement: .primaryAction) {
                Button { Task { await sync() } } label: {
                    if syncing { ProgressView().tint(.kmLime) } else { Image(systemName: "arrow.triangle.2.circlepath") }
                }
                .accessibilityLabel(L("Synchronizuj z serwerem"))
                NavigationLink(value: Route.note(nil)) { Image(systemName: "square.and.pencil") }
                    .accessibilityLabel(L("Nowa notatka"))
                    .disabled((resp?.notes.count ?? 0) >= (resp?.max ?? 50))
            }
        }
        .task(id: model.canUse) { if model.canUse { await load() } }
        .refreshable { await load() }
    }

    private func load() async {
        do {
            resp = try await model.run { try await $0.call(NotesListResponse.self, "notes.list") }
            error = nil
        } catch { self.error = ErrorText.describe(error) }
        loading = false
    }

    private func sync() async {
        syncing = true
        defer { syncing = false }
        do {
            _ = try await model.run { try await $0.call("notes.sync") }
            await load()
        } catch { self.error = ErrorText.describe(error) }
    }
}

/// Edycja notatki: tytuł ≤ 60, treść ≤ 4000 jednostek UTF-16; podgląd wzorów.
struct NoteEditorView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let idx: Int?
    @State private var serverId: String?
    @State private var title = ""
    @State private var content = ""
    @State private var original: (String, String) = ("", "")
    @State private var loaded = false
    @State private var preview = false
    @State private var busy = false
    @State private var error: String?
    @State private var confirmDelete = false

    private var titleLen: Int { Validation.utf16Length(title) }
    private var contentLen: Int { Validation.utf16Length(content) }
    private var valid: Bool {
        !title.trimmingCharacters(in: .whitespaces).isEmpty && titleLen <= Validation.noteTitleMax
            && contentLen <= Validation.noteContentMax
    }
    private var dirty: Bool { (title, content) != original }

    var body: some View {
        Form {
            if let error { Section { ErrorBanner(message: error) }.listRowBackground(Color.clear) }
            Section {
                TextField("Tytuł", text: $title)
                    .font(.headline)
            } footer: { KMFooter {
                Text(verbatim: "\(titleLen)/\(Validation.noteTitleMax)")
                    .foregroundStyle(titleLen > Validation.noteTitleMax ? Color.kmDanger : Color.kmMuted)
            }}
            .kmRow()
            Section {
                Picker("Widok", selection: $preview) {
                    Text("Edycja").tag(false)
                    Text("Podgląd wzorów").tag(true)
                }
                .pickerStyle(.segmented)
                .listRowBackground(Color.clear)
                if preview {
                    MathText(source: content.isEmpty ? L("(pusta)") : content)
                        .padding(.vertical, 6)
                } else {
                    TextEditor(text: $content)
                        .frame(minHeight: 260)
                        .font(.body.monospaced())
                        .scrollContentBackground(.hidden)
                        .accessibilityLabel(L("Treść notatki"))
                }
            } footer: { KMFooter {
                VStack(alignment: .leading, spacing: 4) {
                    Text(verbatim: "\(contentLen)/\(Validation.noteContentMax)")
                        .foregroundStyle(contentLen > Validation.noteContentMax ? Color.kmDanger : Color.kmMuted)
                    Text("Wzory wpisuj między znakami $, np. $x^2 + \\frac{1}{2}$.")
                }
            }}
            .kmRow()
            if idx != nil {
                Section {
                    Button("Usuń notatkę", role: .destructive) { confirmDelete = true }
                }
                .kmRow()
            }
        }
        .kmList()
        .disabled(busy || (!loaded && idx != nil))
        .navigationTitle(idx == nil ? L("Nowa notatka") : L("Notatka"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                if busy { ProgressView().tint(.kmLime) } else {
                    Button("Zapisz") { Task { await save() } }.disabled(!valid || !dirty)
                }
            }
        }
        .confirmationDialog("Usunąć notatkę?", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("Usuń", role: .destructive) { Task { await delete() } }
        }
        .task(id: model.canUse) { if model.canUse { await load() } }
    }

    private func load() async {
        guard let idx, !loaded else { loaded = true; return }
        do {
            let n = try await model.run { try await $0.call(NoteContent.self, "notes.get", ["idx": .num(idx)]) }
            serverId = n.i
            title = n.t
            content = n.c
            original = (n.t, n.c)
            loaded = true
            error = nil
            if model.demoScreen == "notatka" { preview = true }
        } catch { self.error = ErrorText.describe(error) }
    }

    private func save() async {
        busy = true
        defer { busy = false }
        var args: [String: JSONValue] = ["t": .string(title), "c": .string(content)]
        // Notatka z serwera — `i`; lokalna (kalkulator bez konta) — `idx` (errata 5); nowa — bez obu.
        if let serverId { args["i"] = .string(serverId) } else if let idx { args["idx"] = .num(idx) }
        do {
            let r = try await model.run { try await $0.call(NotePutResponse.self, "notes.put", args) }
            serverId = r.i ?? serverId
            original = (title, content)
            dismiss()
        } catch { self.error = ErrorText.describe(error) }
    }

    private func delete() async {
        busy = true
        defer { busy = false }
        var args: [String: JSONValue] = [:]
        if let serverId { args["i"] = .string(serverId) } else if let idx { args["idx"] = .num(idx) }
        do {
            _ = try await model.run { try await $0.call("notes.delete", args) }
            dismiss()
        } catch { self.error = ErrorText.describe(error) }
    }
}
