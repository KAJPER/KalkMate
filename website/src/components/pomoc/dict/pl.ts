// Słownik strony /pomoc — polski.

import type { Dict } from "../types";
import { POMOC_FAQS } from "@/components/pomocFaqData";

export const pl: Dict = {
  metaTitle: "Pomoc i instrukcja obsługi — KalkMate",
  metaDesc:
    "Instrukcja obsługi kalkulatora KalkMate: pierwsze uruchomienie, konfiguracja WiFi, tryb AI, rozwiązywanie problemów i historia firmware.",
  navHome: "← Strona główna",
  navPanel: "Panel",
  heroEyebrow: "[ pomoc ] · v3.0",
  heroTitleLine1: "Pomoc &",
  heroTitleAccent: "dokumentacja",
  heroDesc: (v) =>
    `Wszystko czego potrzebujesz żeby zacząć: instrukcja, wideo, FAQ i kontakt do nas. Materiały zaktualizowane dla firmware v${v}.`,
  sections: [
    { id: "start", label: "01 · Pierwsze uruchomienie" },
    { id: "klawiatura", label: "02 · Nawigacja klawiaturą" },
    { id: "ai", label: "03 · Tryb AI" },
    { id: "notatki", label: "04 · Notatki i sprawdziany" },
    { id: "bateria", label: "05 · Bateria i ładowanie" },
    { id: "ota", label: "06 · Aktualizacje (OTA)" },
    { id: "problemy", label: "07 · Rozwiązywanie problemów" },
    { id: "faq", label: "08 · FAQ" },
    { id: "changelog", label: "09 · Changelog firmware" },
    { id: "kontakt", label: "10 · Kontakt" },
  ],
  s1: {
    eyebrow: "01 · Start", title: "Pierwsze uruchomienie.", accent: "uruchomienie",
    videoLabel: "Wideo: pierwsze uruchomienie",
    steps: [
      { title: "Naładuj", body: "Gniazdo USB-C jest pod tylną obudową: odkręć 2 śrubki u góry z tyłu i podważ obudowę od góry. Podłącz dołączony kabel do ładowarki ≥5V/1A. Podczas ładowania na płytce świeci czerwona dioda, pełne ładowanie trwa ~2h. W środku nie dotykaj niczego poza gniazdem." },
      { title: "Włącz", body: "Przesuń suwak „F 5/4 CUT” nad klawiszem MC w prawo. Po ~2s zobaczysz ekran powitalny KalkMate, a następnie **ekran kalkulatora** (cyfrowy wyświetlacz)." },
      { title: "Wejdź do menu AI", body: "Na klawiaturze kalkulatora wpisz **kod odblokowujący** (domyślnie `1111`) — same cyfry, bez operatorów między nimi. Ekran na chwilę pokaże „AI\" i otworzy menu główne. Dopiero teraz dostępne są Ustawienia i inne funkcje." },
      { title: "Skonfiguruj WiFi", body: "Ustawienia → WiFi i konto → Sieć WiFi → wybierz sieć z listy → wpisz hasło (klawiatura ekranowa). To wymagane do działania AI, sync notatek i OTA." },
      { title: "Sparuj konto", body: "Załóż konto na kalkmate.pl (potwierdź email). Na kalkulatorze: Ustawienia → WiFi i konto → Device ID + QR — zarejestruje się na serwerze i wyświetli QR do skanowania. W panelu kalkmate.pl potwierdź sparowanie. Bez tego — kalkulator działa w trybie offline." },
    ],
  },
  s2: {
    eyebrow: "02 · Klawiatura", title: "Nawigacja klawiszami.", accent: "klawiszami",
    intro: "Klawiatura ma 27 klawiszy w układzie 5×6. W menu/ustawieniach poruszasz się **numpadem**:",
    note: "W trybie **kalkulatora** klawisze cyfr/operatorów działają normalnie (5 = piątka, 4 = czwórka itd.). Numpad jako nawigacja działa tylko w menu i ustawieniach.",
    videoLabel: "Nawigacja klawiaturą ekranową AI",
    legend: { nav: "NAWIGACJA", panic: "PANIC", standard: "STANDARD" },
    keyRows: [
      { key: "8", desc: "W górę" },
      { key: "2", desc: "W dół" },
      { key: "4", desc: "W lewo" },
      { key: "6", desc: "W prawo" },
      { key: "5", desc: "OK / Zatwierdź", accent: true },
      { key: "C/CE", desc: "Wstecz / Anuluj" },
      { key: "MU", desc: "PANIC — natychmiastowy powrót do kalkulatora", accent: true },
      { key: "▶", desc: "W kalkulatorze: backspace" },
    ],
  },
  s3: {
    eyebrow: "03 · Tryb AI", title: "Rozwiązywanie zadań.", accent: "zadań",
    intro: "KalkMate wysyła Twoje zadanie do AI (model Gemini przez nasz serwer) i zwraca rozwiązanie krok po kroku. Działa dla **matematyki, fizyki, chemii, biologii**.",
    steps: [
      { title: "Wpisz kod AI", body: "W trybie kalkulatora wpisz 4 cyfry (domyślnie `1111`) bez żadnej operacji między cyframi. Otworzy się menu AI." },
      { title: "Wybierz tryb", body: "**Zdjęcie** — skieruj kamerę na zadanie. Podgląd live na ekranie (wskaźnik ostrości po prawej), wciśnij `5 (OK)` żeby zrobić zdjęcie i wysłać do AI.\n\n**Tekst** — klawiatura ekranowa QWERTY: 8/4/6/2 = nawigacja, 5 = wybierz znak, zatwierdź przyciskiem ZADANIE (maks. 2000 znaków).\n\n**Historia** — przeglądaj poprzednie rozwiązania (offline). Przycisk → (prawo) otwiera edycję pytania i ponowne wysłanie do AI." },
      { title: "Tryb rozwiązania", body: "W Ustawienia → Rozwiązywanie → Tryb rozwiązań wybierz:", list: ["**Szczegółowy** — krok po kroku z wyjaśnieniami", "**Obliczenia** — same wzory + przejścia", "**Wynik** — sama odpowiedź końcowa"] },
      { title: "Czytanie odpowiedzi", body: "Strzałkami 8 / 2 (góra/dół) scrollujesz długie odpowiedzi. C/CE wraca do menu. Każda odpowiedź jest auto-zapisana w historii." },
    ],
  },
  s4: {
    eyebrow: "04 · Pamięć", title: "Notatki i sprawdziany.", accent: "sprawdziany",
    intro: "KalkMate trzyma do **50 notatek (60 KB)** i **50 sprawdzianów (160 KB)** offline — czytasz je nawet bez WiFi. Edytujesz na kalkmate.pl/panel.",
    steps: [
      { title: "Dodaj na stronie", body: "Wejdź na kalkmate.pl/panel → zakładka Notatki / Sprawdziany → dodaj treść (do 4000 znaków dla notatki, 30 000 dla sprawdzianu). LaTeX i markdown wspierane." },
      { title: "Sync do kalkulatora", body: "Na kalkulatorze: Menu → Notatki → klik strzałka w dół (sync). Wymaga WiFi. Pobiera wszystko z konta." },
      { title: "Czytaj offline", body: "Po sync są w pamięci flash kalkulatora — czytasz wszędzie. Format LaTeX automatycznie konwertowany do ASCII na ekranie OLED (∞ jako bitmap, ułamki jako `(a)/(b)`, itd.)." },
    ],
  },
  s5: {
    eyebrow: "05 · Bateria", title: "Ładowanie i bateria.", accent: "Ładowanie",
    note: "Czas pracy zależy od użycia (najwięcej energii zużywa **WiFi i kamera**); poziom baterii w % widać w Ustawienia → Bateria. Krótszy czas usypiania ekranu (np. 1–2 minuty) też oszczędza baterię — Ustawienia → Ekran → Usypianie.",
    body: "**Ładowanie**: gniazdo USB-C jest pod tylną obudową. Odkręć 2 śrubki u góry z tyłu i podważ obudowę od góry. Wystarczy dowolny zasilacz ≥5V/1A (PD nie jest wymagany). Czerwona dioda na płytce świeci podczas ładowania i gaśnie przy 100%. Bateria jest chroniona przed przeładowaniem (MCP73831 + DW01A).",
    stats: [
      { val: "1250", unit: "mAh", label: "Pojemność (LiPo)" },
      { val: "~2", unit: "h", label: "Pełne ładowanie" },
      { val: "3.7", unit: "V", label: "Napięcie nominalne" },
      { val: "USB-C", label: "Złącze ładowania" },
    ],
  },
  s6: {
    eyebrow: "06 · Aktualizacje", title: "OTA — aktualizacje firmware.", accent: "aktualizacje",
    step1Title: "Sprawdź dostępność",
    step1: (v) => `Ustawienia → System → Aktualizacja → OK. Kalkulator pyta serwer, czy jest nowsza wersja niż twoja aktualna (widoczna jako \`v${v}\` itp.).`,
    step2Title: "Zainstaluj",
    step2: "Jeśli jest nowa — pokazuje notes do zmian + przycisk Zainstaluj. Pobiera (~1 MB), flashuje partycję OTA, restartuje. ~1 minuta. Nie odłączaj zasilania podczas update'u.",
    note: "Aktualizacje są **darmowe** i dobrowolne. Stary firmware będzie nadal działał, ale nowe feature'y (np. lepszy LaTeX) wymagają update'u.",
    versionLabel: "/ AKTUALNA WERSJA SERWERA:",
    versionHint: "Sprawdź swoją wersję w Ustawienia → System → Aktualizacja (lub Ustawienia → Informacje → O urządzeniu)",
  },
  s7: {
    eyebrow: "07 · Problemy", title: "Rozwiązywanie problemów.", accent: "problemów",
    problems: [
      { issue: "Ekran się nie włącza / czarny", fix: "1) Sprawdź suwak „F 5/4 CUT” nad klawiszem MC (powinien być przesunięty w prawo). 2) Naładuj 30+ minut — bateria może być zerowa. 3) Jeśli LED ładowania nie świeci po podłączeniu USB-C — uszkodzony kabel/port." },
      { issue: "WiFi nie znajduje sieci / pusta lista", fix: "Ustawienia → WiFi i konto → Sieć WiFi → Skanuj. Jeśli pusto — kalkulator sam resetuje radio przed skanowaniem. Spróbuj jeszcze raz po 5 sekundach. Niektóre sieci 5GHz nie są wspierane (ESP32 = 2.4GHz only)." },
      { issue: "AI Chat: 'AI error 400' lub timeout", fix: "1) Sprawdź WiFi (Ustawienia → WiFi i konto → Status konta — pokaże 'Podłączone'). 2) Konto musi mieć tokeny AI — saldo sprawdzisz i doładujesz w panelu, w zakładce AI. 3) Spróbuj krótszego zadania — limit ~2000 znaków." },
      { issue: "Niektóre klawisze nie reagują", fix: "Ustawienia → Diagnostyka → Test klawiatury. Jeśli klawisz świeci się gdy wciskasz — działa OK (problem w innym miejscu). Jeśli nie świeci — fizyczny problem (zimna lutka, FFC). Pisz przez formularz." },
      { issue: "Notatki/sprawdziany nie syncują", fix: "1) WiFi musi działać. 2) Konto musi być sparowane (Ustawienia → WiFi i konto → Status konta = 'Podłączone'). 3) Na kalkmate.pl/panel sprawdź czy są na koncie. 4) Jeśli za dużo (>50 sprawdzianów lub łącznie >160 KB) — kalkulator nie pobierze wszystkich." },
      { issue: "Boost MT3608 buczy / ekran ma paski", fix: "To problem sprzętowy z kondensatorami ceramicznymi (piezoelektrycznymi). Skontaktuj się przez formularz — wymienimy płytkę w gwarancji." },
    ],
  },
  s8: {
    eyebrow: "08 · FAQ", title: "Często zadawane pytania.", accent: "pytania",
    faqs: POMOC_FAQS.pl,
  },
  s9: {
    eyebrow: "09 · Changelog", title: "Historia firmware.", accent: "firmware",
    intro: "Wszystkie wydane wersje. Update przez Ustawienia → System → Aktualizacja.",
  },
  s10: {
    eyebrow: "10 · Kontakt", title: "Napisz do nas.", accent: "nas",
    intro: "Odpowiadam w ciągu 24h (zwykle szybciej). Możesz też napisać bezpośrednio na kontakt@kalkmate.pl.",
    sentTitle: "/ WYSŁANO",
    sentBody: "Dzięki za wiadomość. Odezwę się jak najszybciej na podany email.",
    sentAgain: "Wyślij kolejną →",
    labelName: "Imię", labelEmail: "Email", labelSubject: "Temat", labelSubjectOptional: "opcjonalny", labelMessage: "Wiadomość",
    placeholderName: "Jan Kowalski", placeholderEmail: "twoj@email.pl", placeholderSubject: "np. Problem z WiFi", placeholderMessage: "Opisz problem albo zadaj pytanie...",
    errorLabel: "/ ERROR", sending: "Wysyłam...", send: "Wyślij wiadomość",
    errSend: "Nie udało się wysłać", errNetwork: "Błąd sieci",
  },
  footerTagline: "Kalkulator z AI",
  footerTerms: "Regulamin",
  footerPrivacy: "Polityka prywatności",
  footerCe: "Deklaracja zgodności CE",
};
