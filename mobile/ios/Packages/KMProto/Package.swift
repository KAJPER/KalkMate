// swift-tools-version:5.9
// KMProto — czysta warstwa protokołu BLE KalkMate (docs/ble-protocol.md):
// ramki, CRC32, reasemblacja CTRL, strumienie z oknem, RPC i modele JSON.
// Tylko Foundation — kompiluje się i testuje także na Linuksie (`swift test`).
// KMDemo — emulowany kalkulator (strona peryferium) do trybu demo i testów.
import PackageDescription

let package = Package(
    name: "KMProto",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [
        .library(name: "KMProto", targets: ["KMProto"]),
        .library(name: "KMDemo", targets: ["KMDemo"]),
    ],
    targets: [
        .target(name: "KMProto"),
        .target(name: "KMDemo", dependencies: ["KMProto"]),
        .testTarget(name: "KMProtoTests", dependencies: ["KMProto", "KMDemo"]),
    ],
    swiftLanguageVersions: [.v5]
)
