// Aplikacja klienta KalkMate (Android): parowanie z kalkulatorem po BLE, Internet przez telefon,
// ustawienia, historia/notatki, aktualizacja firmware. Brak analityki, reklam i trackerów.
plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.roborazzi)
}

// Powiadomienia push (FCM): identyfikatory projektu Firebase z właściwości Gradle albo zmiennych środowiskowych
// o tych samych nazwach — bez google-services.json i bez wtyczki google-services. Brak = push wyłączony.
fun fcm(name: String): String {
    val v = providers.gradleProperty(name).orElse(providers.environmentVariable(name)).getOrElse("").trim()
    require(v.matches(Regex("[A-Za-z0-9:._-]*"))) { "$name: niedozwolone znaki" }
    return "\"$v\""
}

android {
    namespace = "pl.kalkmate.app"
    // Compose 1.13 wymaga compileSdk ≥ 37.1 (wersja „minor” platformy).
    compileSdk {
        version = release(37) { minorApiLevel = 2 }
    }

    defaultConfig {
        applicationId = "pl.kalkmate.app"
        minSdk = 26
        targetSdk = 37
        versionCode = 1
        versionName = "1.0.0"
        buildConfigField("String", "FCM_PROJECT_ID", fcm("kmFcmProjectId"))
        buildConfigField("String", "FCM_APP_ID", fcm("kmFcmAppId"))
        buildConfigField("String", "FCM_API_KEY", fcm("kmFcmApiKey"))
        buildConfigField("String", "FCM_SENDER_ID", fcm("kmFcmSenderId"))
        // Logowanie przez Google: identyfikator klienta OAuth typu „Web” (publiczny, nie sekret).
        // `-PkmGoogleWebClientId=…`, gradle.properties albo zmienna KM_GOOGLE_WEB_CLIENT_ID; pusty = przycisk ukryty.
        val googleClientId = (project.findProperty("kmGoogleWebClientId") as String?)?.ifBlank { null }
            ?: providers.environmentVariable("KM_GOOGLE_WEB_CLIENT_ID").orNull ?: ""
        buildConfigField("String", "GOOGLE_WEB_CLIENT_ID", "\"$googleClientId\"")
    }

    buildTypes {
        debug {
            // Errata 9: TYLKO debug — przekierowanie tunelu api.kalkmate.pl → IP komputera z kmmock
            // (`./gradlew assembleDebug -PkmDebugTunnelIp=192.168.1.50`). Biała lista hostów bez zmian.
            buildConfigField("String", "DEBUG_TUNNEL_IP", "\"${project.findProperty("kmDebugTunnelIp") ?: ""}\"")
        }
        release {
            buildConfigField("String", "DEBUG_TUNNEL_IP", "\"\"")
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    testOptions {
        unitTests {
            isIncludeAndroidResources = true
            all { it.systemProperty("robolectric.pixelCopyRenderMode", "hardware") }
        }
    }

    lint {
        abortOnError = true
        warningsAsErrors = false
        checkDependencies = false
        // Nowe wersje bibliotek pojawiają się częściej niż wydania aplikacji — nie blokujemy CI.
        disable += setOf("GradleDependency", "NewerVersionAvailable", "AndroidGradlePluginVersion", "OldTargetApi")
    }
}

dependencies {
    implementation(project(":kmproto"))
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.lifecycle.service)
    implementation(libs.androidx.work.runtime.ktx)
    implementation(libs.androidx.biometric)
    implementation(libs.androidx.fragment.ktx)
    // Tylko dostarczanie powiadomień push — bez Firebase Analytics i Crashlytics.
    implementation(libs.firebase.messaging)
    implementation(libs.androidx.credentials)
    implementation(libs.androidx.credentials.play)
    implementation(libs.googleid)
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.ui.graphics)
    implementation(libs.compose.ui.tooling.preview)
    implementation(libs.compose.material3)
    debugImplementation(libs.compose.ui.tooling)
    debugImplementation(libs.compose.ui.test.manifest)

    testImplementation(libs.junit)
    testImplementation(libs.kotlinx.coroutines.test)
    testImplementation(libs.robolectric)
    testImplementation(libs.roborazzi)
    testImplementation(libs.roborazzi.compose)
    testImplementation(libs.roborazzi.junit.rule)
    testImplementation(libs.androidx.test.core)
    testImplementation(libs.androidx.test.ext.junit)
    testImplementation(platform(libs.compose.bom))
    testImplementation(libs.compose.ui.test.junit4)
}
