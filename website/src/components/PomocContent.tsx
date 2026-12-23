"use client";

import { useState, useEffect } from "react";
import type React from "react";
import Link from "next/link";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import { localeHome, localePath, type Locale } from "@/lib/i18n";
import { DICT } from "./pomoc/dict";
import { richText, faqText, richParagraphs, CHANGELOG_FALLBACK } from "./pomoc/text";
import { Section, Step, Note, VideoPlayer, AutoplayVideo, KeyboardMap, KeyRow, Problem, Stat, FilmGrid, ForgottenCode } from "./pomoc/parts";

const inputClass =
  "w-full bg-transparent border border-[rgba(242,237,227,0.18)] text-[#F2EDE3] placeholder-[#F2EDE3]/30 px-4 py-3.5 focus:outline-none focus:border-[#D8FF3D] transition-colors km-mono-eyebrow text-[13px]";

export default function PomocContent({ lang }: { lang: Locale }) {
  const t = DICT[lang];
  const [selectedKey, setSelectedKey] = useState("5");
  const [form, setForm] = useState({ name: "", email: "", subject: "", message: "" });
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [changelog, setChangelog] = useState(CHANGELOG_FALLBACK);
  const [serverVersion, setServerVersion] = useState(CHANGELOG_FALLBACK[0].v);

  useEffect(() => {
    let alive = true;
    fetch("/api/firmware/changelog")
      .then((r) => r.json())
      .then((d) => {
        if (!alive || !d?.ok) return;
        if (Array.isArray(d.releases) && d.releases.length > 0) setChangelog(d.releases);
        if (d.latest) setServerVersion(d.latest);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const submitContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const r = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const j = await r.json();
      // Komunikat z serwera jest po polsku — poza / pokazujemy wlasny w jezyku strony.
      if (!j.ok) setError((lang === "pl" && j.error) || t.s10.errSend);
      else { setSent(true); setForm({ name: "", email: "", subject: "", message: "" }); }
    } catch {
      setError(t.s10.errNetwork);
    } finally {
      setSubmitting(false);
    }
  };

  const homeHref = localeHome(lang);

  return (
    <div className="min-h-screen bg-[#0B0B0B] text-[#F2EDE3]">
      {/* Header */}
      <header className="border-b border-[rgba(242,237,227,0.10)] sticky top-0 bg-[#0B0B0B]/95 backdrop-blur-sm z-50">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between gap-4">
          <Link href={homeHref} className="km-display text-2xl shrink-0">
            Kalk<span className="italic text-[#D8FF3D]">Mate</span>
          </Link>
          <div className="flex items-center gap-4 md:gap-6">
            <Link href={homeHref} className="hidden sm:inline km-mono-eyebrow text-[#F2EDE3]/55 hover:text-[#D8FF3D] transition-colors">
              {t.navHome}
            </Link>
            <Link href="/panel" className="km-mono-eyebrow text-[#D8FF3D]">{t.navPanel}</Link>
            <LanguageSwitcher current={lang} path="/pomoc" />
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="border-b border-[rgba(242,237,227,0.10)] relative overflow-hidden">
        <div className="absolute -top-32 -left-32 w-[520px] h-[520px] rounded-full bg-[#D8FF3D] opacity-[0.06] blur-[140px] pointer-events-none" />
        <div className="max-w-6xl mx-auto px-6 py-16 lg:py-24 relative">
          <p className="km-mono-eyebrow text-[#D8FF3D]">{t.heroEyebrow}</p>
          <h1 className="km-display text-[clamp(48px,7vw,96px)] mt-4 leading-[0.95]">
            {t.heroTitleLine1}<br />
            <span className="italic text-[#D8FF3D]">{t.heroTitleAccent}</span>.
          </h1>
          <p className="mt-6 text-[17px] leading-[1.6] text-[#F2EDE3]/65 max-w-2xl">
            {t.heroDesc(serverVersion)}
          </p>
        </div>
      </section>

      {/* Layout: nav + content */}
      <div className="max-w-6xl mx-auto px-6 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-12">
        {/* Sidebar nav */}
        <nav className="lg:sticky lg:top-24 self-start space-y-1">
          {t.sections.map((s) => (
            <a
              key={s.id}
              href={`#${s.id}`}
              className="block km-mono-eyebrow text-[#F2EDE3]/55 hover:text-[#D8FF3D] py-1.5 transition-colors"
            >
              {s.label}
            </a>
          ))}
        </nav>

        {/* Content */}
        <main className="space-y-20 min-w-0">
          {/* 01 Start */}
          <Section id="start" eyebrow={t.s1.eyebrow} title={t.s1.title} accent={t.s1.accent}>
            {t.s1.steps.map((s, i) => (
              <Step key={i} n={i + 1} title={s.title}>{richParagraphs(s.body)}</Step>
            ))}
            <FilmGrid lang={lang} ids={["ladowanie", "wlaczanie", "kod-ai", "wifi"]} />
            <VideoPlayer src="/instrukacja-kalkmate-bez-napisow.mp4" label={t.s1.videoLabel} />
          </Section>

          {/* 02 Klawiatura */}
          <Section id="klawiatura" eyebrow={t.s2.eyebrow} title={t.s2.title} accent={t.s2.accent}>
            <p className="text-[15px] leading-[1.65] text-[#F2EDE3]/65 mb-6">{richText(t.s2.intro)}</p>

            <KeyboardMap legend={t.s2.legend} keyRows={t.s2.keyRows} selected={selectedKey} onSelect={setSelectedKey} />

            <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-4 text-[14px]">
              {t.s2.keyRows.map((k, i) => (
                <KeyRow
                  key={i}
                  keyLabel={k.key}
                  desc={k.desc}
                  accent={k.accent}
                  active={selectedKey === k.key}
                  onSelect={() => setSelectedKey(k.key)}
                />
              ))}
            </div>

            <Note lang={lang}>{richText(t.s2.note)}</Note>

            <FilmGrid lang={lang} ids={["klawisze"]} />

            <AutoplayVideo src="/pokaz-klawiszy.mp4" label={t.s2.videoLabel} />
          </Section>

          {/* 03 AI */}
          <Section id="ai" eyebrow={t.s3.eyebrow} title={t.s3.title} accent={t.s3.accent}>
            <p className="text-[15px] leading-[1.65] text-[#F2EDE3]/65 mb-6">{richText(t.s3.intro)}</p>
            {t.s3.steps.map((s, i) => (
              <Step key={i} n={i + 1} title={s.title}>
                {richParagraphs(s.body)}
                {s.list && (
                  <ul className="mt-2 ml-4 list-disc text-[#F2EDE3]/65 space-y-1">
                    {s.list.map((li, j) => <li key={j}>{richText(li)}</li>)}
                  </ul>
                )}
              </Step>
            ))}
            <FilmGrid lang={lang} ids={["zdjecie", "dobre-zdjecie"]} />
          </Section>

          {/* 04 Notatki */}
          <Section id="notatki" eyebrow={t.s4.eyebrow} title={t.s4.title} accent={t.s4.accent}>
            <p className="text-[15px] leading-[1.65] text-[#F2EDE3]/65 mb-6">{richText(t.s4.intro)}</p>
            {t.s4.steps.map((s, i) => (
              <Step key={i} n={i + 1} title={s.title}>{richParagraphs(s.body)}</Step>
            ))}
          </Section>

          {/* 05 Bateria */}
          <Section id="bateria" eyebrow={t.s5.eyebrow} title={t.s5.title} accent={t.s5.accent}>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-4 text-[14px]">
              {t.s5.stats.map((s, i) => (
                <Stat key={i} val={s.val} unit={s.unit} label={s.label} />
              ))}
            </div>

            <Note lang={lang}>{richText(t.s5.note)}</Note>

            <p className="text-[15px] leading-[1.65] text-[#F2EDE3]/65 mt-6">{richText(t.s5.body)}</p>

            <FilmGrid lang={lang} ids={["ladowanie", "skladanie"]} />
          </Section>

          {/* 06 OTA */}
          <Section id="ota" eyebrow={t.s6.eyebrow} title={t.s6.title} accent={t.s6.accent}>
            <Step n={1} title={t.s6.step1Title}>{richText(t.s6.step1(serverVersion))}</Step>
            <Step n={2} title={t.s6.step2Title}>{richText(t.s6.step2)}</Step>
            <Note lang={lang}>{richText(t.s6.note)}</Note>

            <div className="mt-8">
              <p className="km-mono-eyebrow text-[#F2EDE3]/55 mb-3">{t.s6.versionLabel}</p>
              {/* Duzy limonkowy numer wersji wygladal na link (martwe klikniecia) — prowadzi do changelogu. */}
              <a href="#changelog" className="km-display text-3xl text-[#D8FF3D] inline-block hover:underline">v{serverVersion}</a>
              <p className="km-mono-eyebrow text-[#F2EDE3]/40 mt-1">{t.s6.versionHint}</p>
            </div>
          </Section>

          {/* 07 Problemy */}
          <Section id="problemy" eyebrow={t.s7.eyebrow} title={t.s7.title} accent={t.s7.accent}>
            {t.s7.problems.map((p, i) => (
              <Problem key={i} issue={p.issue} fix={p.fix} />
            ))}
            <ForgottenCode lang={lang} />
          </Section>

          {/* 08 FAQ */}
          <Section id="faq" eyebrow={t.s8.eyebrow} title={t.s8.title} accent={t.s8.accent}>
            {/* Natywne <details>/<summary>: odpowiedzi sa w HTML z serwera (SEO, FAQPage
                JSON-LD musi odpowiadac widocznej tresci), a rozwijanie dziala bez JS.
                name="pomoc-faq" = otwarta tylko jedna naraz (jak wczesniej). */}
            <div className="border border-[rgba(242,237,227,0.18)] divide-y divide-[rgba(242,237,227,0.10)]">
              {t.s8.faqs.map((f, i) => (
                <details key={i} name="pomoc-faq" className="group">
                  <summary className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left cursor-pointer list-none [&::-webkit-details-marker]:hidden hover:bg-[#F2EDE3]/[0.02] transition-colors">
                    <span className="text-[15px] font-medium text-[#F2EDE3]">{f.q}</span>
                    <span aria-hidden="true" className="km-mono-eyebrow text-[#D8FF3D] transition-transform group-open:rotate-45">+</span>
                  </summary>
                  <div className="px-5 pb-5 text-[14.5px] leading-[1.65] text-[#F2EDE3]/65">{faqText(f.a, lang)}</div>
                </details>
              ))}
            </div>
          </Section>

          {/* 09 Changelog */}
          <Section id="changelog" eyebrow={t.s9.eyebrow} title={t.s9.title} accent={t.s9.accent}>
            <p className="text-[14.5px] text-[#F2EDE3]/55 mb-6">{t.s9.intro}</p>
            <div className="border border-[rgba(242,237,227,0.18)]">
              {changelog.map((c, i) => (
                <div
                  key={c.v}
                  className={`px-5 py-4 grid grid-cols-[auto_minmax(0,1fr)] sm:grid-cols-[80px_100px_minmax(0,1fr)] gap-x-4 gap-y-2 items-baseline ${
                    i !== changelog.length - 1 ? "border-b border-[rgba(242,237,227,0.10)]" : ""
                  } ${i === 0 ? "bg-[#D8FF3D]/[0.04]" : ""}`}
                >
                  <span className={`km-mono-eyebrow ${i === 0 ? "text-[#D8FF3D]" : "text-[#F2EDE3]/55"}`}>
                    v{c.v} {i === 0 && "·"}
                  </span>
                  <span className="km-mono-eyebrow text-[#F2EDE3]/40">{c.date}</span>
                  <span className="col-span-2 sm:col-span-1 min-w-0 break-words text-[14px] text-[#F2EDE3]/80">{c.notes}</span>
                </div>
              ))}
            </div>
          </Section>

          {/* 10 Kontakt */}
          <Section id="kontakt" eyebrow={t.s10.eyebrow} title={t.s10.title} accent={t.s10.accent}>
            <p className="text-[15px] leading-[1.65] text-[#F2EDE3]/65 mb-6">
              {t.s10.intro.split("kontakt@kalkmate.pl")[0]}
              <a href="mailto:kontakt@kalkmate.pl" className="text-[#D8FF3D] hover:underline">kontakt@kalkmate.pl</a>
              {t.s10.intro.split("kontakt@kalkmate.pl")[1]}
            </p>

            {sent ? (
              <div className="border border-[#D8FF3D]/40 bg-[#D8FF3D]/[0.05] p-4">
                <p className="km-mono-eyebrow text-[#D8FF3D]">{t.s10.sentTitle}</p>
                <p className="text-sm text-[#F2EDE3]/80 mt-2">{t.s10.sentBody}</p>
                <button
                  onClick={() => setSent(false)}
                  className="mt-4 km-mono-eyebrow text-[#D8FF3D] hover:text-[#F2EDE3] transition-colors"
                >
                  {t.s10.sentAgain}
                </button>
              </div>
            ) : (
              <form onSubmit={submitContact} className="space-y-4 max-w-2xl">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="km-mono-eyebrow text-[#F2EDE3]/55 block mb-2">{t.s10.labelName}</label>
                    <input
                      type="text"
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      placeholder={t.s10.placeholderName}
                      required
                      maxLength={100}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="km-mono-eyebrow text-[#F2EDE3]/55 block mb-2">{t.s10.labelEmail}</label>
                    <input
                      type="email"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      placeholder={t.s10.placeholderEmail}
                      required
                      maxLength={150}
                      className={inputClass}
                    />
                  </div>
                </div>
                <div>
                  <label className="km-mono-eyebrow text-[#F2EDE3]/55 block mb-2">
                    {t.s10.labelSubject} <span className="text-[#F2EDE3]/30">· {t.s10.labelSubjectOptional}</span>
                  </label>
                  <input
                    type="text"
                    value={form.subject}
                    onChange={(e) => setForm({ ...form, subject: e.target.value })}
                    placeholder={t.s10.placeholderSubject}
                    maxLength={200}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="km-mono-eyebrow text-[#F2EDE3]/55 block mb-2">{t.s10.labelMessage}</label>
                  <textarea
                    value={form.message}
                    onChange={(e) => setForm({ ...form, message: e.target.value })}
                    placeholder={t.s10.placeholderMessage}
                    required
                    minLength={5}
                    maxLength={5000}
                    rows={6}
                    className={inputClass + " resize-y"}
                  />
                  <p className="km-mono-eyebrow text-[#F2EDE3]/30 mt-2">{form.message.length}/5000</p>
                </div>

                {error && (
                  <div className="border border-[#FF4D2E]/40 bg-[#FF4D2E]/[0.06] p-3">
                    <p className="km-mono-eyebrow text-[#FF4D2E]">{t.s10.errorLabel}</p>
                    <p className="text-sm text-[#FF4D2E] mt-1">{error}</p>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || !form.name || !form.email || !form.message}
                  className={`group px-6 py-4 km-mono-eyebrow flex items-center justify-between transition-colors ${
                    submitting
                      ? "bg-[#D8FF3D]/30 text-[#0B0B0B]/50 cursor-not-allowed"
                      : "bg-[#D8FF3D] text-[#0B0B0B] hover:bg-[#F2EDE3]"
                  }`}
                >
                  <span>{submitting ? t.s10.sending : t.s10.send}</span>
                  <span className="ml-4">→</span>
                </button>
              </form>
            )}
          </Section>
        </main>
      </div>

      {/* Footer */}
      <footer className="border-t border-[rgba(242,237,227,0.10)] mt-20 py-12">
        <div className="max-w-6xl mx-auto px-6 flex flex-col md:flex-row justify-between items-start gap-6">
          <div>
            <Link href={homeHref} className="km-display text-2xl">
              Kalk<span className="italic text-[#D8FF3D]">Mate</span>
            </Link>
            <p className="km-mono-eyebrow text-[#F2EDE3]/40 mt-2">{t.footerTagline}</p>
          </div>
          <div className="km-mono-eyebrow text-[#F2EDE3]/55 space-y-1">
            <Link href={localePath(lang, "/regulamin")} className="block hover:text-[#D8FF3D] transition-colors">{t.footerTerms}</Link>
            <Link href={localePath(lang, "/polityka-prywatnosci")} className="block hover:text-[#D8FF3D] transition-colors">{t.footerPrivacy}</Link>
            <a href="/docs/ce-declaration.pdf" target="_blank" rel="noopener noreferrer" className="block hover:text-[#D8FF3D] transition-colors">{t.footerCe}</a>
            <a href="mailto:kontakt@kalkmate.pl" className="block hover:text-[#D8FF3D] transition-colors">kontakt@kalkmate.pl</a>
          </div>
        </div>
      </footer>
    </div>
  );
}

// ============================================================
// Components
// ============================================================
