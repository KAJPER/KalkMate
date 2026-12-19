import { C, FONT_BODY, FONT_MONO, ctaButton, escHtml, eyebrowBlock, headline, shell } from "./layout";
import { newsletterBodyHtml } from "./newsletter";
import { type EmailLocale } from "./locale";

// ---------------------------------------------------------------------------
// Uniwersalny szablon maili automatycznych (lib/mailing). Tresc w tym samym
// prostym formacie co newsletter (pusta linia = akapit, "## " srodtytul,
// "- " lista, **bold**, [tekst](https://...)). Wszystko escapowane.
// ---------------------------------------------------------------------------

export interface FlowEmailContent {
  locale: EmailLocale;
  preheader?: string;
  eyebrow?: string;
  title: string;
  body: string;
  ctaText?: string;
  ctaUrl?: string;
  // Kod rabatowy w ramce (np. abandoned checkout).
  code?: { code: string; label: string; note?: string };
  // Marketing: link wypisu w stopce (wymagany dla category=marketing).
  unsubscribeUrl?: string;
  footerNote?: string; // np. "Dostajesz tego maila, bo..." (bez escapowania? — NIE, escapujemy)
}

const UNSUB_LABEL: Partial<Record<EmailLocale, string>> & { en: string } = {
  pl: "Wypisz się z wiadomości marketingowych",
  en: "Unsubscribe from marketing emails",
  de: "Von Marketing-E-Mails abmelden",
  cs: "Odhlásit se z marketingových e-mailů",
  sk: "Odhlásiť sa z marketingových e-mailov",
};

function codeBox(code: { code: string; label: string; note?: string }): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0;">
    <tr><td align="center" style="border:1px dashed ${C.signal};padding:18px 12px;border-radius:4px;">
      <div style="font-family:${FONT_MONO};font-size:10px;letter-spacing:0.2em;text-transform:uppercase;color:${C.paperDim};margin-bottom:8px;">${escHtml(code.label)}</div>
      <div style="font-family:${FONT_MONO};font-size:26px;font-weight:800;letter-spacing:0.12em;color:${C.signal};">${escHtml(code.code)}</div>
      ${code.note ? `<div style="font-family:${FONT_BODY};font-size:12.5px;color:${C.paperSub};margin-top:8px;">${escHtml(code.note)}</div>` : ""}
    </td></tr>
  </table>`;
}

export function flowEmail(c: FlowEmailContent): string {
  const preheader = c.preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escHtml(c.preheader)}</div>`
    : "";
  const cta = c.ctaText && c.ctaUrl && /^https?:\/\//.test(c.ctaUrl) ? ctaButton(escHtml(c.ctaText), escHtml(c.ctaUrl)) : "";
  const inner = `${preheader}
    ${c.eyebrow ? eyebrowBlock(escHtml(c.eyebrow)) : ""}
    ${headline(escHtml(c.title))}
    ${newsletterBodyHtml(c.body)}
    ${c.code ? codeBox(c.code) : ""}
    ${cta}`;
  const extra: string[] = [];
  if (c.footerNote) extra.push(escHtml(c.footerNote));
  if (c.unsubscribeUrl) {
    extra.push(`<a href="${escHtml(c.unsubscribeUrl)}" style="color:${C.paperSub};text-decoration:underline;">${UNSUB_LABEL[c.locale] ?? UNSUB_LABEL.en}</a>`);
  }
  return shell(inner, c.locale, {
    footerExtraHtml: extra.length
      ? `<div style="font-family:${FONT_BODY};font-size:11.5px;color:${C.paperDim};margin-top:8px;line-height:1.5;">${extra.join("<br>")}</div>`
      : undefined,
  });
}
