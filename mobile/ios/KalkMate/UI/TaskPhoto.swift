import SwiftUI
import UIKit

/// Zdjęcie zadania z konta: podgląd w karcie, dotknięcie otwiera pełny ekran z powiększaniem.
/// Zdjęcia zostają tylko w pamięci — nic nie trafia na dysk telefonu.
struct TaskPhoto: View {
    let file: String
    @Environment(AppModel.self) private var model
    @State private var image: UIImage?
    @State private var error: String?
    @State private var fullScreen = false

    var body: some View {
        Group {
            if let image {
                Button { fullScreen = true } label: {
                    Image(uiImage: image).resizable().scaledToFit()
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                }
                .buttonStyle(.plain)
                .accessibilityLabel(L("Zdjęcie zadania"))
                .accessibilityHint(L("Otwiera na pełnym ekranie"))
            } else if let error {
                ErrorBanner(message: error) { Task { await load() } }
            } else {
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .fill(Color.kmCardHigh)
                    .aspectRatio(4.0 / 3.0, contentMode: .fit)
                    .overlay { ProgressView().tint(.kmLime) }
            }
        }
        .frame(maxWidth: .infinity)
        .task(id: file) { await load() }
        .fullScreenCover(isPresented: $fullScreen) {
            if let image { PhotoViewer(image: image) }
        }
    }

    private func load() async {
        error = nil
        do {
            image = try await model.account.taskPhoto(file)
        } catch is CancellationError {
        } catch {
            self.error = AccountError.describe(error)
        }
    }
}

private struct PhotoViewer: View {
    let image: UIImage
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        ZoomableImage(image: image)
            .ignoresSafeArea()
            .background(Color.black.ignoresSafeArea())
            .overlay(alignment: .topTrailing) {
                Button { dismiss() } label: {
                    Image(systemName: "xmark")
                        .font(.headline)
                        .foregroundStyle(.white)
                        .frame(width: 44, height: 44)
                        .background(.black.opacity(0.55), in: Circle())
                }
                .padding(16)
                .accessibilityLabel(L("Zamknij"))
            }
    }
}

/// Powiększanie szczypaniem i podwójnym dotknięciem (UIScrollView).
private struct ZoomableImage: UIViewRepresentable {
    let image: UIImage

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> UIScrollView {
        let scroll = UIScrollView()
        scroll.maximumZoomScale = 5
        scroll.showsVerticalScrollIndicator = false
        scroll.showsHorizontalScrollIndicator = false
        scroll.contentInsetAdjustmentBehavior = .never
        scroll.delegate = context.coordinator
        let view = context.coordinator.view
        view.image = image
        view.contentMode = .scaleAspectFit
        view.frame = scroll.bounds
        view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.isAccessibilityElement = true
        view.accessibilityLabel = L("Zdjęcie zadania")
        scroll.addSubview(view)
        let tap = UITapGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.doubleTap(_:)))
        tap.numberOfTapsRequired = 2
        scroll.addGestureRecognizer(tap)
        return scroll
    }

    func updateUIView(_ scroll: UIScrollView, context: Context) {}

    @MainActor
    final class Coordinator: NSObject, UIScrollViewDelegate {
        let view = UIImageView()

        func viewForZooming(in scrollView: UIScrollView) -> UIView? { view }

        @objc func doubleTap(_ g: UITapGestureRecognizer) {
            guard let scroll = g.view as? UIScrollView else { return }
            if scroll.zoomScale > 1 {
                scroll.setZoomScale(1, animated: true)
            } else {
                let p = g.location(in: view)
                let size = CGSize(width: scroll.bounds.width / 2.5, height: scroll.bounds.height / 2.5)
                scroll.zoom(to: CGRect(x: p.x - size.width / 2, y: p.y - size.height / 2,
                                       width: size.width, height: size.height), animated: true)
            }
        }
    }
}
