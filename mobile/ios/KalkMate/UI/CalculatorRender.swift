import SwiftUI
import UIKit

/// Nieruchomy render kalkulatora od przodu (`Resources/Renders`, WebP z przezroczystym tłem).
struct CalculatorRender: View {
    @State private var image: UIImage?

    var body: some View {
        ZStack {
            if let image {
                Image(uiImage: image).resizable().interpolation(.high).scaledToFit()
            } else {
                Color.clear
            }
        }
        .aspectRatio(634.0 / 867.0, contentMode: .fit)
        .onAppear { if image == nil { image = Self.load() } }
        .accessibilityHidden(true)
    }

    private static func load() -> UIImage? {
        guard let url = Bundle.main.url(forResource: "render_przod", withExtension: "webp") else { return nil }
        return UIImage(contentsOfFile: url.path)
    }
}
