import SwiftUI

/// Sekcje grupy System — zakładka „Więcej”. Każdy ekran w osobnym pliku w tym katalogu.
///
/// Tryb demo (`-demo -demoScreen …`): `devices`, `devices-szczegoly`, `devices-ble`,
/// `fwUpdate`, `captures`, `captures-podglad`, `backups`, `moderators`.
enum SystemSections {
    @ViewBuilder
    static func view(for section: AdminSection) -> some View {
        switch section {
        case .devices: DevicesView()
        case .fwUpdate: FirmwareUpdateView()
        case .captures: CapturesView()
        case .backups: BackupsView()
        case .moderators: ModeratorsView()
        default: SectionPlaceholder(section: section)
        }
    }
}
