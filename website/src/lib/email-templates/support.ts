// Potwierdzenie przyjęcia reklamacji.

import { C, FONT_MONO, body, escHtml, eyebrowBlock, headline, infoRow, infoTable, lead, shell } from "./layout";

// Potwierdzenie przyjęcia reklamacji (formularz /reklamacja → /api/contact).
// Tylko PL — formularz jest po polsku. Treść od klienta ograniczona do minimum
// (numer zamówienia, żądanie z listy), żeby formularza nie dało się użyć do
// wysyłania dowolnych treści na cudze adresy z naszej domeny.
export interface ComplaintAckData {
  ticket: string;        // numer zgłoszenia, np. RK-20261016-7K3QX
  receivedAt: string;    // sformatowana data przyjęcia
  deadline: string;      // sformatowana data, do której odpowiemy (14 dni)
  orderNumber?: string;
  demand?: string;       // żądanie (tylko wartość z listy w formularzu)
}

export const COMPLAINT_ACK_SUBJECT = (ticket: string) => `Przyjęliśmy reklamację ${ticket} – KalkMate`;

export function complaintAckEmail(d: ComplaintAckData): string {
  const rows =
    infoRow("Numer zgłoszenia", `<strong style="color:${C.signal};font-family:${FONT_MONO};">${escHtml(d.ticket)}</strong>`) +
    infoRow("Data przyjęcia", escHtml(d.receivedAt)) +
    infoRow("Odpowiemy do", escHtml(d.deadline)) +
    (d.orderNumber ? infoRow("Zamówienie", escHtml(d.orderNumber)) : "") +
    (d.demand ? infoRow("Żądanie", escHtml(d.demand)) : "");
  const inner = `
    ${eyebrowBlock("Reklamacja · Potwierdzenie")}
    ${headline("Przyjęliśmy zgłoszenie.", "zgłoszenie")}
    ${lead("Dziękujemy — Twoja reklamacja dotarła do nas. Rozpatrzymy ją i odpowiemy na ten adres e-mail najpóźniej w ciągu 14 dni kalendarzowych od daty przyjęcia (art. 7a ustawy o prawach konsumenta).")}
    ${infoTable(rows)}
    ${body("Zdjęcia lub nagranie wady możesz dosłać w odpowiedzi na tę wiadomość — podaj w niej numer zgłoszenia.")}
    ${body(`<span style="color:${C.paperDim};">Jeśli to nie Ty wysyłałeś(-aś) zgłoszenie, zignoruj tę wiadomość albo napisz do nas na kontakt@kalkmate.pl.</span>`)}
  `;
  return shell(inner, "pl", { footerLabel: "Wiadomość automatyczna" });
}
