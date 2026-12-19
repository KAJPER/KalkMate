import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { prisma } from "@/lib/db";
import { sendMail, CONTACT_EMAIL } from "@/lib/mailer";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { EMAIL_MAX_LENGTH, EMAIL_RE } from "@/lib/auth";
import { escHtml } from "@/lib/email-templates/layout";
import { flowEmail } from "@/lib/email-templates/flows";
import { B2B_KINDS as KINDS, B2B_MODES as MODES, validNip, type B2bMode as Mode } from "@/lib/b2bInquiry";

// Zapytania B2B z /dla-szkol (szkoly, korepetytorzy, szkoly jezykowe).
// 1) walidacja + honeypot + rate limit, 2) zapis w B2bInquiry (raw SQL,
// idempotentne CREATE), 3) mail na kontakt@ z replyTo = klient (trafia do
// Poczty w adminie), 4) potwierdzenie do klienta — mail SERWISOWY, bez
// tresci promocyjnych.


let _ready = false;
async function ensureB2bTable(): Promise<void> {
  if (_ready) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "B2bInquiry" (
      "id"          TEXT PRIMARY KEY,
      "institution" TEXT NOT NULL,
      "kind"        TEXT,
      "nip"         TEXT,
      "contactName" TEXT NOT NULL,
      "email"       TEXT NOT NULL,
      "phone"       TEXT NOT NULL,
      "quantity"    INTEGER NOT NULL,
      "mode"        TEXT NOT NULL,
      "message"     TEXT,
      "ip"          TEXT,
      "status"      TEXT NOT NULL DEFAULT 'new',
      "mailOk"      INTEGER NOT NULL DEFAULT 0,
      "createdAt"   TEXT NOT NULL
    )`);
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "B2bInquiry_created" ON "B2bInquiry" ("createdAt")`);
  _ready = true;
}

const clean = (v: unknown, max: number) => String(v ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim().slice(0, max);
const oneLine = (v: unknown, max: number) => clean(v, max).replace(/[\r\n]+/g, " ");

const bad = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return bad("Niepoprawne dane.");

    // Honeypot: pole niewidoczne dla ludzi. Bot dostaje "ok", nic nie zapisujemy.
    if (clean(body.website, 200)) return NextResponse.json({ ok: true });

    const institution = oneLine(body.institution, 200);
    const kindRaw = oneLine(body.kind, 60);
    const kind = (KINDS as readonly string[]).includes(kindRaw) ? kindRaw : "inne";
    const nipRaw = oneLine(body.nip, 20);
    const contactName = oneLine(body.name, 120);
    const email = oneLine(body.email, EMAIL_MAX_LENGTH + 1).toLowerCase();
    const phone = oneLine(body.phone, 30);
    const quantity = Number(body.quantity);
    const mode = String(body.mode ?? "") as Mode;
    const message = clean(body.message, 4000);

    if (institution.length < 2) return bad("Podaj nazwę instytucji.");
    if (contactName.length < 2) return bad("Podaj imię i nazwisko osoby kontaktowej.");
    if (!email || email.length > EMAIL_MAX_LENGTH || !EMAIL_RE.test(email)) return bad("Niepoprawny adres e-mail.");
    if (!/^\+?[\d\s()-]{7,20}$/.test(phone) || phone.replace(/\D/g, "").length < 7) return bad("Niepoprawny numer telefonu.");
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10_000) return bad("Liczba sztuk: od 1 do 10 000.");
    if (!Object.hasOwn(MODES, mode)) return bad("Wybierz: zakup, wynajem lub „jeszcze nie wiem”.");
    let nip: string | null = null;
    if (nipRaw) {
      nip = validNip(nipRaw);
      if (!nip) return bad("Niepoprawny NIP (10 cyfr). Pole jest opcjonalne — możesz je zostawić puste.");
    }

    const ip = clientIp(req);
    const rlMin = rateLimit(`b2b:${ip}`, 2, 60_000);
    const rlDay = rlMin.ok ? rateLimit(`b2b-d:${ip}`, 10, 24 * 60 * 60_000) : rlMin;
    if (!rlMin.ok || !rlDay.ok) return bad("Za dużo zapytań. Spróbuj za chwilę.", 429);

    await ensureB2bTable();
    const id = randomUUID();
    const now = new Date();
    await prisma.$executeRaw`
      INSERT INTO "B2bInquiry" ("id", "institution", "kind", "nip", "contactName", "email", "phone", "quantity", "mode", "message", "ip", "createdAt")
      VALUES (${id}, ${institution}, ${kind}, ${nip}, ${contactName}, ${email}, ${phone}, ${quantity}, ${mode}, ${message || null}, ${ip}, ${now.toISOString()})`;

    const row = (k: string, v: string) =>
      `<tr><td style="padding:8px 0;border-bottom:1px solid #2A2A2A;font-family:'JetBrains Mono',monospace;font-size:11px;letter-spacing:0.1em;text-transform:uppercase;color:#6B6863;">${k}</td>` +
      `<td style="padding:8px 0;border-bottom:1px solid #2A2A2A;text-align:right;color:#F2EDE3;">${escHtml(v)}</td></tr>`;
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"></head>
<body style="margin:0;padding:24px;background:#0B0B0B;font-family:'Inter',sans-serif;color:#F2EDE3;">
<div style="max-width:600px;margin:0 auto;background:#141414;border:1px solid #2A2A2A;padding:28px;">
  <div style="border-bottom:1px solid #2A2A2A;padding-bottom:14px;margin-bottom:18px;">
    <span style="font-family:'JetBrains Mono',monospace;font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#D8FF3D;font-weight:700;">/B2B &middot; kalkmate.pl/dla-szkol</span>
  </div>
  <h1 style="margin:0 0 16px 0;font-size:24px;font-weight:800;">Zapytanie B2B: ${escHtml(institution)}</h1>
  <table style="width:100%;margin:18px 0;">
    ${row("Instytucja", institution)}${row("Typ", kind)}${row("NIP", nip ?? "—")}${row("Osoba", contactName)}
    ${row("E-mail", email)}${row("Telefon", phone)}${row("Liczba sztuk", String(quantity))}${row("Forma", MODES[mode])}
  </table>
  <div style="margin-top:20px;padding:18px;background:#0B0B0B;border-left:3px solid #D8FF3D;white-space:pre-wrap;font-size:14.5px;line-height:1.6;">${escHtml(message || "(bez wiadomości)")}</div>
  <p style="margin-top:24px;font-family:'JetBrains Mono',monospace;font-size:10px;color:#6B6863;letter-spacing:0.15em;text-transform:uppercase;">ID: ${id} &middot; IP: ${escHtml(ip)} &middot; ${now.toISOString()}</p>
