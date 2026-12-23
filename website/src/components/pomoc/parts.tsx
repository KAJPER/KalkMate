// Małe komponenty prezentacyjne strony /pomoc (sekcja, krok, notka, wideo, mapa klawiszy…).

import { useRef, useState } from "react";
import type React from "react";
import type { Locale } from "@/lib/i18n";
import { linkify } from "./text";
import type { KeyRowT } from "./types";
import { FILM_TEXTS, filmFile, type FilmId } from "./films";

export function Section({ id, eyebrow, title, accent, children }: {
  id: string; eyebrow: string; title: string; accent?: string; children: React.ReactNode;
}) {
  let titleHtml: React.ReactNode = title;
  if (accent && title.includes(accent)) {
    const parts = title.split(accent);
    titleHtml = <>{parts[0]}<span className="italic text-[#D8FF3D]">{accent}</span>{parts[1]}</>;
  }
  return (
    <section id={id} className="scroll-mt-24">
      <div className="border-b border-[rgba(242,237,227,0.10)] pb-3 mb-8 flex items-center gap-3">
        <span className="w-1.5 h-1.5 bg-[#D8FF3D] rounded-full" />
        {/* Limonkowa etykieta wygladala na link — teraz to kotwica do sekcji (link do udostepnienia). */}
        <a href={`#${id}`} className="km-mono-eyebrow text-[#D8FF3D] hover:underline">{eyebrow}</a>
      </div>
      <h2 className="km-display text-[clamp(36px,4vw,56px)] leading-[1] mb-8">{titleHtml}</h2>
      <div className="space-y-6">{children}</div>
    </section>
  );
}

export function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[48px_1fr] gap-4">
      <div className="km-display text-2xl text-[#D8FF3D] leading-none">0{n}.</div>
      <div>
        <h3 className="text-[18px] font-semibold text-[#F2EDE3] mb-2">{title}</h3>
        <div className="text-[14.5px] leading-[1.65] text-[#F2EDE3]/65">{children}</div>
      </div>
    </div>
  );
}

// Etykieta notki byla na sztywno "/ NOTKA" we wszystkich jezykach.
export const NOTE_LABEL: Record<Locale, string> = {
  pl: "/ NOTKA", en: "/ NOTE", de: "/ HINWEIS", cs: "/ POZNÁMKA", sk: "/ POZNÁMKA", lt: "/ PASTABA",
  be: "/ ЗАЎВАГА", es: "/ NOTA", pt: "/ NOTA", fr: "/ REMARQUE", it: "/ NOTA",
};

export function Note({ lang, children }: { lang: Locale; children: React.ReactNode }) {
  return (
    <div className="border-l-2 border-[#D8FF3D] bg-[#D8FF3D]/[0.04] px-4 py-3 my-4">
      <p className="km-mono-eyebrow text-[#D8FF3D] mb-1">{NOTE_LABEL[lang]}</p>
      <p className="text-[14px] text-[#F2EDE3]/80 leading-[1.6]">{children}</p>
    </div>
  );
}

export function VideoPlayer({ src, label }: { src: string; label: string }) {
  return (
    <div className="mt-6 border border-[rgba(242,237,227,0.18)] bg-[#0B0B0B] overflow-hidden">
      <p className="km-mono-eyebrow text-[#F2EDE3]/55 px-4 pt-3 pb-2">/ {label}</p>
      <video
        controls
        playsInline
        preload="metadata"
        className="w-full block"
        style={{ maxHeight: "560px" }}
      >
        <source src={src} type="video/mp4" />
      </video>
    </div>
  );
}

// Klik = pauza/wznowienie (bez tego klikniecia w wideo byly martwe w Clarity).
export function AutoplayVideo({ src, label }: { src: string; label: string }) {
  const [paused, setPaused] = useState(false);
  return (
    <div className="mt-6 border border-[rgba(242,237,227,0.18)] bg-[#0B0B0B] overflow-hidden">
      <p className="km-mono-eyebrow text-[#F2EDE3]/55 px-4 pt-3 pb-2">/ {label}{paused && " · ❚❚"}</p>
      <video
        autoPlay
        loop
        muted
        playsInline
        onClick={(e) => {
          const v = e.currentTarget;
          if (v.paused) v.play().catch(() => {}); else v.pause();
        }}
        onPlay={() => setPaused(false)}
        onPause={() => setPaused(true)}
        className="w-full block cursor-pointer"
        style={{ maxHeight: "480px" }}
      >
        <source src={src} type="video/mp4" />
      </video>
    </div>
  );
}

