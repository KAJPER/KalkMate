# Wydanie aplikacji iOS (bez Maca)

Workflow `mobile-ios-release` w GitHub Actions buduje aplikację, podpisuje ją i na życzenie wysyła do
App Store Connect. Uruchamia się tylko ręcznie.

## Przygotowanie (raz)

### 1. Konto Apple

1. [developer.apple.com](https://developer.apple.com/account) → Certificates, Identifiers & Profiles →
   Identifiers: ma tam być `pl.kalkmate.app` z włączonymi **Sign In with Apple** i **Push
   Notifications**. Jeśli go nie ma: **+** → App IDs → App → Explicit.
2. [appstoreconnect.apple.com](https://appstoreconnect.apple.com) → Apps → **+** → New App: iOS, język
   polski, Bundle ID `pl.kalkmate.app`, SKU np. `kalkmate-ios`. Bez tego wpisu wysyłka się nie uda.
3. Jeśli na stronie głównej App Store Connect czeka umowa do zaakceptowania, zaakceptuj ją.

### 2. Klucz API

1. App Store Connect → **Users and Access** → **Integrations** → **App Store Connect API** →
   **Team Keys**. Za pierwszym razem właściciel konta klika **Request Access**.
2. **Generate API Key** (albo **+**): nazwa np. `GitHub Actions`, Access: **Admin**. Z niższą rolą
   podpis kończy się błędem „Cloud signing permission error”. Klucz z zakładki Individual nie zadziała.
3. Pobierz plik `.p8` (można to zrobić tylko raz) i zapisz go w menedżerze haseł, nie w folderze repo.
4. Skopiuj **Key ID** (przy kluczu) i **Issuer ID** (nad listą).

Klucz z rolą Admin daje dostęp do całego konta App Store Connect. Gdyby wyciekł, od razu kliknij przy
nim **Revoke** i utwórz nowy.

### 3. Środowisko i sekrety w GitHubie

Zrób to przed pierwszym uruchomieniem, bo inaczej GitHub sam utworzy środowisko bez ochrony.

1. Repo → **Settings** → **Environments** → **New environment** → nazwa `app-store`.
2. **Required reviewers**: dodaj siebie. **Prevent self-review** zostaw wyłączone, bo nie zatwierdzisz
   własnego uruchomienia.
3. **Deployment branches and tags** → **Selected branches and tags** → dodaj `main`.
4. Zapisz reguły, a potem w sekcji **Environment secrets** tego środowiska dodaj:

| Nazwa | Wartość |
|---|---|
| `ASC_KEY_ID` | Key ID |
| `ASC_ISSUER_ID` | Issuer ID |
| `ASC_KEY_P8` | cała zawartość pliku `.p8` z liniami `BEGIN` i `END` (otwórz w Notatniku) |

Wartości wklejaj tylko w tym formularzu. Nigdy na czacie, w pliku, w commicie ani w zgłoszeniu.

## Wydanie

1. Przy nowej wersji dla użytkowników podnieś `MARKETING_VERSION` w `project.yml`. Numeru buildu nie
   ruszaj, workflow nadaje go sam.
2. Repo → **Actions** → **mobile-ios-release** → **Run workflow** → gałąź `main`.
3. Za pierwszym razem zostaw pole wysyłki **niezaznaczone**. Workflow tylko zbuduje i podpisze
   aplikację, a do Apple nie trafi żaden build.
4. GitHub poprosi o zgodę: **Review deployments** → `app-store` → **Approve and deploy**.
5. Gdy przebieg jest zielony, uruchom workflow jeszcze raz z zaznaczonym polem wysyłki.

Kolejną próbę po udanej wysyłce rób przez **Run workflow**, nie **Re-run jobs**. Re-run ma ten sam numer
buildu i Apple go odrzuci.

## TestFlight

- Build pojawia się w App Store Connect → KalkMate → **TestFlight** najpierw jako „Processing”. Apple
  przysyła maila, gdy skończy albo gdy znajdzie problem.
- Testerzy wewnętrzni: utwórz grupę **Internal Testing**, dodaj siebie i build, a potem zainstaluj
  aplikację TestFlight na iPhonie. Recenzja nie jest potrzebna.
- Testerzy zewnętrzni: pierwszy build wersji przechodzi Beta App Review.
- Build w TestFlight działa 90 dni.
- Wysyłka nie publikuje aplikacji w App Store. Do tego trzeba osobno wybrać build w karcie wersji i
  kliknąć **Add for Review**.

## Najczęstsze błędy

| Komunikat | Co zrobić |
|---|---|
| Cloud signing permission error | Klucz nie ma roli Admin. Utwórz nowy i podmień trzy sekrety. |
| ASC_KEY_P8 nie jest poprawnym kluczem | Wklej cały plik `.p8`, razem z pierwszą i ostatnią linią. |
| uprawnienie … oczekiwane … | Włącz tę funkcję w App ID `pl.kalkmate.app` (krok 1). |
| No suitable application records were found | Brakuje aplikacji w App Store Connect (krok 1). |