</div></body></html>`;

    const r = await sendMail({
      to: CONTACT_EMAIL,
      subject: `[B2B] ${institution} — ${quantity} szt. (${MODES[mode]})`,
      html,
      replyTo: email,
    });
    if (r.ok) await prisma.$executeRaw`UPDATE "B2bInquiry" SET "mailOk" = 1 WHERE "id" = ${id}`;
    else console.error("[b2b-inquiry] mail do kontakt@ nieudany:", r.error, "id:", id);

    // Potwierdzenie (serwisowe, bez oferty). Max 3 na adres na dobe — formularz
    // nie moze sluzyc do zasypywania cudzych skrzynek.
    if (rateLimit(`b2b-ack:${email}`, 3, 24 * 60 * 60_000).ok) {
      const ack = await sendMail({
        to: email,
        subject: "Otrzymaliśmy Twoje zapytanie — KalkMate dla instytucji",
        html: flowEmail({
          locale: "pl",
          preheader: "Odpowiemy zwykle w ciągu 2 dni roboczych.",
          eyebrow: "Zapytanie B2B",
          title: "Dziękujemy za zapytanie",
          body: [
            `Dzień dobry, otrzymaliśmy zapytanie dla instytucji **${institution}** (${quantity} szt., ${MODES[mode].toLowerCase()}).`,
            "Odpowiemy zwykle w ciągu 2 dni roboczych na ten adres e-mail. Jeśli chcesz coś dopisać, po prostu odpowiedz na tę wiadomość.",
            "Jeśli to nie Ty wysłałeś(-aś) to zapytanie, zignoruj tę wiadomość.",
          ].join("\n\n"),
          footerNote: "Wiadomość serwisowa wysłana w odpowiedzi na formularz kalkmate.pl/dla-szkol.",
        }),
        replyTo: CONTACT_EMAIL,
      });
      if (!ack.ok) console.error("[b2b-inquiry] potwierdzenie nieudane:", ack.error);
    }

    if (!r.ok) return bad("Zapisaliśmy zapytanie, ale nie udało się wysłać powiadomienia. Napisz też na kontakt@kalkmate.pl.", 502);
    return NextResponse.json({ ok: true, id });
  } catch (e) {
    console.error("[b2b-inquiry]", e);
    return bad("Błąd serwera. Spróbuj ponownie lub napisz na kontakt@kalkmate.pl.", 500);
  }
}
