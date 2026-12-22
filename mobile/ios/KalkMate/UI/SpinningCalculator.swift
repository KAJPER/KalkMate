import SwiftUI
import UIKit

/// Obracający się kalkulator — ta sama animacja co na kalkmate.pl (klatki WebP z przezroczystym tłem,
/// `Resources/Spin`; 10 ostatnich to przenikanie końca w początek, więc pętla nie przeskakuje).
/// Nieruchoma klatka przy „Redukuj ruch”, wyłączonych animowanych obrazach i trybie niskiego zużycia energii.
struct SpinningCalculator: View {
    /// `false`, gdy widok coś zasłania (arkusz) — nie rysujemy wtedy klatek.
    var playing = true

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.accessibilityPlayAnimatedImages) private var playAnimatedImages
    @Environment(\.scenePhase) private var scenePhase
    @State private var frames: [UIImage] = []
    @State private var onScreen = true
    @State private var lowPower = ProcessInfo.processInfo.isLowPowerModeEnabled
    /// Klatki odtworzone przed ostatnim wstrzymaniem — po powrocie animacja rusza z tego samego miejsca.
    @State private var playedBefore = 0.0
    @State private var startedAt: Date?

    private static let frameCount = 100
    private static let stillFrame = 62      // wzory na ekranie, przodem
    private static let fps = 18.0

    private var animated: Bool { !reduceMotion && playAnimatedImages && !lowPower }
    private var running: Bool { animated && playing && onScreen && scenePhase == .active && !frames.isEmpty }

    var body: some View {
        TimelineView(.animation(minimumInterval: 1 / Self.fps, paused: !running)) { timeline in
            if let image = image(at: timeline.date) {
                Image(uiImage: image).resizable().interpolation(.high).scaledToFit()
            } else {
                Color.clear
            }
        }
        .aspectRatio(240.0 / 338.0, contentMode: .fit)
        .background {
            GeometryReader { geo in
                let visible = geo.frame(in: .global).maxY > 0
                Color.clear
                    .onAppear { onScreen = visible }
                    .onChange(of: visible) { _, v in onScreen = v }
            }
        }
        .onChange(of: running, initial: true) { _, now in
            if now {
                startedAt = Date()
            } else if let s = startedAt {
                playedBefore += Date().timeIntervalSince(s) * Self.fps
                startedAt = nil
            }
        }
        .onReceive(NotificationCenter.default.publisher(for: .NSProcessInfoPowerStateDidChange).receive(on: RunLoop.main)) { _ in
            lowPower = ProcessInfo.processInfo.isLowPowerModeEnabled
        }
        .task(id: animated) {
            if animated {
                if frames.count < Self.frameCount { frames = await Self.load(0..<Self.frameCount) }
            } else {
                frames = await Self.load(Self.stillFrame..<(Self.stillFrame + 1))
            }
        }
        .accessibilityHidden(true)
    }

    private func image(at date: Date) -> UIImage? {
        guard frames.count > 1 else { return frames.first }
        let played = playedBefore + (startedAt.map { max(0, date.timeIntervalSince($0)) * Self.fps } ?? 0)
        return frames[Int(played) % frames.count]
    }

    /// Dekodowanie poza wątkiem głównym (całość ok. 30 MB w pamięci, zwalniana razem z widokiem).
    private static func load(_ range: Range<Int>) async -> [UIImage] {
        await Task.detached(priority: .userInitiated) {
            range.compactMap { i in
                guard let url = Bundle.main.url(forResource: String(format: "spin_%03d", i), withExtension: "webp"),
                      let img = UIImage(contentsOfFile: url.path) else { return nil }
                return img.preparingForDisplay() ?? img
            }
        }.value
    }
}
