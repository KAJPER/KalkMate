import { RENTAL_RETURN_LOCKER, RENTAL_RETURN_LOCKER_TEXT } from "@/lib/content/rentalCharges";
import { body, ctaButton, escHtml, eyebrowBlock, headline, infoRow, infoTable, lead, shell } from "./layout";

// ---------------------------------------------------------------------------
// Wypozyczenia (lib/rentals.ts) — tylko PL (najem tylko z dostawa w Polsce)
// ---------------------------------------------------------------------------
export interface RentalEmailData {
  customerName: string;
  rentalNumber: string;
  days: number;
  fee: string;       // sformatowana kwota, np. "149 zł"
  deposit: string;   // "300 zł" albo "0 zł"
  endDate?: string;  // "12.12.2026"
  pickupPoint?: string;
}

export const RENTAL_EMAIL_SUBJECTS = {
  paid: "Wypożyczenie opłacone – KalkMate",
  reminder: "Najem kalkulatora kończy się wkrótce – KalkMate",
  overdue: "Termin najmu minął — odeślij kalkulator – KalkMate",
  identityApproved: "Tożsamość potwierdzona — dokończ wypożyczenie – KalkMate",
  started: "Najem kalkulatora rozpoczęty – KalkMate",
  charge: (rentalNumber: string) => `Rozliczenie zwrotu kalkulatora ${rentalNumber} – KalkMate`,
};

export function rentalPaidEmail(d: RentalEmailData): string {
  const inner = `
    ${eyebrowBlock("Wypożyczenie · Opłacone")}
    ${headline("Kalkulator jest Twój na czas najmu.", "na czas najmu")}
    ${lead(`Cześć ${escHtml(d.customerName)}, dziękujemy — płatność za wypożyczenie <strong>${escHtml(d.rentalNumber)}</strong> dotarła.`)}
    ${infoTable([
      infoRow("Okres najmu", `${d.days} dni`),
      infoRow("Opłata za najem", escHtml(d.fee)),
      infoRow("Kaucja (zwrotna)", escHtml(d.deposit)),
      d.pickupPoint ? infoRow("Paczkomat", escHtml(d.pickupPoint)) : "",
    ].join(""))}
    ${body("Wyślemy kalkulator w ciągu 1–2 dni roboczych — dostaniesz maila z numerem przesyłki. Okres najmu liczymy od dnia, w którym odbierzesz paczkę z Paczkomatu — dostaniesz wtedy maila z datą końca najmu.")}
    ${body(`Po zakończeniu najmu odeślij kalkulator wyłącznie przesyłką InPost do: ${RENTAL_RETURN_LOCKER_TEXT}, odbiorca: KalkMate, tel. ${RENTAL_RETURN_LOCKER.phone} — w oryginalnym pudełku, z kablem USB-C i instrukcją. Kaucję zwracamy w ciągu 7 dni od otrzymania sprawnego, kompletnego kalkulatora. Braki i uszkodzenia rozliczamy według cennika w regulaminie.`)}
    ${ctaButton("Regulamin wypożyczeń", "https://kalkmate.pl/regulamin#wypozyczenie")}
  `;
  return shell(inner, "pl");
}

export function rentalStartedEmail(d: RentalEmailData): string {
  const inner = `
    ${eyebrowBlock("Wypożyczenie · Start najmu")}
    ${headline("Najem właśnie się zaczął.", "się zaczął")}
    ${lead(`Cześć ${escHtml(d.customerName)}, widzimy, że odebrałeś paczkę z kalkulatorem — wypożyczenie <strong>${escHtml(d.rentalNumber)}</strong> trwa od dziś.`)}
    ${infoTable([
      infoRow("Okres najmu", `${d.days} dni`),
      d.endDate ? infoRow("Najem trwa do", `<strong>${escHtml(d.endDate)}</strong>`) : "",
    ].join(""))}
    ${body(`Po tej dacie AI w kalkulatorze wyłączy się automatycznie, a kalkulator odeślij przesyłką InPost do: ${RENTAL_RETURN_LOCKER_TEXT}, odbiorca: KalkMate, tel. ${RENTAL_RETURN_LOCKER.phone} (w oryginalnym pudełku, z kablem i instrukcją). Kilka dni przed końcem przypomnimy Ci mailem.`)}
    ${body("Chcesz przedłużyć? Odpisz na tego maila.")}
  `;
  return shell(inner, "pl");
}

export function rentalIdentityApprovedEmail(d: { customerName: string; rentalNumber: string; payUrl: string; fee: string }): string {
  const inner = `
    ${eyebrowBlock("Wypożyczenie · Tożsamość potwierdzona")}
    ${headline("Możesz wypożyczyć bez kaucji.", "bez kaucji")}
    ${lead(`Cześć ${escHtml(d.customerName)}, weryfikacja tożsamości dla wypożyczenia <strong>${escHtml(d.rentalNumber)}</strong> zakończyła się pozytywnie.`)}
    ${body(`Zostało tylko opłacić najem: <strong>${escHtml(d.fee)}</strong>, bez kaucji. Jeśli płatność już zrobiłeś, zignoruj tę wiadomość.`)}
    ${ctaButton("Zapłać za najem", escHtml(d.payUrl))}
  `;
  return shell(inner, "pl");
}

