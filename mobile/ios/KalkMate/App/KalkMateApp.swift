import SwiftUI
import UIKit

@main
struct KalkMateApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate

    var body: some Scene {
        WindowGroup {
            AppContainer()
                .preferredColorScheme(.dark)
                .tint(.kmLime)
        }
    }
}

/// Przełącza między trybem normalnym a demo (argument `-demo` albo przycisk „Wypróbuj bez kalkulatora”
/// — dla recenzji App Store, bo aplikacja wymaga sprzętu).
struct AppContainer: View {
    @State private var model: AppModel

    init() {
        let args = ProcessInfo.processInfo.arguments
        let screen = args.firstIndex(of: "-demoScreen").flatMap { args.indices.contains($0 + 1) ? args[$0 + 1] : nil }
        let demo = args.contains("-demo") || UserDefaults.standard.bool(forKey: "km.demoMode")
        _model = State(initialValue: AppModel(demo: demo, demoScreen: screen))
    }

    var body: some View {
        RootView(switchDemo: { on in
            UserDefaults.standard.set(on, forKey: "km.demoMode")
            model = AppModel(demo: on, demoScreen: nil)
            model.start()
        })
        .environment(model)
        .id(ObjectIdentifier(model))
        .task { model.start() }
    }
}

final class AppDelegate: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication, handleEventsForBackgroundURLSession identifier: String,
                     completionHandler: @escaping () -> Void) {
        // Pobieranie firmware w tle zakończyło się, gdy aplikacja była zawieszona (11.2).
        if identifier == FirmwareDownloader.identifier {
            FirmwareDownloader.shared.backgroundCompletion = completionHandler
        } else {
            completionHandler()
        }
    }
}