// Kwadratowe filmy instruktazowe: dwa obok siebie, na telefonie jeden pod drugim.
export function FilmGrid({ lang, ids }: { lang: Locale; ids: FilmId[] }) {
  return (
    <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
      {ids.map((id) => <Film key={id} lang={lang} id={id} />)}
    </div>
  );
}

// Do klikniecia laduje sie tylko plakat (preload="none"); potem zwykle kontrolki przegladarki.
function Film({ lang, id }: { lang: Locale; id: FilmId }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  const { src, poster, loop } = filmFile(id, lang);
  const { play, films } = FILM_TEXTS[lang];
  const [title, desc] = films[id];
  return (
    <figure className="border border-[rgba(242,237,227,0.18)] bg-[#0F0F0F] overflow-hidden flex flex-col">
      <div className="relative aspect-square">
        <video
          ref={ref}
          src={src}
          poster={poster}
          preload="none"
          muted
          playsInline
          loop={loop}
          controls={started}
          aria-label={title}
          tabIndex={started ? 0 : -1}
          onPlay={() => setStarted(true)}
          className="absolute inset-0 w-full h-full object-contain"
        />
        {!started && (
          <button
            type="button"
            aria-label={`${play}: ${title}`}
            onClick={() => {
              setStarted(true);
              ref.current?.focus();
              ref.current?.play().catch(() => setStarted(false));
            }}
            className="group/film absolute inset-0 w-full flex items-end p-4 cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#D8FF3D]"
          >
            <span aria-hidden="true" className="w-12 h-12 rounded-full bg-[#D8FF3D] flex items-center justify-center transition-transform group-hover/film:scale-110">
              <svg viewBox="0 0 24 24" className="w-5 h-5 ml-0.5" fill="#0B0B0B"><path d="M6 4l14 8-14 8z" /></svg>
            </span>
          </button>
        )}
      </div>
      <figcaption className="border-t border-[rgba(242,237,227,0.10)] px-4 py-4">
        <p className="text-[15px] font-semibold text-[#F2EDE3]">{title}</p>
        <p className="mt-1 text-[14px] leading-[1.6] text-[#F2EDE3]/65">{desc}</p>
      </figcaption>
    </figure>
  );
}

// Klawisze sa klikalne — pokazuja funkcje pod siatka i podswietlaja wiersz
// w liscie ponizej. Wczesniej to byly zwykle <div>y, a Clarity notowal na
// /pomoc martwe i "wsciekle" klikniecia (ludzie tapali w klawisze).
export function KeyboardMap({
  legend, keyRows, selected, onSelect,
}: {
  legend: { nav: string; panic: string; standard: string };
  keyRows: KeyRowT[];
  selected: string;
  onSelect: (k: string) => void;
}) {
  // 6 rzedów × 5 kolumn = 30 slotów, 27 klawiszy fizycznych
  const layout: (string | null)[][] = [
    [null,  "√",   "%",   "MU",  null ],
    ["MC",  "MR",  "M−",  "M+",  "÷"  ],
    ["±",   "7",   "8",   "9",   "×"  ],
    ["▶",   "4",   "5",   "6",   "−"  ],
    ["C/CE","1",   "2",   "3",   "+"  ],
    ["0",   "00",  ".",   "=",   null ],
  ];
  const navKeys = new Set(["8", "2", "4", "6", "5"]);
  const selectedDesc = keyRows.find((r) => r.key === selected)?.desc ?? legend.standard;
  return (
    <div className="border border-[rgba(242,237,227,0.18)] p-4 bg-[#0B0B0B] inline-block max-w-full">
      <div className="grid grid-cols-5 gap-2">
        {layout.flat().map((k, i) => {
          if (!k) return <div key={i} className="w-14 h-14" />;
          const isNav = navKeys.has(k);
          const isMu = k === "MU";
          const isSel = k === selected;
          return (
            <button
              key={i}
              type="button"
              onClick={() => onSelect(k)}
              aria-pressed={isSel}
              className={`w-14 h-14 flex items-center justify-center font-bold text-[15px] border cursor-pointer transition-transform active:scale-95 ${
                isNav
                  ? "bg-[#D8FF3D]/15 border-[#D8FF3D] text-[#D8FF3D]"
                  : isMu
                  ? "bg-[#FF4D2E]/15 border-[#FF4D2E] text-[#FF4D2E]"
                  : "border-[rgba(242,237,227,0.18)] text-[#F2EDE3] hover:border-[#F2EDE3]/50"
              } ${isSel ? "ring-2 ring-[#F2EDE3] ring-offset-2 ring-offset-[#0B0B0B]" : ""}`}
            >
              {k}
            </button>
          );
        })}
      </div>
      <p aria-live="polite" className="mt-4 min-h-[2.5em] max-w-[312px] text-[14px] text-[#F2EDE3]/80">
        <span className="font-bold text-[#F2EDE3]">{selected}</span> — {selectedDesc}
      </p>
      {/* Legenda tez reaguje na klik (wybiera przykladowy klawisz danej grupy) —
          kolorowe etykiety wygladaly na przyciski i zbieraly martwe klikniecia. */}
      <div className="mt-4 flex flex-wrap gap-4 text-[12px]">
        <button type="button" onClick={() => onSelect("5")} className="km-mono-eyebrow text-[#D8FF3D] cursor-pointer hover:underline">■ {legend.nav}</button>
        <button type="button" onClick={() => onSelect("MU")} className="km-mono-eyebrow text-[#FF4D2E] cursor-pointer hover:underline">■ {legend.panic}</button>
        <button type="button" onClick={() => onSelect("7")} className="km-mono-eyebrow text-[#F2EDE3]/55 cursor-pointer hover:underline">■ {legend.standard}</button>
      </div>
    </div>
  );
}

