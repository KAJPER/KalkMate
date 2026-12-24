import KMProto
import SwiftUI

struct SolutionText: View {
    let source: String
    var figures: [String] = []

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            ForEach(Array(Solution.parts(source, figures: figures).enumerated()), id: \.offset) { _, part in
                switch part {
                case .text(let t): MathText(source: t)
                case .figure(let f): FigureView(figure: f)
                }
            }
        }
    }
}

private struct FigureView: View {
    let figure: FigureBitmap

    var body: some View {
        if let image = figure.cgImage {
            Image(decorative: image, scale: 1)
                .renderingMode(.template)
                .interpolation(.none)
                .resizable()
                .aspectRatio(CGFloat(figure.width) / CGFloat(figure.height), contentMode: .fit)
                .foregroundStyle(.white)
                .padding(10)
                .frame(maxWidth: .infinity)
                .background(.black, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                .accessibilityElement()
                .accessibilityLabel(L("Rysunek do rozwiązania"))
                .accessibilityAddTraits(.isImage)
        }
    }
}

private extension FigureBitmap {
    var cgImage: CGImage? {
        var px = [UInt8](repeating: 0, count: width * height * 4)
        for y in 0..<height {
            for x in 0..<width where isSet(x: x, y: y) {
                let i = (y * width + x) * 4
                px[i] = 255; px[i + 1] = 255; px[i + 2] = 255; px[i + 3] = 255
            }
        }
        guard let provider = CGDataProvider(data: Data(px) as CFData) else { return nil }
        return CGImage(width: width, height: height, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: width * 4,
                       space: CGColorSpaceCreateDeviceRGB(),
                       bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
                       provider: provider, decode: nil, shouldInterpolate: false, intent: .defaultIntent)
    }
}
