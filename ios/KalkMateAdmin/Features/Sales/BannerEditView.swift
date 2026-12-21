import SwiftUI

/// Nowy / edycja banera (lib/siteBanners.ts `validateBannerInput`): tekst PL/EN/DE,
/// link z etykietą, ton albo własne kolory z palety, okres (czas polski), priorytet,
/// strony, zamykanie przez klienta, kod kuponu, aktywny.
struct BannerEditView: View {
    let config: Sales.BannersResponse
    let banner: Sales.Banner?
    let onSaved: @MainActor (JSON) -> Void

    @Environment(APIClient.self) private var api
    @Environment(\.dismiss) private var dismiss

    @State private var textPl = ""
    @State private var textEn = ""
    @State private var textDe = ""
    @State private var linkUrl = ""
    @State private var labelPl = ""
    @State private var labelEn = ""
    @State private var labelDe = ""
    @State private var tone = "brand"
    @State private var customColors = false
    @State private var bg = "ink"
    @State private var fg = "lime"
    @State private var hasStart = false
    @State private var start = Date()
    @State private var hasEnd = false
    @State private var end = Date().addingTimeInterval(7 * 86_400)
    @State private var active = true
    @State private var priority = 0
    @State private var dismissible = true
    @State private var couponCode = ""
    @State private var pages = "all"
    @State private var error: String?
    @State private var saving = false
    @State private var loaded = false

    private var paletteKeys: [String] {
        let order = ["lime", "ink", "cream", "white", "blue", "green", "amber", "red", "purple", "pink"]
        let known = order.filter { config.palette[$0] != nil }
        return known + config.palette.keys.filter { !order.contains($0) }.sorted()
    }

    private var previewColors: (bg: String, fg: String) {
        if customColors, let b = config.palette[bg], let f = config.palette[fg] { return (b, f) }
        return config.toneColors[tone] ?? ("#D8FF3D", "#0B0B0B")
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    preview
                        .listRowInsets(EdgeInsets(top: 8, leading: 8, bottom: 8, trailing: 8))
                } header: {
                    Text("Podgląd")
                }

                Section {
                    TextField("Tekst po polsku (wymagany)", text: $textPl, axis: .vertical).lineLimit(1...4)
                    TextField("English (opcjonalnie)", text: $textEn, axis: .vertical).lineLimit(1...4)
                    TextField("Deutsch (opcjonalnie)", text: $textDe, axis: .vertical).lineLimit(1...4)
                } header: {
                    Text("Tekst")
                } footer: {
                    Text("Najwyżej \(config.maxText) znaków. Bez EN/DE strona pokaże tekst angielski albo polski.")
                }

                Section("Link") {
                    TextField("Adres (np. /sklep albo https://…)", text: $linkUrl)
                        .keyboardType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                    if !linkUrl.trimmingCharacters(in: .whitespaces).isEmpty {
                        TextField("Etykieta PL (np. Kup teraz)", text: $labelPl)
                        TextField("Etykieta EN", text: $labelEn)
                        TextField("Etykieta DE", text: $labelDe)
                    }
                }

                Section("Wygląd") {
                    Toggle("Własne kolory z palety", isOn: $customColors)
                    if customColors {
                        Picker("Tło", selection: $bg) { paletteOptions }
                        Picker("Tekst", selection: $fg) { paletteOptions }
                    } else {
                        Picker("Ton", selection: $tone) {
                            ForEach(config.tones, id: \.self) { t in Text(Sales.toneName(t)).tag(t) }
                        }
                    }
                }

                Section {
                    Toggle("Początek", isOn: $hasStart)
                    if hasStart {
                        DatePicker("Od", selection: $start, displayedComponents: [.date, .hourAndMinute])
                    }
                    Toggle("Koniec", isOn: $hasEnd)
                    if hasEnd {
                        DatePicker("Do", selection: $end, displayedComponents: [.date, .hourAndMinute])
                    }
                } header: {
                    Text("Okres")
                } footer: {
                    Text("Bez początku = od zaraz, bez końca = do wyłączenia. Czas polski.")
                }

                Section("Ustawienia") {
                    Toggle("Aktywny", isOn: $active)
                    Picker("Gdzie", selection: $pages) {
                        ForEach(config.pages, id: \.self) { p in Text(p == "home" ? "Tylko strona główna" : "Cała strona").tag(p) }
                    }
                    Stepper("Priorytet: \(priority)", value: $priority, in: -1000...1000)
                    Toggle("Klient może zamknąć (×)", isOn: $dismissible)
                    TextField("Kod kuponu (opcjonalnie)", text: $couponCode)
                        .font(.body.monospaced())
                        .textInputAutocapitalization(.characters)
                        .autocorrectionDisabled()
                }