export function rentalReminderEmail(d: RentalEmailData, overdue: boolean): string {
  const inner = overdue
    ? `
    ${eyebrowBlock("Wypożyczenie · Termin minął")}
    ${headline("Czas oddać kalkulator.", "oddać")}
    ${lead(`Cześć ${escHtml(d.customerName)}, najem <strong>${escHtml(d.rentalNumber)}</strong> zakończył się ${escHtml(d.endDate || "")}. Funkcje AI w kalkulatorze są już wyłączone.`)}
    ${body(`Odeślij kalkulator wyłącznie przesyłką InPost do: ${RENTAL_RETURN_LOCKER_TEXT}, odbiorca: KalkMate, tel. ${RENTAL_RETURN_LOCKER.phone} — w oryginalnym pudełku, z kablem USB-C i instrukcją. Po otrzymaniu sprawnego, kompletnego kalkulatora zwrócimy kaucję.`)}
    ${body("Chcesz zatrzymać go dłużej? Odpisz na tego maila — przedłużymy najem.")}
    ${body("Za każdy dzień opóźnienia w odesłaniu naliczamy opłatę zgodnie z regulaminem wypożyczeń.")}
  `
    : `
    ${eyebrowBlock("Wypożyczenie · Przypomnienie")}
    ${headline("Najem kończy się za kilka dni.", "za kilka dni")}
    ${lead(`Cześć ${escHtml(d.customerName)}, wypożyczenie <strong>${escHtml(d.rentalNumber)}</strong> trwa do <strong>${escHtml(d.endDate || "")}</strong>. Po tej dacie AI w kalkulatorze wyłączy się automatycznie.`)}
    ${body(`Chcesz przedłużyć? Odpisz na tego maila. Jeśli nie — po tej dacie odeślij kalkulator wyłącznie przesyłką InPost do: ${RENTAL_RETURN_LOCKER_TEXT}, odbiorca: KalkMate, tel. ${RENTAL_RETURN_LOCKER.phone}, w oryginalnym pudełku, z kablem USB-C i instrukcją, a zwrócimy kaucję. Braki i uszkodzenia rozliczamy według cennika w regulaminie.`)}
  `;
  return shell(inner, "pl");
}

export interface RentalChargeEmailData {
  customerName: string;
  rentalNumber: string;
  lines: { label: string; qty: number; unit: string; total: string }[];
  total: string;
  note: string;
  payUrl: string;
  dueDate: string;   // "23.12.2026"
  photoCount: number;
}

// Obciazenie najemcy za braki / uszkodzenia (lib/rentalChargesServer.ts).
// Regulamin wymaga: podstawa, wysokosc, zdjecia (w zalacznikach).
export function rentalChargeEmail(d: RentalChargeEmailData): string {
  const rows = d.lines
    .map((l) => infoRow(escHtml(l.qty > 1 ? `${l.label} × ${l.qty} (po ${l.unit})` : l.label), escHtml(l.total)))
    .join("") + infoRow("<strong>Razem do zapłaty</strong>", `<strong>${escHtml(d.total)}</strong>`);
  const inner = `
    ${eyebrowBlock("Wypożyczenie · Rozliczenie zwrotu")}
    ${headline("Rozliczenie zwróconego kalkulatora.", "zwróconego kalkulatora")}
    ${lead(`Cześć ${escHtml(d.customerName)}, kalkulator z wypożyczenia <strong>${escHtml(d.rentalNumber)}</strong> dotarł do nas. Przy przyjęciu zwrotu stwierdziliśmy braki lub uszkodzenia, za które zgodnie z regulaminem wypożyczeń obciążamy Najemcę:`)}
    ${infoTable(rows)}
    ${d.note ? body(`<strong>Opis:</strong> ${escHtml(d.note).replace(/\r?\n/g, "<br>")}`) : ""}
    ${d.photoCount ? body(`Zdjęcia stanu kalkulatora przy przyjęciu zwrotu (${d.photoCount}) są w załącznikach.`) : ""}
    ${body(`Podstawa: regulamin sklepu, § Wypożyczenie kalkulatora (obowiązek zwrotu kompletnego, sprawnego kalkulatora oraz opłaty za braki, uszkodzenia z winy Najemcy i opóźnienie w odesłaniu). Prosimy o wpłatę do <strong>${escHtml(d.dueDate)}</strong> — BLIK-iem lub przelewem przez Przelewy24:`)}
    ${ctaButton(escHtml(`Zapłać ${d.total}`), escHtml(d.payUrl))}
    ${body("Jeśli nie zgadzasz się z rozliczeniem albo możesz wykazać, że rzeczywisty koszt jest niższy, odpisz na tego maila przed terminem płatności — rozpatrzymy to indywidualnie.")}
    ${ctaButton("Regulamin wypożyczeń", "https://kalkmate.pl/regulamin#wypozyczenie")}
  `;
  return shell(inner, "pl");
}
