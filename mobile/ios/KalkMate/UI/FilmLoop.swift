import AVFoundation
import SwiftUI
import UIKit

/// Krótki film instrukcji w pętli, bez dźwięku (`Resources/Films/<nazwa>_<język>.mp4`, kwadrat, tło #0F0F0F).
/// Brak wersji w języku aplikacji = wersja polska. Przy „Redukuj ruch” nieruchomy kadr (`.jpg` o tej samej nazwie).
struct FilmLoop: View {
    let name: String

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        Color(uiColor: UIColor(hex: 0x0F0F0F))
            .overlay {
                if reduceMotion {
                    if let url = Self.url(name, "jpg"), let still = UIImage(contentsOfFile: url.path) {
                        Image(uiImage: still).resizable().scaledToFit()
                    }
                } else if let url = Self.url(name, "mp4") {
                    FilmPlayer(url: url, playing: scenePhase == .active)
                }
            }
            .aspectRatio(1, contentMode: .fit)
            .clipShape(RoundedRectangle(cornerRadius: KMRadius.hero, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: KMRadius.hero, style: .continuous).strokeBorder(Color.kmStroke))
            .accessibilityHidden(true)
    }

    static func url(_ name: String, _ ext: String) -> URL? {
        let lang = Bundle.main.preferredLocalizations.first.map { String($0.prefix(2)) } ?? "pl"
        return Bundle.main.url(forResource: "\(name)_\(lang)", withExtension: ext)
            ?? Bundle.main.url(forResource: "\(name)_pl", withExtension: ext)
    }
}

private struct FilmPlayer: UIViewRepresentable {
    let url: URL
    let playing: Bool

    func makeUIView(context: Context) -> PlayerView {
        let view = PlayerView()
        view.load(url)
        return view
    }

    func updateUIView(_ view: PlayerView, context: Context) {
        view.setPlaying(playing)
    }

    static func dismantleUIView(_ view: PlayerView, coordinator: ()) {
        view.stop()
    }

    final class PlayerView: UIView {
        private var player: AVQueuePlayer?
        private var looper: AVPlayerLooper?

        override class var layerClass: AnyClass { AVPlayerLayer.self }

        func load(_ url: URL) {
            isUserInteractionEnabled = false
            let queue = AVQueuePlayer()
            queue.isMuted = true
            queue.allowsExternalPlayback = false
            looper = AVPlayerLooper(player: queue, templateItem: AVPlayerItem(url: url))
            player = queue
            if let layer = layer as? AVPlayerLayer {
                layer.player = queue
                layer.videoGravity = .resizeAspect
            }
        }

        func setPlaying(_ on: Bool) {
            if on { player?.play() } else { player?.pause() }
        }

        func stop() {
            player?.pause()
            looper?.disableLooping()
            looper = nil
            player = nil
        }
    }
}
