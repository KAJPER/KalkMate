// swift-tools-version:5.9
// KMProto tylko na Foundation, żeby `swift test` działał też na Linuksie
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
