package pl.kalkmate.app

import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Cała aplikacja w trybie demo: powitanie → odblokowanie → zeszyt → konto → odnośniki → rozłączenie. */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "pl-w411dp-h891dp-night-xxhdpi")
class DemoFlowTest {
    @get:Rule val c = createAndroidComposeRule<MainActivity>()

    private fun wait(text: String) = c.waitUntil(10_000) { c.onAllNodesWithText(text, substring = true).fetchSemanticsNodes().isNotEmpty() }
    private fun tap(text: String) { wait(text); c.onAllNodesWithText(text).onFirst().performClick() }
    private fun scrollTo(text: String) = c.onNode(hasScrollToNodeAction()).performScrollToNode(hasText(text))
    private fun tab(name: String) = c.onNode(hasText(name) and SemanticsMatcher.expectValue(androidx.compose.ui.semantics.SemanticsProperties.Role, androidx.compose.ui.semantics.Role.Tab)).performClick()

    @Test fun wholeDemo() {
        tap("Wypróbuj bez kalkulatora")
        wait("W trybie demo kod to 1234.")
        c.onNode(hasSetTextAction()).performTextInput("1234")
        tap("Odblokuj")
        wait("Telefony")

        tab("Zeszyt")
        wait("Zadanie ze zdjęcia")
        tap("Notatki")
        tap("Trygonometria")
        wait("Edycja notatki")
        c.activityRule.scenario.onActivity { it.onBackPressedDispatcher.onBackPressed() }
        wait("Nowa notatka")

        // Demo ma od razu zalogowane przykładowe konto.
        tab("Konto")
        wait("kasia@example.com")
        tap("Zamówienia")
        tap("KM-DEMO-0002")
        wait("Status realizacji")

        // Odnośnik jak z powiadomienia.
        c.activityRule.scenario.onActivity { a -> MainActivity::class.java.getDeclaredMethod("handle", android.content.Intent::class.java).apply { isAccessible = true }.invoke(a, MainActivity.openIntent(a, "tokens")) }
        wait("Rozwiązane zadania")

        c.activityRule.scenario.onActivity { it.onBackPressedDispatcher.onBackPressed() }
        wait("kasia@example.com")
        scrollTo("Profil i logowanie")
        tap("Profil i logowanie")
        scrollTo("Wyloguj się")
        tap("Wyloguj się")
        wait("Nie pamiętam hasła")

        tab("Kalkulator")
        wait("Telefony")
        scrollTo("Rozłącz")
        tap("Rozłącz")
        wait("Wypróbuj bez kalkulatora")
    }
}
