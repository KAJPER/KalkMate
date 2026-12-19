"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { localeFromPathname, localePath, type Locale } from "@/lib/i18n";
import { SIGNUP_CONSENT_LABEL } from "@/lib/newsletterSignupConsent";

// Popup exit-intent: zapis do newslettera (double opt-in) z obietnica −5% na
// pierwszy zakup + PDF "30 zadan maturalnych". Tylko desktop (mysz +
// szerokosc >= 1024), wyzwalany ruchem kursora przez gorna krawedz okna.
// Max raz na 30 dni (localStorage). Nie na stronach transakcyjnych/konta i nie
// dla zalogowanych klientow z oplaconym zamowieniem.
// Backend: POST /api/newsletter-signup (source "exit-intent").

const STORAGE_KEY = "km-exit-intent";
const COOLDOWN_MS = 30 * 86400_000;
const ARM_DELAY_MS = 5000; // nie strzelaj zaraz po wejsciu na strone
const EXCLUDED = ["/koszyk", "/panel", "/admin", "/auth", "/newsletter", "/opinia", "/claim", "/oauth", "/api"];

type Texts = {
  eyebrow: string; title: string; lead: string; email: string; submit: string; sending: string;
  privacyPre: string; privacy: string; close: string;
  doneTitle: string; doneBody: string; error: string; rate: string; consentRequired: string;
};

const TEXTS: Partial<Record<Locale, Texts>> & { en: Texts } = {
  pl: {
    eyebrow: "[ zanim wyjdziesz ]",
    title: "Zanim wyjdziesz — −5% na pierwszy zakup + 30 zadań maturalnych z rozwiązaniami (PDF)",
    lead: "Zapisz się do newslettera. Wyślemy Ci link potwierdzający — kod i PDF dostaniesz zaraz po potwierdzeniu adresu.",
    email: "Twój e-mail",
    submit: "Odbierz kod i PDF",
    sending: "Wysyłanie…",
    privacyPre: "Administratorem danych jest KalkMate. Szczegóły: ",
    privacy: "Polityka prywatności",
    close: "Zamknij",
    doneTitle: "Sprawdź skrzynkę ✓",
    doneBody: "Wysłaliśmy link potwierdzający. Kliknij go, a od razu dostaniesz kod −5% i PDF. Nie widzisz maila? Zajrzyj do spamu.",
    error: "Nie udało się zapisać. Sprawdź adres i spróbuj ponownie.",
    rate: "Za dużo prób. Spróbuj za kilka minut.",
    consentRequired: "Zaznacz zgodę, żebyśmy mogli wysłać Ci kod.",
  },
  en: {
    eyebrow: "[ before you go ]",
    title: "Before you go — −5% on your first purchase + 30 exam problems with solutions (PDF)",
    lead: "Join the newsletter. We'll send you a confirmation link — the code and PDF arrive right after you confirm.",
    email: "Your email",
    submit: "Get the code and PDF",
    sending: "Sending…",
    privacyPre: "Data controller: KalkMate. Details: ",
    privacy: "Privacy Policy",
    close: "Close",
    doneTitle: "Check your inbox ✓",
    doneBody: "We've sent a confirmation link. Click it and you'll get your −5% code and PDF right away. Can't see it? Check your spam folder.",
    error: "Couldn't sign you up. Check the address and try again.",
    rate: "Too many attempts. Try again in a few minutes.",
    consentRequired: "Tick the consent box so we can send you the code.",
  },
  de: {
    eyebrow: "[ bevor du gehst ]",
    title: "Bevor du gehst — −5 % auf deinen ersten Einkauf + 30 Prüfungsaufgaben mit Lösungen (PDF)",
    lead: "Abonniere den Newsletter. Wir schicken dir einen Bestätigungslink — Code und PDF kommen direkt nach der Bestätigung.",
    email: "Deine E-Mail",
    submit: "Code und PDF holen",
    sending: "Wird gesendet…",
    privacyPre: "Verantwortlicher: KalkMate. Details: ",
    privacy: "Datenschutzerklärung",
    close: "Schließen",
    doneTitle: "Schau in dein Postfach ✓",
    doneBody: "Wir haben dir einen Bestätigungslink geschickt. Klick ihn an und du bekommst sofort deinen −5 %-Code und das PDF. Nichts da? Schau im Spam-Ordner nach.",
    error: "Anmeldung fehlgeschlagen. Prüfe die Adresse und versuche es erneut.",
    rate: "Zu viele Versuche. Versuche es in ein paar Minuten erneut.",
    consentRequired: "Setze das Häkchen, damit wir dir den Code schicken dürfen.",
  },
};

