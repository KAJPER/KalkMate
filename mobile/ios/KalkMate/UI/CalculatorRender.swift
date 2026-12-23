import SwiftUI
import UIKit

/// Nieruchomy render (`Resources/Renders`, WebP z przezroczystym tłem). Kamera i internet: tylko na ciemnym tle.
struct CalculatorRender: View {
    enum Kind: String {
        /// Kalkulator pod kątem z rozwiązaniem na ekranie.
        case cover = "render_okladka"
        /// Tył z kamerą nad kartką z zadaniem.
        case camera = "render_kamera"
        /// Kalkulator połączony z telefonem.
        case internet = "render_internet"

        var aspect: CGFloat {
            switch self {
            case .cover: return 729.0 / 1100.0
            case .camera: return 773.0 / 800.0
            case .internet: return 1055.0 / 700.0
            }
        }
    }

    var kind: Kind = .cover
    @State private var image: UIImage?

    var body: some View {
        ZStack {
            if let image {
                Image(uiImage: image).resizable().interpolation(.high).scaledToFit()
            } else {
                Color.clear
            }
        }
        .aspectRatio(kind.aspect, contentMode: .fit)
        .onAppear { if image == nil { image = load() } }
        .accessibilityHidden(true)
    }

    private func load() -> UIImage? {
        guard let url = Bundle.main.url(forResource: kind.rawValue, withExtension: "webp") else { return nil }
        return UIImage(contentsOfFile: url.path)
    }
}