export function KeyRow({
  keyLabel, desc, accent, active, onSelect,
}: { keyLabel: string; desc: string; accent?: boolean; active?: boolean; onSelect?: () => void }) {
  return (
    <button type="button" onClick={onSelect} aria-pressed={!!active} className="flex items-center gap-4 text-left cursor-pointer group/key">
      <div className={`min-w-[60px] px-3 py-2 text-center font-bold border ${
        accent ? "bg-[#D8FF3D]/15 border-[#D8FF3D] text-[#D8FF3D]" : "border-[rgba(242,237,227,0.18)] text-[#F2EDE3]"
      } ${active ? "ring-2 ring-[#F2EDE3] ring-offset-2 ring-offset-[#0B0B0B]" : ""}`}>
        {keyLabel}
      </div>
      <span className={active ? "text-[#F2EDE3]" : "text-[#F2EDE3]/70 group-hover/key:text-[#F2EDE3]"}>{desc}</span>
    </button>
  );
}

export function Problem({ issue, fix }: { issue: string; fix: string }) {
  return (
    <div className="border border-[rgba(242,237,227,0.18)] p-5">
      <div className="flex items-start gap-3 mb-3">
        <span className="km-mono-eyebrow text-[#FF4D2E] mt-1">/ PROBLEM</span>
      </div>
      <h3 className="text-[16px] font-semibold text-[#F2EDE3] mb-3">{issue}</h3>
      <div className="flex items-start gap-3">
        <span className="km-mono-eyebrow text-[#D8FF3D] min-w-[60px] mt-1">/ FIX</span>
        <p className="text-[14.5px] leading-[1.65] text-[#F2EDE3]/70 flex-1">{linkify(fix)}</p>
      </div>
    </div>
  );
}

// Reset fabryczny kasuje dane, wiec ostrzezenie stoi przed filmem i jest czerwone.
export function ForgottenCode({ lang }: { lang: Locale }) {
  const { issue, fix, warning } = FILM_TEXTS[lang].forgot;
  return (
    <div id="zapomniany-kod" className="scroll-mt-24">
      <Problem issue={issue} fix={fix} />
      <p className="border-l-2 border-[#FF4D2E] bg-[#FF4D2E]/[0.06] px-4 py-3 mt-4 text-[14px] leading-[1.6] text-[#F2EDE3]/85">
        <span aria-hidden="true" className="font-bold text-[#FF4D2E] mr-2">!</span>{warning}
      </p>
      <FilmGrid lang={lang} ids={["zapomniany-kod"]} />
    </div>
  );
}

export function Stat({ val, unit, label }: { val: string; unit?: string; label: string }) {
  return (
    <div className="border border-[rgba(242,237,227,0.18)] p-4">
      <div className="km-display text-3xl text-[#F2EDE3]">
        {val}
        {unit && <span className="text-[#F2EDE3]/40 text-lg ml-1">{unit}</span>}
      </div>
      <p className="km-mono-eyebrow text-[#F2EDE3]/55 mt-2">{label}</p>
    </div>
  );
}
