// Tresc checkboxa zgody marketingowej w publicznym zapisie (ExitIntentSignup).
// Plik bez zaleznosci serwerowych — importowany w komponencie klienckim.
// PL MUSI byc identyczne z CONSENT_TEXT w lib/newsletter.ts (bez prefiksu
// wersji "v1: ") — to ten tekst zapisujemy jako dowod zgody; pilnuje tego
// test tests/mailing-welcome.test.ts. EN/DE to tlumaczenia tej samej tresci.

export const SIGNUP_CONSENT_LABEL: Record<"pl" | "en" | "de", string> = {
  pl: "Chcę dostawać e-mailem informacje o nowościach, promocjach i kuponach KalkMate (newsletter). Zgodę mogę wycofać w każdej chwili.",
  en: "Send me KalkMate news, promotions and coupons by email (newsletter). I can withdraw this consent at any time.",
  de: "Ich möchte Neuigkeiten, Aktionen und Gutscheine von KalkMate per E-Mail erhalten (Newsletter). Ich kann diese Einwilligung jederzeit widerrufen.",
};
