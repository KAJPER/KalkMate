import { C, FONT_BODY, ctaButton, escHtml, eyebrowBlock, headline, lead, shell, strongName } from "./layout";
import { type EmailLocale } from "./locale";

// ---------------------------------------------------------------------------
// Prosba o opinie (po dostarczeniu zamowienia)
// ---------------------------------------------------------------------------
export interface ReviewRequestData {
  customerName: string;   // pelne imie i nazwisko z zamowienia (bierzemy pierwsze slowo)
  reviewUrl: string;      // https://kalkmate.pl/opinia/<token>
  unsubscribeUrl: string; // lib/newsletter.ts unsubscribeUrl(email)
  /** Ponowiona prosba z panelu (problem klienta zalatwiony) — inny naglowek i tekst. */
  followUp?: boolean;
}

// Ponowiona prosba (lib/reviews.ts resendReviewRequest): klient zglosil problem
// w opinii, wlasciciel go zalatwil i prosi o aktualizacje oceny.
export const REVIEW_FOLLOWUP_TX: Record<EmailLocale, { eyebrow: string; headline: string; line: string; cta: string }> = {
  pl: {
    eyebrow: "Opinia · aktualizacja",
    headline: "Zajęliśmy się Twoim zgłoszeniem",
    line: "Dziękujemy za opinię o KalkMate — dzięki niej mogliśmy rozwiązać problem. Jeśli wszystko już działa, będzie nam bardzo miło, jeśli zaktualizujesz ocenę. Zajmie to 30 sekund.",
    cta: "Zaktualizuj opinię",
  },
  de: {
    eyebrow: "Bewertung · Aktualisierung",
    headline: "Wir haben uns um dein Anliegen gekümmert",
    line: "Danke für deine Bewertung von KalkMate — dadurch konnten wir das Problem lösen. Wenn jetzt alles funktioniert, würden wir uns sehr freuen, wenn du deine Bewertung aktualisierst. Es dauert 30 Sekunden.",
    cta: "Bewertung aktualisieren",
  },
  en: {
    eyebrow: "Review · update",
    headline: "We've taken care of your issue",
    line: "Thank you for your KalkMate review — it helped us fix the problem. If everything works now, we'd really appreciate it if you updated your rating. It takes 30 seconds.",
    cta: "Update my review",
  },
  cs: {
    eyebrow: "Recenze · aktualizace",
    headline: "Tvůj problém jsme vyřešili",
    line: "Děkujeme za recenzi KalkMate — díky ní jsme mohli problém vyřešit. Pokud už vše funguje, budeme moc rádi, když hodnocení aktualizuješ. Zabere to 30 sekund.",
    cta: "Aktualizovat recenzi",
  },
  sk: {
    eyebrow: "Recenzia · aktualizácia",
    headline: "Tvoj problém sme vyriešili",
    line: "Ďakujeme za recenziu KalkMate — vďaka nej sme mohli problém vyriešiť. Ak už všetko funguje, budeme veľmi radi, keď hodnotenie aktualizuješ. Zaberie to 30 sekúnd.",
    cta: "Aktualizovať recenziu",
  },
  lt: {
    eyebrow: "Atsiliepimas · atnaujinimas",
    headline: "Išsprendėme tavo problemą",
    line: "Ačiū už atsiliepimą apie KalkMate — jo dėka galėjome išspręsti problemą. Jei viskas jau veikia, labai džiaugtumėmės, jei atnaujintum įvertinimą. Tai užtruks 30 sekundžių.",
    cta: "Atnaujinti atsiliepimą",
  },
  be: {
    eyebrow: "Водгук · абнаўленне",
    headline: "Мы вырашылі тваю праблему",
    line: "Дзякуй за водгук пра KalkMate — дзякуючы яму мы змаглі вырашыць праблему. Калі ўсё ўжо працуе, будзем вельмі рады, калі ты абновіш ацэнку. Гэта зойме 30 секунд.",
    cta: "Абнавіць водгук",
  },
  es: {
    eyebrow: "Opinión · actualización",
    headline: "Hemos resuelto tu problema",
    line: "Gracias por tu opinión sobre KalkMate: gracias a ella pudimos solucionar el problema. Si ya todo funciona, nos encantaría que actualizaras tu valoración. Solo te llevará 30 segundos.",
    cta: "Actualizar mi opinión",
  },
  pt: {
    eyebrow: "Opinião · atualização",
    headline: "Resolvemos o teu problema",
    line: "Obrigado pela tua opinião sobre o KalkMate — graças a ela conseguimos resolver o problema. Se já está tudo a funcionar, ficaríamos muito contentes se atualizasses a tua avaliação. Demora 30 segundos.",
    cta: "Atualizar opinião",
  },
  fr: {
    eyebrow: "Avis · mise à jour",
    headline: "Nous avons réglé ton problème",
    line: "Merci pour ton avis sur KalkMate : grâce à lui, nous avons pu résoudre le problème. Si tout fonctionne maintenant, nous serions ravis que tu mettes à jour ta note. Cela prend 30 secondes.",
    cta: "Mettre à jour mon avis",
  },
  it: {
    eyebrow: "Recensione · aggiornamento",
    headline: "Abbiamo risolto il tuo problema",
    line: "Grazie per la tua recensione di KalkMate: grazie a essa abbiamo potuto risolvere il problema. Se ora funziona tutto, saremmo felici se aggiornassi la tua valutazione. Ci vogliono 30 secondi.",
    cta: "Aggiorna la recensione",
  },
};

