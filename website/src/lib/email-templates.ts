// Email szablony (barrel) — ciemny motyw + lokalizacja we wszystkich językach strony
// (pl | en | de | cs | sk | lt | be | es | pt | fr | it — patrz lib/i18n.ts).
//
// Lokalizacja:
//   "pl" — domyślne (główny rynek; Accept-Language: pl*, brak dopasowania, country=PL/brak)
//   Maile auth (rejestracja, reset hasła, zmiana e-maila): język przeglądarki
//     (Accept-Language) — pierwszy obsługiwany; "be" (białoruski) tylko stąd.
//   Maile zamówień: kraj wysyłki — DE→de, CZ→cs, SK→sk, LT→lt, ES→es, PT→pt,
//     FR/BE/LU→fr, IT→it, pozostałe kraje → en. Białoruś nie jest krajem wysyłki.
//
// Pomocniki do wykrywania:
//   detectLocale(acceptLanguageHeader)  — dla maili auth (request header)
//   localeFromCountry(countryCode)      — dla maili zamówień (Stripe metadata)
//
// WSZYSTKIE dane od klienta/użytkownika (imię, adres, paczkomat, notatki…)
// wstawiamy przez escHtml() — wcześniej imię z formularza zamówienia trafiało
// do HTML maila surowo (audyt 2026-10-16: wstrzykiwanie linków/HTML w mailach
// wysyłanych z naszej domeny).
//
// Podział na moduły (src/lib/email-templates/):
//   locale / layout / translations — wspólne: język, layout HTML + escapowanie, słownik TX
//   orders, shipping, payments     — zamówienia, statusy wysyłki, przypomnienia o płatności
//   auth, support                  — konta (weryfikacja, reset, zmiana e-maila), reklamacje
//   rentals, reviews, newsletter   — wypożyczenia, prośby o opinię, newsletter
//   admin, firmware, subjects      — alerty admina, mail o aktualizacji FW, tematy maili
//
// Ten plik tylko re-eksportuje wszystko, więc dotychczasowe importy
// ("@/lib/email-templates") działają bez zmian.

export { EMAIL_LOCALES, detectLocale, formatMoney, localeFromCountry } from "./email-templates/locale";
export type { EmailLocale } from "./email-templates/locale";
export { escHtml } from "./email-templates/layout";
export { purchaseConfirmationEmail } from "./email-templates/orders";
export { statusCancelledEmail, statusFulfilledEmail, statusInProgressEmail, statusLabelCreatedEmail, statusPackingEmail, statusShippedEmail } from "./email-templates/shipping";
export { PAYMENT_REMINDER_SUBJECT, abandonedCheckoutEmail, abandonedCheckoutSubject, paymentReminderEmail } from "./email-templates/payments";
export type { AbandonedCheckoutData, PaymentReminderData } from "./email-templates/payments";
export { accountExistsEmail, emailChangeConfirmEmail, emailChangeNoticeEmail, passwordResetEmail, verificationEmail } from "./email-templates/auth";
export type { AccountExistsData, EmailChangeData, EmailChangeNoticeData } from "./email-templates/auth";
export { COMPLAINT_ACK_SUBJECT, complaintAckEmail } from "./email-templates/support";
export type { ComplaintAckData } from "./email-templates/support";
export { RENTAL_EMAIL_SUBJECTS, rentalChargeEmail, rentalIdentityApprovedEmail, rentalPaidEmail, rentalReminderEmail, rentalStartedEmail } from "./email-templates/rentals";
export type { RentalChargeEmailData, RentalEmailData } from "./email-templates/rentals";
export { reviewRequestEmail } from "./email-templates/reviews";
export type { ReviewRequestData } from "./email-templates/reviews";
export { newsletterBodyHtml, newsletterEmail } from "./email-templates/newsletter";
export type { NewsletterContent } from "./email-templates/newsletter";
export { adminLockoutAlertEmail } from "./email-templates/admin";
export type { AdminLockoutData } from "./email-templates/admin";
export { fwUpdateNoticeEmail, fwUpdateNoticeSubject } from "./email-templates/firmware";
export type { FwUpdateEmailData } from "./email-templates/firmware";
export { EMAIL_SUBJECTS, orderConfirmationSubject } from "./email-templates/subjects";
