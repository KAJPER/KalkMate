import SwiftUI
import UIKit

/// Krótkie filmy instruktażowe. Film odtwarza się dopiero po otwarciu — na listach są nieruchome kadry.
enum HowTo: String, CaseIterable, Identifiable {
    case power, aiCode, keys, photo, goodPhoto, wifi, charge, reassemble, reset

    var id: String { rawValue }

    var film: String {
        switch self {
        case .power: return "film_wlaczanie"
        case .aiCode: return "film_kod_ai"
        case .keys: return "film_klawisze"
        case .photo: return "film_zdjecie"
        case .goodPhoto: return "film_dobre_zdjecie"
        case .wifi: return "film_wifi"
        case .charge: return "film_ladowanie"
        case .reassemble: return "film_skladanie"
        case .reset: return "film_reset"
        }
    }

    var title: String {
        switch self {
        case .power: return L("Włączanie")
        case .aiCode: return L("Wejście do trybu AI")
        case .keys: return L("Klawisze w menu")
        case .photo: return L("Zdjęcie zadania")
        case .goodPhoto: return L("Jak zrobić dobre zdjęcie")
        case .wifi: return L("Wi-Fi na kalkulatorze")
        case .charge: return L("Ładowanie")
        case .reassemble: return L("Składanie obudowy")
        case .reset: return L("Zapomniany kod AI")
        }
    }

    var text: String {
        switch self {
        case .power: return L("Przesuń w prawo suwak F 5/4 CUT nad klawiszem MC. Na ekranie pojawi się 0.")
        case .aiCode: return L("Wpisz kod AI na klawiaturze kalkulatora. To kod z zamówienia albo fabryczny 1111.")
        case .keys: return L("8 i 2 przesuwają zaznaczenie w górę i w dół, 5 wchodzi dalej, 4 cofa.")
        case .photo: return L("W menu naciśnij 5 i jeszcze raz 5, wyceluj w zadanie i zrób zdjęcie klawiszem 5.")
        case .goodPhoto: return L("Trzymaj kalkulator równo nad kartką, tak aby całe zadanie było na ekranie. Naciśnij 5 i nie ruszaj nim, dopóki ekran nie błyśnie.")
        case .wifi: return L("Otwórz Ustawienia → WiFi i konto → Sieć WiFi, wybierz sieć i wpisz hasło. Kalkulator widzi tylko sieci 2,4 GHz.")
        case .charge: return L("Odkręć 2 śrubki u góry z tyłu, podważ obudowę od góry i podłącz kabel USB-C. Podczas ładowania na płytce świeci czerwona dioda.")
        case .reassemble: return L("Odłącz kabel, wsuń obudowę dołem, dociśnij górę i wkręć 2 śrubki.")
        case .reset: return L("Na ekranie z 0 przytrzymaj C/CE przez 5 sekund, a potem naciśnij 5. Kod AI wróci do 1111.")
        }
    }

    var warning: String? {
        switch self {
        case .reset: return L("Reset kasuje wszystko z kalkulatora: Wi-Fi, historię, notatki, sprawdziany, sparowane telefony i powiązanie z kontem.")
        default: return nil
        }
    }

    /// Film, który naturalnie następuje po tym.
    var next: HowTo? { self == .charge ? .reassemble : nil }
}

/// Jeden film z krótkim opisem.
struct HowToView: View {
    @State var item: HowTo
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    FilmLoop(name: item.film)
                        .id(item)
                        .frame(maxWidth: 420)
                        .frame(maxWidth: .infinity)
                    Text(verbatim: item.text)
                        .fixedSize(horizontal: false, vertical: true)
                    if let warning = item.warning { ErrorBanner(message: warning) }
                    if let next = item.next {
                        Button("Pokaż, jak złożyć obudowę") { item = next }
                            .buttonStyle(.kmSecondary)
                    }
                }
                .padding(20)
            }
            .background(Color.kmBackground.ignoresSafeArea())
            .navigationTitle(Text(verbatim: item.title))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Zamknij") { dismiss() } }
            }
        }
    }
}

/// Przycisk tekstowy otwierający film w arkuszu.
struct HowToLink: View {
    let item: HowTo
    let label: LocalizedStringKey
    @State private var open = false

    var body: some View {
        Button { open = true } label: {
            Label(label, systemImage: "play.circle.fill")
                .frame(minHeight: 44)
                .contentShape(Rectangle())
        }
        .font(.callout.weight(.semibold))
        .tint(.kmLime)
        .sheet(isPresented: $open) { HowToView(item: item) }
    }
}

/// Ustawienia → „Filmy instruktażowe”.
struct HowToListView: View {
    @State private var open: HowTo?

    var body: some View {
        List {
            Section {
                ForEach(HowTo.allCases) { item in
                    Button { open = item } label: {
                        HStack(spacing: 14) {
                            Thumbnail(film: item.film)
                            Text(verbatim: item.title).font(.headline).foregroundStyle(Color.kmText)
                                .multilineTextAlignment(.leading)
                            Spacer(minLength: 8)
                            Image(systemName: "play.circle.fill").font(.title3).foregroundStyle(Color.kmLime)
                                .accessibilityHidden(true)
                        }
                        .contentShape(Rectangle())
                    }
                }
            }
            .kmRow()
        }
        .kmList()
        .navigationTitle("Filmy instruktażowe")
        .navigationBarTitleDisplayMode(.inline)
        .sheet(item: $open) { HowToView(item: $0) }
    }
}

private struct Thumbnail: View {
    let film: String
    @State private var image: UIImage?

    var body: some View {
        Color(uiColor: UIColor(hex: 0x0F0F0F))
            .overlay { if let image { Image(uiImage: image).resizable().scaledToFit() } }
            .frame(width: 64, height: 64)
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .accessibilityHidden(true)
            .task {
                guard image == nil, let url = FilmLoop.url(film, "jpg") else { return }
                image = await UIImage(contentsOfFile: url.path)?.byPreparingThumbnail(ofSize: CGSize(width: 192, height: 192))
            }
    }
}