function readShownAt(): number | null {
  try {
    const v = window.localStorage.getItem(STORAGE_KEY);
    return v ? Number(v) || 0 : 0;
  } catch {
    return null; // brak dostepu do storage -> nie pokazujemy (nie upilnujemy limitu)
  }
}

function markShown(aheadMs = 0): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(Date.now() + aheadMs));
  } catch {
    /* ignore */
  }
}

export default function ExitIntentSignup() {
  const pathname = usePathname() || "/";
  const { status: authStatus } = useSession();
  const lang = localeFromPathname(pathname);
  const t = TEXTS[lang] ?? TEXTS.en;
  const consentLabel = lang === "pl" || lang === "de" ? SIGNUP_CONSENT_LABEL[lang] : SIGNUP_CONSENT_LABEL.en;

  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [hp, setHp] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [errMsg, setErrMsg] = useState("");
  const dialogRef = useRef<HTMLDivElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const prevFocus = useRef<HTMLElement | null>(null);
  const buyerRef = useRef(false);

  const excluded = EXCLUDED.some((p) => {
    const rest = pathname.replace(/^\/(en|de|cs|sk|lt|be|es|pt|fr|it)(?=\/|$)/, "") || "/";
    return rest === p || rest.startsWith(p + "/");
  });

  // Zalogowany klient z oplaconym zamowieniem — nie kusimy rabatem na "pierwszy zakup".
  useEffect(() => {
    if (authStatus !== "authenticated") return;
    let cancelled = false;
    fetch("/api/user/orders", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { orders?: { status?: string }[] } | null) => {
        if (!cancelled && d?.orders?.some((o) => o.status === "paid")) buyerRef.current = true;
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [authStatus]);

  // Uzbrojenie nasluchu wyjscia kursora.
  useEffect(() => {
    if (excluded || open) return;
    if (typeof window === "undefined") return;
    if (!window.matchMedia?.("(pointer: fine)").matches || window.innerWidth < 1024) return;
    const shownAt = readShownAt();
    if (shownAt === null || Date.now() - shownAt < COOLDOWN_MS) return;

    let armed = false;
    const timer = window.setTimeout(() => { armed = true; }, ARM_DELAY_MS);
    const onLeave = (e: MouseEvent) => {
      if (!armed || e.relatedTarget || e.clientY > 0) return;
      if (authStatus === "loading" || buyerRef.current) return;
      if (window.innerWidth < 1024) return;
      const again = readShownAt();
      if (again === null || Date.now() - again < COOLDOWN_MS) return;
      markShown();
      prevFocus.current = document.activeElement as HTMLElement | null;
      setOpen(true);
    };
    document.addEventListener("mouseout", onLeave);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("mouseout", onLeave);
    };
  }, [excluded, open, authStatus]);

  const close = useCallback(() => {
    setOpen(false);
    prevFocus.current?.focus?.();
  }, []);

  // Focus na start + Esc + pulapka fokusu.
  useEffect(() => {
    if (!open) return;
    const id = window.setTimeout(() => emailRef.current?.focus(), 0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
        return;
      }
      if (e.key !== "Tab" || !dialogRef.current) return;
      const items = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]):not([tabindex="-1"]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      } else if (!dialogRef.current.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!consent) {
      setErrMsg(t.consentRequired);
      setState("error");
      return;
    }
    setState("sending");
    setErrMsg("");
    try {
      const res = await fetch("/api/newsletter-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, source: "exit-intent", locale: lang, consent: true, website: hp }),
      });
      if (res.ok) {
        setState("done");
        markShown(10 * 365 * 86400_000); // zapisany — nie pokazuj wiecej
        return;
      }
      setErrMsg(res.status === 429 ? t.rate : t.error);
      setState("error");
    } catch {
      setErrMsg(t.error);
      setState("error");
    }
  }

  if (!open || excluded) return null;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 px-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="km-exit-title"
        aria-describedby="km-exit-lead"
        className="relative w-full max-w-[520px] bg-[#0B0B0B] border border-[rgba(242,237,227,0.14)] border-b-[3px] border-b-[#D8FF3D] shadow-2xl shadow-black/60 p-7 sm:p-9"
      >
        <button
          type="button"
          onClick={close}
          aria-label={t.close}
          className="absolute top-3 right-3 w-9 h-9 flex items-center justify-center text-[#F2EDE3]/60 hover:text-[#D8FF3D] focus:outline-none focus-visible:ring-1 focus-visible:ring-[#D8FF3D]"
        >
          <span aria-hidden="true" className="text-[22px] leading-none">×</span>
        </button>

        <p className="km-mono-eyebrow text-[#D8FF3D]">{t.eyebrow}</p>

        {state === "done" ? (
          <div aria-live="polite">
            <h2 id="km-exit-title" className="mt-3 text-[24px] font-semibold leading-tight text-[#F2EDE3]">{t.doneTitle}</h2>
            <p id="km-exit-lead" className="mt-4 text-[15px] leading-relaxed text-[#F2EDE3]/70">{t.doneBody}</p>
            <button
              type="button"
              onClick={close}
              className="mt-7 px-7 py-3.5 bg-[#D8FF3D] text-[#0B0B0B] km-mono-eyebrow hover:bg-[#c8ef2d] transition-colors"
            >
              {t.close}
            </button>
          </div>
        ) : (
          <form onSubmit={submit} noValidate={false}>
            <h2 id="km-exit-title" className="mt-3 text-[22px] sm:text-[24px] font-semibold leading-tight text-[#F2EDE3] pr-6">{t.title}</h2>
            <p id="km-exit-lead" className="mt-3 text-[14px] leading-relaxed text-[#F2EDE3]/65">{t.lead}</p>

            <label htmlFor="km-exit-email" className="sr-only">{t.email}</label>
            <input
              ref={emailRef}
              id="km-exit-email"
              type="email"
              required
              autoComplete="email"
              placeholder={t.email}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-6 w-full px-3 py-3 bg-[#151515] border border-[rgba(242,237,227,0.14)] text-[15px] text-[#F2EDE3] placeholder:text-[#F2EDE3]/35 focus:outline-none focus:border-[#D8FF3D]/60"
            />

            {/* Honeypot — niewidoczne dla ludzi, boty je wypelniaja. */}
            <div aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1, overflow: "hidden" }}>
              <label>
                Website
                <input type="text" name="website" tabIndex={-1} autoComplete="off" value={hp} onChange={(e) => setHp(e.target.value)} />
              </label>
            </div>

            <label className="mt-4 flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                required
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-1 accent-[#D8FF3D]"
              />
              <span className="text-xs text-[#F2EDE3]/60 leading-relaxed">{consentLabel}</span>
            </label>

            <p className="mt-3 text-[11.5px] text-[#F2EDE3]/45 leading-relaxed">
              {t.privacyPre}
              <a
                href={localePath(lang, "/polityka-prywatnosci")}
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-[#D8FF3D]"
              >
                {t.privacy}
              </a>
              .
            </p>

            {state === "error" && errMsg && <p className="mt-3 text-sm text-[#FF4D2E]" role="alert">{errMsg}</p>}

            <button
              type="submit"
              disabled={state === "sending"}
              className={`mt-6 w-full py-4 km-mono-eyebrow transition-colors ${
                state === "sending"
                  ? "bg-[#D8FF3D]/30 text-[#0B0B0B]/50 cursor-not-allowed"
                  : "bg-[#D8FF3D] text-[#0B0B0B] hover:bg-[#c8ef2d]"
              }`}
            >
              {state === "sending" ? t.sending : t.submit}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
