import { NextRequest, NextResponse } from "next/server";
import { unsubscribeAbandoned, verifyAbandonedUnsubscribe } from "@/lib/abandonedCheckouts";

// Link "Wypisz sie" z przypomnienia o porzuconej platnosci
// (lib/abandonedCheckouts.ts). Jak /api/newsletter/unsubscribe: GET pokazuje
// przycisk potwierdzenia (skanery linkow w skrzynkach otwieraja linki GET-em),
// POST = faktyczne wypisanie — ten sam URL obsluguje tez przycisk "Wypisz"
// w Gmailu (List-Unsubscribe-Post, RFC 8058). Token = HMAC adresu (linkTokens).

type Lang = "pl" | "en" | "de";

const TX: Record<Lang, {
  invalidTitle: string; invalid: string;
  askTitle: string; ask: (e: string) => string; button: string;
  doneTitle: string; done: (e: string) => string;
}> = {
  pl: {
    invalidTitle: "Nieprawidłowy link",
    invalid: `Napisz do nas: <a href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</a> — wypiszemy Cię ręcznie.`,
    askTitle: "Wypisać się z przypomnień?",
    ask: (e) => `Adres <strong>${e}</strong> nie będzie już dostawać przypomnień o niedokończonych płatnościach KalkMate. Wiadomości o opłaconych zamówieniach nadal będą przychodzić.`,
    button: "Tak, wypisz mnie",
    doneTitle: "Wypisano ✓",
    done: (e) => `Adres <strong>${e}</strong> nie dostanie już przypomnień o niedokończonych płatnościach. Jeśli to pomyłka, napisz na <a href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</a>.`,
  },
  en: {
    invalidTitle: "Invalid link",
    invalid: `Write to us at <a href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</a> and we'll unsubscribe you manually.`,
    askTitle: "Unsubscribe from reminders?",
    ask: (e) => `<strong>${e}</strong> will no longer receive reminders about unfinished KalkMate payments. Emails about paid orders will still arrive.`,
    button: "Yes, unsubscribe me",
    doneTitle: "Unsubscribed ✓",
    done: (e) => `<strong>${e}</strong> will no longer receive reminders about unfinished payments. If this was a mistake, write to <a href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</a>.`,
  },
  de: {
    invalidTitle: "Ungültiger Link",
    invalid: `Schreib uns an <a href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</a> — wir melden dich manuell ab.`,
    askTitle: "Von Erinnerungen abmelden?",
    ask: (e) => `<strong>${e}</strong> erhält keine Erinnerungen mehr an nicht abgeschlossene KalkMate-Zahlungen. E-Mails zu bezahlten Bestellungen kommen weiterhin.`,
    button: "Ja, abmelden",
    doneTitle: "Abgemeldet ✓",
    done: (e) => `<strong>${e}</strong> erhält keine Erinnerungen an nicht abgeschlossene Zahlungen mehr. Falls das ein Versehen war, schreib an <a href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</a>.`,
  },
};

function page(lang: Lang, title: string, inner: string, status = 200) {
  const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · KalkMate</title><meta name="robots" content="noindex">
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0B0B0B;color:#F2EDE3;font-family:Inter,Segoe UI,Roboto,sans-serif;padding:16px}
.c{max-width:440px;width:100%;background:#141414;border:1px solid #2A2A2A;border-bottom:3px solid #D8FF3D;padding:32px 28px;text-align:center}
h1{font-size:22px;margin:0 0 10px}p{color:#9C9890;line-height:1.6;font-size:15px;margin:0 0 18px}
button{background:#D8FF3D;color:#0B0B0B;border:0;padding:14px 26px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;font-size:12px;cursor:pointer;border-radius:4px}
a{color:#F2EDE3}</style></head><body><div class="c">${inner}</div></body></html>`;
  return new NextResponse(html, { status, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function params(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const l = q.get("l") || "";
  const lang: Lang = l === "pl" || l === "de" ? l : "en";
  return { email: (q.get("e") || "").trim().toLowerCase(), token: q.get("t") || "", lang };
}

export async function GET(request: NextRequest) {
  const { email, token, lang } = params(request);
  const tx = TX[lang];
  if (!email || !verifyAbandonedUnsubscribe(email, token)) {
    return page(lang, tx.invalidTitle, `<h1>${tx.invalidTitle}</h1><p>${tx.invalid}</p>`, 400);
  }
  return page(lang, tx.askTitle, `<h1>${tx.askTitle}</h1><p>${tx.ask(esc(email))}</p>
<form method="post"><button type="submit">${tx.button}</button></form>`);
}

export async function POST(request: NextRequest) {
  const { email, token, lang } = params(request);
  const tx = TX[lang];
  if (!email || !verifyAbandonedUnsubscribe(email, token)) {
    return page(lang, tx.invalidTitle, `<h1>${tx.invalidTitle}</h1><p>${tx.invalid}</p>`, 400);
  }
  await unsubscribeAbandoned(email);
  return page(lang, tx.doneTitle, `<h1>${tx.doneTitle}</h1><p>${tx.done(esc(email))}</p>`);
}