export const REVIEW_TX: Record<EmailLocale, {
  eyebrow: string;
  headline: string;
  hi: (name: string) => string; // name = gotowy HTML (strongName) albo ""
  line: string;
  cta: string;
  optOut: string;
  unsub: string;
}> = {
  pl: {
    eyebrow: "Opinia · 30 sekund",
    headline: "Jak Ci się podoba KalkMate?",
    hi: (n) => (n ? `Cześć ${n}!` : "Cześć!"),
    line: "Oceń go w 30 sekund — Twoja opinia pomoże innym uczniom wybrać.",
    cta: "Wystaw opinię",
    optOut: "Nie chcesz takich maili?",
    unsub: "Wypisz się",
  },
  de: {
    eyebrow: "Bewertung · 30 Sekunden",
    headline: "Wie gefällt dir KalkMate?",
    hi: (n) => (n ? `Hallo ${n}!` : "Hallo!"),
    line: "Bewerte ihn in 30 Sekunden — deine Meinung hilft anderen Schülern bei der Wahl.",
    cta: "Bewertung abgeben",
    optOut: "Du möchtest solche E-Mails nicht?",
    unsub: "Abmelden",
  },
  en: {
    eyebrow: "Review · 30 seconds",
    headline: "How do you like KalkMate?",
    hi: (n) => (n ? `Hi ${n}!` : "Hi!"),
    line: "Rate it in 30 seconds — your review will help other students choose.",
    cta: "Leave a review",
    optOut: "Don’t want emails like this?",
    unsub: "Unsubscribe",
  },
  cs: {
    eyebrow: "Recenze · 30 sekund",
    headline: "Jak se ti líbí KalkMate?",
    hi: (n) => (n ? `Ahoj ${n}!` : "Ahoj!"),
    line: "Ohodnoť ho za 30 sekund — tvůj názor pomůže ostatním studentům vybrat.",
    cta: "Napsat recenzi",
    optOut: "Nechceš takové e-maily?",
    unsub: "Odhlásit se",
  },
  sk: {
    eyebrow: "Recenzia · 30 sekúnd",
    headline: "Ako sa ti páči KalkMate?",
    hi: (n) => (n ? `Ahoj ${n}!` : "Ahoj!"),
    line: "Ohodnoť ho za 30 sekúnd — tvoj názor pomôže ostatným študentom vybrať si.",
    cta: "Napísať recenziu",
    optOut: "Nechceš takéto e-maily?",
    unsub: "Odhlásiť sa",
  },
  lt: {
    eyebrow: "Atsiliepimas · 30 sekundžių",
    headline: "Kaip tau patinka KalkMate?",
    hi: (n) => (n ? `Labas, ${n}!` : "Labas!"),
    line: "Įvertink jį per 30 sekundžių — tavo nuomonė padės kitiems mokiniams pasirinkti.",
    cta: "Palikti atsiliepimą",
    optOut: "Nenori tokių laiškų?",
    unsub: "Atsisakyti",
  },
  be: {
    eyebrow: "Водгук · 30 секунд",
    headline: "Як табе KalkMate?",
    hi: (n) => (n ? `Прывітанне, ${n}!` : "Прывітанне!"),
    line: "Ацэні яго за 30 секунд — твой водгук дапаможа іншым вучням зрабіць выбар.",
    cta: "Пакінуць водгук",
    optOut: "Не хочаш такіх лістоў?",
    unsub: "Адпісацца",
  },
  es: {
    eyebrow: "Opinión · 30 segundos",
    headline: "¿Qué te parece KalkMate?",
    hi: (n) => (n ? `¡Hola, ${n}!` : "¡Hola!"),
    line: "Valóralo en 30 segundos: tu opinión ayudará a otros estudiantes a elegir.",
    cta: "Dejar mi opinión",
    optOut: "¿No quieres recibir estos correos?",
    unsub: "Darte de baja",
  },
  pt: {
    eyebrow: "Opinião · 30 segundos",
    headline: "O que achas do KalkMate?",
    hi: (n) => (n ? `Olá ${n}!` : "Olá!"),
    line: "Avalia-o em 30 segundos — a tua opinião vai ajudar outros estudantes a escolher.",
    cta: "Deixar opinião",
    optOut: "Não queres receber estes e-mails?",
    unsub: "Cancelar subscrição",
  },
  fr: {
    eyebrow: "Avis · 30 secondes",
    headline: "Comment trouves-tu KalkMate ?",
    hi: (n) => (n ? `Bonjour ${n} !` : "Bonjour !"),
    line: "Note-le en 30 secondes : ton avis aidera d’autres élèves à choisir.",
    cta: "Donner mon avis",
    optOut: "Tu ne veux plus recevoir ce genre d’e-mails ?",
    unsub: "Se désinscrire",
  },
  it: {
    eyebrow: "Recensione · 30 secondi",
    headline: "Come ti trovi con KalkMate?",
    hi: (n) => (n ? `Ciao ${n}!` : "Ciao!"),
    line: "Valutalo in 30 secondi: la tua opinione aiuterà altri studenti a scegliere.",
    cta: "Lascia una recensione",
    optOut: "Non vuoi ricevere email come questa?",
    unsub: "Annulla l’iscrizione",
  },
};

