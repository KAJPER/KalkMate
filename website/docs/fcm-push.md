# Powiadomienia push na Androida (Firebase Cloud Messaging)

Aplikacja klienta na Androida (`mobile/android`, `pl.kalkmate.app`). Serwer wysyła
wiadomości przez FCM HTTP v1, bez biblioteki `firebase-admin`.
Kod: `src/lib/fcm.ts` (transport), `src/lib/customerPush.ts` (zdarzenia, wspólne z iOS).
API i format wiadomości: `docs/mobile-api.md`. iPhone: `docs/apns-push.md`.

> **Plik JSON z kluczem konta usługi to sekret.** Kto go ma, może wysyłać powiadomienia do
> wszystkich klientów. Nigdy nie trafia do repozytorium, na czat (także do Claude), do maila
> ani do aplikacji na Androida. Leży tylko na serwerze (i ewentualnie w menedżerze haseł).

## 1. Projekt i aplikacja w Firebase

FCM jest bezpłatne — wystarczy plan Spark, bez karty płatniczej. Nazwy przycisków w konsoli
Google mogą się nieco różnić.

1. Otwórz https://console.firebase.google.com i zaloguj się kontem Google firmy.
2. **Utwórz projekt** (Create a project) → nazwa np. `KalkMate` → **Dalej**.
3. **Google Analytics: wyłącz** przełącznik „Włącz Google Analytics w tym projekcie” → **Utwórz projekt**.
   (Analytics nie jest potrzebne, a polityka prywatności go nie przewiduje.)
4. Na stronie projektu kliknij ikonę **Androida** (Dodaj aplikację):
   - nazwa pakietu: `pl.kalkmate.app` — dokładnie tak, później nie da się jej zmienić,
   - pseudonim: `KalkMate`, odcisk SHA-1: zostaw pusty,
   - **Zarejestruj aplikację**.
5. **Pobierz `google-services.json`** — przyda się w kroku 4. Kolejne kroki kreatora pomiń
   (**Dalej** → **Przejdź do konsoli**).

## 2. Włączenie interfejsu FCM API (V1)

1. Koło zębate obok „Przegląd projektu” → **Ustawienia projektu** → zakładka **Cloud Messaging**.
2. **Firebase Cloud Messaging API (V1)** ma mieć stan **Włączono** (Enabled).
   Jeśli nie: menu ⋮ → **Zarządzaj interfejsem API w konsoli Google Cloud** → **Włącz**.
3. Starszego „Cloud Messaging API (Legacy)” nie włączaj.
4. Zanotuj **Identyfikator nadawcy** (Sender ID) z tej strony.

## 3. Klucz konta usługi na serwerze

1. **Ustawienia projektu** → zakładka **Konta usługi** (Service accounts) → **Wygeneruj nowy klucz
   prywatny** → **Wygeneruj klucz**. Pobierze się plik `kalkmate-…-firebase-adminsdk-….json`.
2. Wgraj go na serwer poza katalog repozytorium (w PowerShell na komputerze; podstaw swój adres i nazwę pliku):

   ```bash
   scp "kalkmate-xxxx-firebase-adminsdk-xxxx.json" ubuntu@SERWER:/home/ubuntu/kalkulator/secrets/fcm-service-account.json
   ```

3. Na serwerze ogranicz dostęp (właścicielem ma być użytkownik, na którym działa strona):

   ```bash
   chmod 700 /home/ubuntu/kalkulator/secrets
   chmod 600 /home/ubuntu/kalkulator/secrets/fcm-service-account.json
   ```

4. W pliku `.env` strony dopisz:

   ```bash
   FCM_SERVICE_ACCOUNT_PATH=/home/ubuntu/kalkulator/secrets/fcm-service-account.json
   ```

   Zamiast ścieżki można podać treść: `FCM_SERVICE_ACCOUNT=<wynik polecenia: base64 -w0 plik.json>`
   (albo JSON w jednej linii). Gdy ustawione są obie zmienne, liczy się ścieżka.
5. Zrestartuj usługę strony — konfiguracja jest czytana raz, po starcie.
6. Usuń plik z folderu Pobrane na komputerze.

Serwer musi mieć wyjście HTTPS do `oauth2.googleapis.com` i `fcm.googleapis.com`.

## 4. Wartości do buildu aplikacji na Androida

Te cztery wartości są **publiczne** (i tak są zapisane w każdym APK) — można je podać w czacie
i wpisać do konfiguracji buildu:

| Wartość | Gdzie w konsoli | Pole w `google-services.json` |
|---|---|---|
| Project ID | Ustawienia projektu → Ogólne → Identyfikator projektu | `project_info.project_id` |
| Application ID | Ustawienia projektu → Ogólne → Twoje aplikacje → Identyfikator aplikacji (`1:…:android:…`) | `client[0].client_info.mobilesdk_app_id` |
| API key | `google-services.json` | `client[0].api_key[0].current_key` |
| Sender ID | Ustawienia projektu → Cloud Messaging → Identyfikator nadawcy | `project_info.project_number` |

Nie pomyl plików: `google-services.json` (dla aplikacji, publiczny) to co innego niż klucz
konta usługi z kroku 3 (ma pole `private_key` — sekret).

Zalecane: w https://console.cloud.google.com → **Interfejsy API i usługi** → **Dane logowania**
ogranicz klucz API do aplikacji `pl.kalkmate.app` (z odciskiem SHA-1 podpisu z Google Play).
Najpierw sprawdź, że powiadomienia działają bez ograniczenia.

## 5. Sprawdzenie

1. Zaloguj się w aplikacji na Androidzie, zgódź się na powiadomienia.
2. Konto → Powiadomienia push → wyślij testowe powiadomienie. Odpowiedź API: `sent: 1`;
   `skipped: "not_configured"` oznacza brak klucza na serwerze.

Bez konfiguracji serwer zapisuje przy pierwszym użyciu jeden wpis `[fcm] … powiadomienia na
Androida wylaczone`, a strona i powiadomienia na iPhone'a działają normalnie.

## 6. Diagnostyka (logi serwera)

Tokenów i klucza nie ma w logach — telefon jest oznaczony skrótem `#xxxxxxxx`.

| Wpis | Znaczenie |
|---|---|
| `[fcm] nie mozna odczytac FCM_SERVICE_ACCOUNT_PATH (ENOENT / EACCES)` | zła ścieżka / brak uprawnień do pliku |
| `[fcm] nie udalo sie pobrac tokenu OAuth: 400 invalid_grant` | klucz usunięty w konsoli albo zły zegar serwera |
| `403 PERMISSION_DENIED` | FCM API (V1) wyłączone (krok 2) albo konto usługi bez uprawnień |
| `403 SENDER_ID_MISMATCH` | aplikacja zbudowana z wartościami innego projektu Firebase (krok 4) |
| `404 UNREGISTERED` | aplikacja odinstalowana albo token wygasł — token usuwany, aplikacja zarejestruje nowy |
| `429` / `503` | limit lub chwilowa awaria Google — serwer ponawia do 3 razy |

## 7. Wyciek albo wymiana klucza

1. Wygeneruj nowy klucz (krok 3), podmień plik na serwerze, zrestartuj stronę, wyślij test.
2. Usuń stary: https://console.cloud.google.com → **Administracja** → **Konta usługi** →
   `firebase-adminsdk-…` → **Klucze** → usuń stary klucz.

Wartości w aplikacji (krok 4) się nie zmieniają.
