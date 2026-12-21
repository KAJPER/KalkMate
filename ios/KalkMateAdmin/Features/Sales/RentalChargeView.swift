import PhotosUI
import SwiftUI

/// „Obciąż najemcę” — braki, uszkodzenia, opóźnienie wg cennika z regulaminu
/// (+ własne pozycje i zdjęcia). Serwer wysyła klientowi mail z rozpiską, zdjęciami
/// i linkiem P24. `PATCH /api/admin/rentals/{id} { action: "charge", lines, note, photos }`.
struct RentalChargeView: View {
    let rental: Sales.Rental
    /// Wysyła ciało żądania; zwraca komunikat błędu albo `nil` (sukces → zamknij).
    let send: @MainActor (JSON) async -> String?

    @Environment(\.dismiss) private var dismiss

    struct CustomLine: Identifiable {
        let id = UUID()
        var label = ""
        var zl = ""
        var qty = "1"
    }

    struct Photo: Identifiable {
        let id = UUID()
        var image: UIImage
        var dataURL: String
    }

    @State private var qty: [String: Int] = [:]
    @State private var custom: [CustomLine] = []
    @State private var note = ""
    @State private var photos: [Photo] = []
    @State private var pickerItems: [PhotosPickerItem] = []
    @State private var loadingPhotos = false
    @State private var error: String?
    @State private var sending = false
    @State private var confirmSend = false

    private var oldTerms: Bool { rental.oldTerms }

    /// Pozycje do wysłania + suma w groszach (jak `ChargeForm::lines` w Rust).
    private var lines: ([JSON], Int) {
        var out: [JSON] = []
        var total = 0
        for item in Sales.chargeItems {
            let q = qty[item.id] ?? 0
            guard q > 0 else { continue }
            let n = item.unit.isEmpty ? 1 : q
            out.append(["itemId": .string(item.id), "label": .string(item.label), "qty": .number(Double(n)), "unitGrosze": .number(Double(item.price))])
            total += n * item.price
        }
        for c in custom {
            let g = Sales.parseZl(c.zl)
            let q = max(1, Int(c.qty.trimmingCharacters(in: .whitespaces)) ?? 1)
            let label = c.label.trimmingCharacters(in: .whitespaces)
            if !label.isEmpty && g > 0 {
                out.append(["label": .string(label), "qty": .number(Double(q)), "unitGrosze": .number(Double(g))])
                total += q * g
            }
        }
        return (out, total)
    }