                if let error {
                    Section { ErrorBanner(message: error).listRowInsets(EdgeInsets()).listRowBackground(Color.clear) }
                }
            }
            .navigationTitle(banner == nil ? "Nowy baner" : "Edycja banera")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Anuluj") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    if saving { ProgressView() } else { Button("Zapisz") { Task { await save() } } }
                }
            }
            .interactiveDismissDisabled(saving)
            .onAppear(perform: fill)
        }
    }

    @ViewBuilder
    private var paletteOptions: some View {
        ForEach(paletteKeys, id: \.self) { k in
            Label {
                Text(Sales.paletteName(k))
            } icon: {
                Image(systemName: "circle.fill").foregroundStyle(Color(salesHex: config.palette[k] ?? "#000000"))
            }
            .tag(k)
        }
    }

    private var preview: some View {
        let c = previewColors
        return HStack(spacing: 6) {
            Text(textPl.isEmpty ? "Tekst banera" : textPl).font(.footnote.weight(.semibold)).lineLimit(3)
            if !linkUrl.isEmpty {
                Text((labelPl.isEmpty ? "Zobacz" : labelPl) + " →").font(.footnote.weight(.bold)).underline()
            }
            Spacer(minLength: 0)
            if dismissible { Image(systemName: "xmark").font(.caption2) }
        }
        .foregroundStyle(Color(salesHex: c.fg))
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(salesHex: c.bg), in: RoundedRectangle(cornerRadius: 8))
    }

    private func fill() {
        guard !loaded else { return }
        loaded = true
        guard let b = banner else { return }
        textPl = b.textPl
        textEn = b.textEn
        textDe = b.textDe
        linkUrl = b.linkUrl
        labelPl = b.labelPl
        labelEn = b.labelEn
        labelDe = b.labelDe
        tone = b.tone
        customColors = !b.bg.isEmpty && !b.fg.isEmpty
        if customColors {
            bg = b.bg
            fg = b.fg
        }
        if let s = b.startsAt { hasStart = true; start = s }
        if let e = b.endsAt { hasEnd = true; end = e }
        active = b.active
        priority = b.priority
        dismissible = b.dismissible
        couponCode = b.couponCode
        pages = b.pages
    }

    private func clean(_ s: String) -> String { s.trimmingCharacters(in: .whitespacesAndNewlines) }

    private func validate() -> String? {
        if clean(textPl).isEmpty { return "Tekst po polsku jest wymagany." }
        for (t, name) in [(textPl, "PL"), (textEn, "EN"), (textDe, "DE")] where clean(t).count > config.maxText {
            return "Tekst (\(name)): najwyżej \(config.maxText) znaków."
        }
        for (t, name) in [(labelPl, "PL"), (labelEn, "EN"), (labelDe, "DE")] where clean(t).count > config.maxLabel {
            return "Etykieta linku (\(name)): najwyżej \(config.maxLabel) znaków."
        }
        if customColors && bg == fg { return "Tło i tekst nie mogą mieć tego samego koloru." }
        if hasStart && hasEnd && end <= start { return "Koniec musi być po początku." }
        let code = clean(couponCode).uppercased()
        let allowed = Set("ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_")
        if !code.isEmpty && (code.count < 2 || code.count > 40 || !code.allSatisfy { allowed.contains($0) }) {
            return "Kod kuponu: 2–40 znaków A–Z, 0–9, - i _."
        }
        return nil
    }

    private func requestBody() -> JSON {
        func texts(_ pl: String, _ en: String, _ de: String) -> JSON {
            var o: [String: JSON] = [:]
            if !clean(pl).isEmpty { o["pl"] = .string(clean(pl)) }
            if !clean(en).isEmpty { o["en"] = .string(clean(en)) }
            if !clean(de).isEmpty { o["de"] = .string(clean(de)) }
            return .object(o)
        }
        let link = clean(linkUrl)
        return [
            "text": texts(textPl, textEn, textDe),
            "linkUrl": .string(link),
            "linkLabel": link.isEmpty ? .object([:]) : texts(labelPl, labelEn, labelDe),
            "tone": .string(tone),
            "bg": .string(customColors ? bg : ""),
            "fg": .string(customColors ? fg : ""),
            "startsAtLocal": .string(hasStart ? Sales.warsawLocal(start) : ""),
            "endsAtLocal": .string(hasEnd ? Sales.warsawLocal(end) : ""),
            "active": .bool(active),
            "priority": .number(Double(priority)),
            "dismissible": .bool(dismissible),
            "couponCode": .string(clean(couponCode).uppercased()),
            "pages": .string(pages),
        ]
    }

    private func save() async {
        if let e = validate() {
            error = e
            return
        }
        saving = true
        defer { saving = false }
        do {
            let r: JSON
            if let b = banner {
                r = try await api.sales("PATCH", "/api/admin/banners/\(enc(b.id))", requestBody())
            } else {
                r = try await api.sales("POST", "/api/admin/banners", requestBody())
            }
            onSaved(r["banner"])
            dismiss()
        } catch {
            self.error = APIError.describe(error)
        }
    }
}