export function reviewRequestEmail(d: ReviewRequestData, locale: EmailLocale = "pl"): string {
  const tx = REVIEW_TX[locale] ?? REVIEW_TX.en;
  // Tylko imie (pierwsze slowo); strongName escapuje
  const first = (d.customerName || "").trim().split(/\s+/)[0] || "";
  const fu = d.followUp ? (REVIEW_FOLLOWUP_TX[locale] ?? REVIEW_FOLLOWUP_TX.en) : null;
  const inner = `
    ${eyebrowBlock(fu ? fu.eyebrow : tx.eyebrow)}
    ${headline(fu ? fu.headline : tx.headline, "KalkMate")}
    ${lead(`${tx.hi(first ? strongName(first) : "")} ${fu ? fu.line : tx.line}`)}
    ${ctaButton(fu ? fu.cta : tx.cta, escHtml(d.reviewUrl))}
  `;
  return shell(inner, locale, {
    footerExtraHtml: `
        <div style="font-family:${FONT_BODY};font-size:11.5px;color:${C.paperDim};margin-top:8px;line-height:1.5;">${tx.optOut}
          <a href="${escHtml(d.unsubscribeUrl)}" style="color:${C.paperSub};text-decoration:underline;">${tx.unsub}</a>
        </div>`,
  });
}
