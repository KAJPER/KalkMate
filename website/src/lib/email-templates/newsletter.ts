import { C, FONT_BODY, ctaButton, escHtml, eyebrowBlock, headline, shell } from "./layout";
import { type EmailLocale } from "./locale";

// ---------------------------------------------------------------------------
// Newsletter (/admin/newsletter)
// ---------------------------------------------------------------------------
// Tresc pisana w panelu prostym formatowaniem (jak w komunikatorze):
//   pusta linia = nowy akapit, "## " = srodtytul, "- " = lista,
//   **pogrubienie**, *kursywa*, [tekst](https://link), golé https://linki.
// Wszystko jest najpierw escapowane (escHtml, na górze pliku) — admin nie
// wkleja surowego HTML.

export function inlineFormat(escaped: string): string {
  const link = `color:${C.signal};text-decoration:underline;font-weight:600;`;
  return escaped
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, text, url) => `<a href="${url}" style="${link}">${text}</a>`)
    .replace(/(^|[\s(])(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, (_m, pre, url) => `${pre}<a href="${url}" style="${link}">${url}</a>`)
    .replace(/\*\*([^*]+)\*\*/g, `<strong style="color:${C.paper};font-weight:700;">$1</strong>`)
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, `$1<em>$2</em>`);
}

export function newsletterBodyHtml(text: string): string {
  const blocks = text.replace(/\r\n/g, "\n").trim().split(/\n{2,}/);
  return blocks
    .map((block) => {
      const lines = block.split("\n");
      if (lines[0].startsWith("## ")) {
        const rest = lines.slice(1).join("\n").trim();
        const h = `<h2 style="margin:22px 0 10px 0;font-family:${FONT_BODY};font-weight:800;font-size:20px;line-height:1.25;color:${C.paper};letter-spacing:-0.3px;">${inlineFormat(escHtml(lines[0].slice(3).trim()))}</h2>`;
        return rest ? h + newsletterBodyHtml(rest) : h;
      }
      if (lines.every((l) => /^\s*[-•]\s+/.test(l))) {
        const items = lines
          .map((l) => `<li style="margin:0 0 6px 0;">${inlineFormat(escHtml(l.replace(/^\s*[-•]\s+/, "")))}</li>`)
          .join("");
        return `<ul style="margin:0 0 14px 0;padding-left:20px;font-family:${FONT_BODY};font-size:15px;line-height:1.6;color:${C.paperSub};">${items}</ul>`;
      }
      return `<p style="margin:0 0 14px 0;font-family:${FONT_BODY};font-size:15px;line-height:1.65;color:${C.paperSub};">${lines
        .map((l) => inlineFormat(escHtml(l)))
        .join("<br>")}</p>`;
    })
    .join("");
}

export interface NewsletterContent {
  eyebrow?: string;      // maly napis nad tytulem, np. "Nowosc"
  title: string;         // duzy naglowek
  preheader?: string;    // podglad w skrzynce (szary tekst obok tematu)
  body: string;          // tresc w prostym formatowaniu (patrz wyzej)
  imageSrc?: string;     // "cid:..." przy wysylce, data:/blob: URL w podgladzie
  ctaText?: string;
  ctaUrl?: string;
  unsubscribeUrl: string;
  lang?: EmailLocale;
  // Podstawa wysyłki pokazywana w stopce. "consent" (domyślnie) = zgoda
  // marketingowa (newsletter); "service" = informacja serwisowa o produkcie,
  // który odbiorca ma (bez reklamy) — tylko gdy wysyłka idzie też do osób bez zgody.
  reason?: "consent" | "service";
}

