// KalkMate — aplikacja klienta na Androida (BLE z kalkulatorem).
// Moduły:
//  - :kmproto — czysta warstwa protokołu (Kotlin/JVM, bez Androida) + emulowany kalkulator (demo/testy)
//  - :app     — aplikacja Android (Compose, BLE, tunel, OTA)
pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "KalkMate"
include(":kmproto", ":app")