    var body: some View {
        let computed = lines
        let lineList = computed.0
        let total = computed.1
        NavigationStack {
            Form {
                Section {
                    Text("Cennik z regulaminu · limit za braki i uszkodzenia \(Fmt.money(Sales.chargesCap, "pln"))")
                        .font(.footnote).foregroundStyle(.secondary)
                    if oldTerms {
                        SalesHint(text: "Najem zawarty przed 09.12.2026 — obowiązuje regulamin z dnia zawarcia: zwrot „kompletny, z kablem”, 10 zł/dzień opóźnienia od 8. dnia i udokumentowany koszt naprawy uszkodzeń z winy najemcy. Pudełka, instrukcji i czyszczenia nie można doliczyć.",
                                  symbol: "exclamationmark.triangle.fill", tone: .warning)
                    }
                }

                Section("Cennik") {
                    ForEach(Sales.chargeItems) { item in
                        itemRow(item)
                    }
                }

                Section {
                    ForEach($custom) { $c in
                        VStack(spacing: 6) {
                            TextField("Opis (np. udokumentowana naprawa)", text: $c.label)
                            HStack {
                                TextField("Kwota zł", text: $c.zl).keyboardType(.decimalPad)
                                Text("×").foregroundStyle(.secondary)
                                TextField("Ilość", text: $c.qty).keyboardType(.numberPad).frame(width: 60)
                            }
                        }
                    }
                    .onDelete { custom.remove(atOffsets: $0) }
                    Button("Własna pozycja", systemImage: "plus") { custom.append(CustomLine()) }
                } header: {
                    Text("Własne pozycje")
                }

                Section("Opis dla klienta") {
                    TextField("Co stwierdzono przy zwrocie (opcjonalnie)", text: $note, axis: .vertical)
                        .lineLimit(3...8)
                }

                Section {
                    if !photos.isEmpty {
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack {
                                ForEach(photos) { p in
                                    Image(uiImage: p.image)
                                        .resizable()
                                        .scaledToFill()
                                        .frame(width: 64, height: 64)
                                        .clipShape(RoundedRectangle(cornerRadius: 8))
                                        .overlay(alignment: .topTrailing) {
                                            Button {
                                                photos.removeAll { $0.id == p.id }
                                            } label: {
                                                Image(systemName: "xmark.circle.fill").symbolRenderingMode(.palette)
                                                    .foregroundStyle(.white, .black.opacity(0.6))
                                            }
                                            .buttonStyle(.plain)
                                            .padding(2)
                                            .accessibilityLabel("Usuń zdjęcie")
                                        }
                                }
                            }
                        }
                    }
                    PhotosPicker(selection: $pickerItems, maxSelectionCount: max(1, Sales.maxChargePhotos - photos.count),
                                 matching: .images) {
                        Label(loadingPhotos ? "Wczytywanie…" : "Dodaj zdjęcia", systemImage: "camera")
                    }
                    .disabled(photos.count >= Sales.maxChargePhotos || loadingPhotos)
                } header: {
                    Text("Zdjęcia")
                } footer: {
                    Text("\(photos.count)/\(Sales.maxChargePhotos) — idą do maila jako załączniki.")
                }

                if let error {
                    Section { ErrorBanner(message: error).listRowInsets(EdgeInsets()).listRowBackground(Color.clear) }
                }

                Section {
                    LabeledContent("Razem") {
                        Text(Fmt.money(total, "pln")).font(.headline.monospacedDigit())
                    }
                    if total > Sales.chargesCap {
                        Text("Suma przekracza limit \(Fmt.money(Sales.chargesCap, "pln")) (cena nowego egzemplarza).")
                            .font(.footnote).foregroundStyle(.orange)
                    }
                    if lineList.isEmpty {
                        Text("Zaznacz co najmniej jedną pozycję.").font(.footnote).foregroundStyle(.secondary)
                    }
                }
            }
            .navigationTitle("Obciąż · \(rental.rentalNumber)")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Anuluj") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    if sending {
                        ProgressView()
                    } else {
                        Button("Wyślij") {
                            if total < 100 {
                                error = "Kwota obciążenia musi wynosić co najmniej 1 zł."
                            } else {
                                confirmSend = true
                            }
                        }
                        .disabled(lineList.isEmpty)
                    }
                }
            }
            .confirmationDialog("Wysłać rozliczenie?", isPresented: $confirmSend, titleVisibility: .visible) {
                Button("Wyślij \(Fmt.money(total, "pln"))") { Task { await submit() } }
                Button("Anuluj", role: .cancel) {}
            } message: {
                Text("Klient \(rental.customerEmail) dostanie mail z rozpiską\(photos.isEmpty ? "" : ", \(photos.count) zdj.") i linkiem do zapłaty P24 na \(Fmt.money(total, "pln")).")
            }
            .onChange(of: pickerItems) { _, items in
                guard !items.isEmpty else { return }
                Task { await loadPhotos(items) }
            }
            .interactiveDismissDisabled(sending)
        }
    }

    @ViewBuilder
    private func itemRow(_ item: Sales.ChargeItem) -> some View {
        let blocked = oldTerms && item.newTermsOnly
        let price = Fmt.money(item.price, "pln") + (item.unit.isEmpty ? "" : " / \(item.unit)")
        if item.unit.isEmpty {
            Toggle(isOn: Binding(get: { (qty[item.id] ?? 0) > 0 }, set: { qty[item.id] = $0 ? 1 : 0 })) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.label)
                    Text(blocked ? "\(price) · nie dotyczy tego najmu" : price).font(.caption).foregroundStyle(.secondary)
                }
            }
            .disabled(blocked)
        } else {
            Stepper(value: Binding(get: { qty[item.id] ?? 0 }, set: { qty[item.id] = max(0, $0) }), in: 0...99) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.label)
                    Text("\(price)\((qty[item.id] ?? 0) > 0 ? " · ×\(qty[item.id] ?? 0)" : "")").font(.caption).foregroundStyle(.secondary)
                }
            }
            .disabled(blocked)
        }
    }

    private func loadPhotos(_ items: [PhotosPickerItem]) async {
        loadingPhotos = true
        defer {
            loadingPhotos = false
            pickerItems = []
        }
        var errors: [String] = []
        for item in items {
            guard photos.count < Sales.maxChargePhotos else { break }
            guard let data = try? await item.loadTransferable(type: Data.self), let img = UIImage(data: data) else {
                errors.append("Nie udało się wczytać zdjęcia.")
                continue
            }
            guard let prepared = Self.jpeg(img) else {
                errors.append("Nie udało się przygotować zdjęcia.")
                continue
            }
            let (scaled, jpeg) = prepared
            if jpeg.count > 3 * 1024 * 1024 {
                errors.append("Zdjęcie jest za duże (max 3 MB).")
                continue
            }
            photos.append(Photo(image: scaled, dataURL: "data:image/jpeg;base64," + jpeg.base64EncodedString()))
        }
        error = errors.isEmpty ? nil : errors.joined(separator: " ")
    }

    /// Najdłuższy bok ≤ 1600 px, JPEG ~80% (jak `pick_photos` w Rust).
    private static func jpeg(_ img: UIImage) -> (UIImage, Data)? {
        let longest = max(img.size.width, img.size.height, 1)
        let scale = min(1, 1600 / longest)
        let size = CGSize(width: max(1, (img.size.width * scale).rounded()), height: max(1, (img.size.height * scale).rounded()))
        let format = UIGraphicsImageRendererFormat.default()
        format.scale = 1
        let scaled = UIGraphicsImageRenderer(size: size, format: format).image { _ in
            img.draw(in: CGRect(origin: .zero, size: size))
        }
        guard let data = scaled.jpegData(compressionQuality: 0.8) else { return nil }
        return (scaled, data)
    }

    private func submit() async {
        let lineList = lines.0
        sending = true
        defer { sending = false }
        let body: JSON = [
            "action": "charge",
            "lines": .array(lineList),
            "note": .string(note.trimmingCharacters(in: .whitespacesAndNewlines)),
            "photos": .array(photos.map { ["dataUrl": .string($0.dataURL)] }),
        ]
        if let err = await send(body) {
            error = err
        } else {
            dismiss()
        }
    }
}