// Audyt 2026-10-16: stopka podawała jako powód wysyłki "masz konto lub
// zamówienie" — to nie jest podstawa do wysyłania newslettera (art. 398 PKE
// wymaga zgody). Newsletter idzie wyłącznie do osób ze zgodą, więc stopka
// mówi o zgodzie; wariant "service" zostaje dla komunikatów serwisowych.
export const NEWSLETTER_FOOTER: Record<EmailLocale, { why: string; whyService: string; unsub: string }> = {
  pl: {
    why: "Dostajesz tę wiadomość, bo zapisałeś(-aś) się na newsletter KalkMate (zgoda na informacje handlowe). Zgodę możesz wycofać w każdej chwili.",
    whyService: "To wiadomość serwisowa o produkcie lub usłudze KalkMate, z której korzystasz.",
    unsub: "Wypisz się z newslettera",
  },
  en: {
    why: "You are receiving this because you subscribed to the KalkMate newsletter (marketing consent). You can withdraw your consent at any time.",
    whyService: "This is a service message about a KalkMate product or service you use.",
    unsub: "Unsubscribe",
  },
  de: {
    why: "Sie erhalten diese Nachricht, weil Sie dem Empfang des KalkMate-Newsletters zugestimmt haben. Sie können Ihre Einwilligung jederzeit widerrufen.",
    whyService: "Dies ist eine Servicemitteilung zu einem KalkMate-Produkt oder -Dienst, den Sie nutzen.",
    unsub: "Abmelden",
  },
  cs: {
    why: "Tuto zprávu dostáváš, protože ses přihlásil(a) k odběru newsletteru KalkMate (souhlas se zasíláním obchodních sdělení). Souhlas můžeš kdykoli odvolat.",
    whyService: "Toto je servisní zpráva k produktu nebo službě KalkMate, kterou používáš.",
    unsub: "Odhlásit se z newsletteru",
  },
  sk: {
    why: "Túto správu dostávaš, pretože si sa prihlásil(a) na odber newslettera KalkMate (súhlas so zasielaním obchodných oznámení). Súhlas môžeš kedykoľvek odvolať.",
    whyService: "Toto je servisná správa k produktu alebo službe KalkMate, ktorú používaš.",
    unsub: "Odhlásiť sa z newslettera",
  },
  lt: {
    why: "Gauni šį laišką, nes užsiprenumeravai KalkMate naujienlaiškį (sutikimas gauti rinkodaros pranešimus). Sutikimą gali bet kada atšaukti.",
    whyService: "Tai aptarnavimo pranešimas apie KalkMate produktą ar paslaugą, kuria naudojiesi.",
    unsub: "Atsisakyti naujienlaiškio",
  },
  be: {
    why: "Ты атрымліваеш гэты ліст, бо падпісаўся(-лася) на рассылку KalkMate (згода на атрыманне рэкламных паведамленняў). Згоду можна адклікаць у любы момант.",
    whyService: "Гэта сэрвіснае паведамленне пра прадукт або паслугу KalkMate, якой ты карыстаешся.",
    unsub: "Адпісацца ад рассылкі",
  },
  es: {
    why: "Recibes este mensaje porque te suscribiste al boletín de KalkMate (consentimiento para comunicaciones comerciales). Puedes retirar tu consentimiento en cualquier momento.",
    whyService: "Este es un mensaje de servicio sobre un producto o servicio de KalkMate que utilizas.",
    unsub: "Darse de baja",
  },
  pt: {
    why: "Recebes esta mensagem porque subscreveste a newsletter da KalkMate (consentimento para comunicações comerciais). Podes retirar o consentimento a qualquer momento.",
    whyService: "Esta é uma mensagem de serviço sobre um produto ou serviço KalkMate que utilizas.",
    unsub: "Cancelar subscrição",
  },
  fr: {
    why: "Tu reçois ce message car tu t’es inscrit(e) à la newsletter KalkMate (consentement aux communications commerciales). Tu peux retirer ton consentement à tout moment.",
    whyService: "Ceci est un message de service concernant un produit ou un service KalkMate que tu utilises.",
    unsub: "Se désinscrire",
  },
  it: {
    why: "Ricevi questo messaggio perché ti sei iscritto/a alla newsletter di KalkMate (consenso alle comunicazioni commerciali). Puoi revocare il consenso in qualsiasi momento.",
    whyService: "Questo è un messaggio di servizio relativo a un prodotto o servizio KalkMate che utilizzi.",
    unsub: "Annulla l’iscrizione",
  },
};

export function newsletterEmail(c: NewsletterContent): string {
  const lang = c.lang || "pl";
  const f = NEWSLETTER_FOOTER[lang] ?? NEWSLETTER_FOOTER.en;
  const why = c.reason === "service" ? f.whyService : f.why;
  const preheader = c.preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escHtml(c.preheader)}</div>`
    : "";
  const image = c.imageSrc
    ? `<img src="${escHtml(c.imageSrc)}" alt="" width="536" style="display:block;width:100%;max-width:536px;height:auto;border:0;margin:0 0 22px 0;border-radius:4px;">`
    : "";
  const cta = c.ctaText && c.ctaUrl && /^https?:\/\//.test(c.ctaUrl) ? ctaButton(escHtml(c.ctaText), escHtml(c.ctaUrl)) : "";
  const inner = `${preheader}
    ${c.eyebrow ? eyebrowBlock(escHtml(c.eyebrow)) : ""}
    ${image}
    ${c.title ? headline(escHtml(c.title)) : ""}
    ${newsletterBodyHtml(c.body)}
    ${cta}`;

  return shell(inner, lang, {
    htmlLang: lang,
    footerLabel: "Newsletter",
    footerExtraHtml: `
        <div style="font-family:${FONT_BODY};font-size:11.5px;color:${C.paperDim};margin-top:8px;line-height:1.5;">${why}<br>
          <a href="${escHtml(c.unsubscribeUrl)}" style="color:${C.paperSub};text-decoration:underline;">${f.unsub}</a>
        </div>`,
  });
}
