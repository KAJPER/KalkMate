// Potwierdzenie zapisu do newslettera (double opt-in) — link z maila:
// /newsletter/potwierdz?e=<email>&ts=<ts>&t=<hmac>&l=<lang>.
// GET pokazuje tylko przycisk (skanery linkow otwieraja GET-y), faktyczne
// potwierdzenie = POST /api/newsletter-signup/confirm, ktory wraca tu z ?status=.
// Jedna strona dla wszystkich jezykow (jak /koszyk) — jezyk z ?l=.

import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { detectLocale, isEmailLocale, type EmailLocale } from "@/lib/email-templates/locale";
import { localeHome } from "@/lib/i18n";
import { checkSignupLink } from "@/lib/mailing/flows/welcome";
import HtmlLang from "@/components/HtmlLang";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Newsletter — KalkMate",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type T = {
  confirmTitle: string; confirmBody: (email: string) => string; confirmBtn: string;
  doneTitle: string; doneBody: string; doneCoupon: string;
  alreadyTitle: string; alreadyBody: string;
  invalidTitle: string; invalidBody: string;
  expiredTitle: string; expiredBody: string;
  errorTitle: string; errorBody: string;
  home: string;
};

const TEXTS: Partial<Record<EmailLocale, T>> & { en: T } = {
  pl: {
    confirmTitle: "Potwierdź zapis do newslettera",
    confirmBody: (e) => `Kliknij, żeby potwierdzić, że adres ${e} chce dostawać newsletter KalkMate (nowości, promocje, kupony). Zgodę możesz wycofać w każdej chwili linkiem w stopce każdego maila.`,
    confirmBtn: "Potwierdzam zapis",
    doneTitle: "Zapis potwierdzony ✓",
    doneBody: "Dziękujemy! Właśnie wysłaliśmy Ci powitalnego maila.",
    doneCoupon: "Znajdziesz w nim obiecany kod −5% na pierwszy zakup.",
    alreadyTitle: "Już potwierdzone",
    alreadyBody: "Ten adres jest już zapisany — nic więcej nie trzeba robić.",
    invalidTitle: "Nieprawidłowy link",
    invalidBody: "Ten link jest niepełny albo został już użyty. Zapisz się ponownie albo napisz na kontakt@kalkmate.pl.",
    expiredTitle: "Link wygasł",
    expiredBody: "Link potwierdzający jest ważny 7 dni. Zapisz się ponownie — wyślemy nowy.",
    errorTitle: "Coś poszło nie tak",
    errorBody: "Spróbuj ponownie za chwilę albo napisz na kontakt@kalkmate.pl.",
    home: "← Strona główna",
  },
  en: {
    confirmTitle: "Confirm your newsletter subscription",
    confirmBody: (e) => `Click to confirm that ${e} wants to receive the KalkMate newsletter (news, offers, coupons). You can withdraw consent at any time via the link in the footer of every email.`,
    confirmBtn: "Confirm subscription",
    doneTitle: "Subscription confirmed ✓",
    doneBody: "Thank you! We've just sent you a welcome email.",
    doneCoupon: "It contains your −5% code for your first purchase.",
    alreadyTitle: "Already confirmed",
    alreadyBody: "This address is already subscribed — nothing else to do.",
    invalidTitle: "Invalid link",
    invalidBody: "This link is incomplete or has already been used. Sign up again or email kontakt@kalkmate.pl.",
    expiredTitle: "Link expired",
    expiredBody: "Confirmation links are valid for 7 days. Sign up again and we'll send a new one.",
    errorTitle: "Something went wrong",
    errorBody: "Please try again in a moment or email kontakt@kalkmate.pl.",
    home: "← Home",
  },
  de: {
    confirmTitle: "Newsletter-Anmeldung bestätigen",
    confirmBody: (e) => `Klicke, um zu bestätigen, dass ${e} den KalkMate-Newsletter (Neuigkeiten, Angebote, Gutscheine) erhalten möchte. Du kannst die Einwilligung jederzeit über den Link in der Fußzeile jeder E-Mail widerrufen.`,
    confirmBtn: "Anmeldung bestätigen",
    doneTitle: "Anmeldung bestätigt ✓",
    doneBody: "Danke! Wir haben dir gerade eine Willkommens-E-Mail geschickt.",
    doneCoupon: "Darin findest du deinen −5 %-Code für den ersten Einkauf.",
    alreadyTitle: "Bereits bestätigt",
    alreadyBody: "Diese Adresse ist bereits angemeldet — du musst nichts weiter tun.",
    invalidTitle: "Ungültiger Link",
    invalidBody: "Dieser Link ist unvollständig oder wurde bereits verwendet. Melde dich erneut an oder schreib an kontakt@kalkmate.pl.",
    expiredTitle: "Link abgelaufen",
    expiredBody: "Bestätigungslinks sind 7 Tage gültig. Melde dich erneut an, dann schicken wir einen neuen.",
    errorTitle: "Etwas ist schiefgelaufen",
    errorBody: "Bitte versuche es gleich noch einmal oder schreib an kontakt@kalkmate.pl.",
    home: "← Startseite",
  },
};

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function Page({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const l = one(sp.l);
  const lang: EmailLocale = isEmailLocale(l) ? l : detectLocale((await headers()).get("accept-language"));
  const t = TEXTS[lang] ?? TEXTS.en;

  const status = one(sp.status);
  const e = one(sp.e), ts = one(sp.ts), token = one(sp.t);

  let title: string;
  let body: string;
  let extra: string | null = null;
  let form = false;

  if (status === "confirmed") {
    title = t.doneTitle; body = t.doneBody;
    const s = one(sp.s);
    if (s === "exit-intent" || s === "lead-magnet") extra = t.doneCoupon;
  } else if (status === "already") {
    title = t.alreadyTitle; body = t.alreadyBody;
  } else if (status === "expired") {
    title = t.expiredTitle; body = t.expiredBody;
  } else if (status === "error") {
    title = t.errorTitle; body = t.errorBody;
  } else if (status) {
    title = t.invalidTitle; body = t.invalidBody;
  } else {
    const check = checkSignupLink(e, ts, token);
    if (check === "ok") {
      title = t.confirmTitle; body = t.confirmBody(e.toLowerCase()); form = true;
    } else if (check === "expired") {
      title = t.expiredTitle; body = t.expiredBody;
    } else {
      title = t.invalidTitle; body = t.invalidBody;
    }
  }

  return (
    // data-clarity-mask: URL zawiera adres e-mail i token
    <div className="relative min-h-screen overflow-hidden bg-[#0B0B0B] text-[#F2EDE3]" data-clarity-mask="true">
      {lang !== "pl" && <HtmlLang lang={lang} />}
      <div className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[560px] h-[560px] rounded-full bg-[#D8FF3D] opacity-[0.05] blur-[140px]" />
      <div className="relative mx-auto w-full max-w-[560px] px-4 sm:px-6 py-10 sm:py-16">
        <Link href={localeHome(lang)} className="km-display text-[26px] text-[#F2EDE3] hover:text-[#D8FF3D] transition-colors">
          KalkMate
        </Link>
        <main className="mt-8 border border-[rgba(242,237,227,0.12)] border-b-[3px] border-b-[#D8FF3D] bg-[#111] p-6 sm:p-9">
          <p className="km-mono-eyebrow text-[#D8FF3D]">[ newsletter ]</p>
          <h1 className="mt-3 text-[24px] sm:text-[28px] font-semibold leading-tight">{title}</h1>
          <p className="mt-4 text-[15px] leading-relaxed text-[#F2EDE3]/70 break-words">{body}</p>
          {extra && <p className="mt-3 text-[15px] leading-relaxed text-[#F2EDE3]/70">{extra}</p>}
          {form && (
            <form method="post" action="/api/newsletter-signup/confirm" className="mt-7">
              <input type="hidden" name="e" value={e} />
              <input type="hidden" name="ts" value={ts} />
              <input type="hidden" name="t" value={token} />
              <input type="hidden" name="l" value={lang} />
              <button
                type="submit"
                className="w-full sm:w-auto px-7 py-4 bg-[#D8FF3D] text-[#0B0B0B] km-mono-eyebrow hover:bg-[#c8ef2d] transition-colors"
              >
                {t.confirmBtn}
              </button>
            </form>
          )}
          <Link href={localeHome(lang)} className="mt-8 inline-block text-[13px] text-[#F2EDE3]/55 hover:text-[#D8FF3D] underline">
            {t.home}
          </Link>
        </main>
      </div>
    </div>
  );
}
