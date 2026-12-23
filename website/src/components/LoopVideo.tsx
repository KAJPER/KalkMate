"use client";

import { useEffect, useRef, useState } from "react";
import { type Locale } from "@/lib/i18n";

// Zapetlony render bez dzwieku (public/filmy/strona).
// - plakat (.webp) = pierwsza klatka filmu, widoczny od razu i bez JS,
// - film pobieramy dopiero po zdarzeniu load i gdy jest blisko ekranu,
// - poza ekranem stoi (bateria telefonu),
// - "ogranicz ruch" / oszczedzanie danych: zostaje plakat, film rusza po kliknieciu,
// - przycisk pauzy: ruch trwa dluzej niz 5 s, wiec musi dac sie zatrzymac (WCAG 2.2.2).
// Tlo filmow to dokladnie #0B0B0B — klasc tylko na takim tle.

const LABELS: Record<Locale, { play: string; pause: string }> = {
  pl: { play: "Odtwórz animację", pause: "Zatrzymaj animację" },
  en: { play: "Play animation", pause: "Pause animation" },
  de: { play: "Animation abspielen", pause: "Animation anhalten" },
  cs: { play: "Přehrát animaci", pause: "Pozastavit animaci" },
  sk: { play: "Prehrať animáciu", pause: "Pozastaviť animáciu" },
  lt: { play: "Paleisti animaciją", pause: "Sustabdyti animaciją" },
  be: { play: "Прайграць анімацыю", pause: "Спыніць анімацыю" },
  es: { play: "Reproducir animación", pause: "Pausar animación" },
  pt: { play: "Reproduzir animação", pause: "Pausar animação" },
  fr: { play: "Lire l’animation", pause: "Mettre l’animation en pause" },
  it: { play: "Riproduci animazione", pause: "Metti in pausa l’animazione" },
};

export default function LoopVideo({
  name, lang, alt, className = "", priority = false,
}: {
  /** Nazwa pliku w public/filmy/strona bez rozszerzenia. */
  name: string;
  lang: Locale;
  alt: string;
  className?: string;
  /** Plakat w pierwszym ekranie (Hero) — bez leniwego ladowania. */
  priority?: boolean;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  // Decyzja uzytkownika (przycisk) wygrywa z autoodtwarzaniem.
  const userPaused = useRef(false);
  const [load, setLoad] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      conn?.saveData || conn?.effectiveType === "slow-2g" || conn?.effectiveType === "2g"
    ) {
      userPaused.current = true;
    }
    const io = new IntersectionObserver(([e]) => {
      const v = videoRef.current;
      if (e.isIntersecting && !userPaused.current) {
        setLoad(true);
        v?.play().catch(() => {});
      } else {
        v?.pause();
      }
    }, { rootMargin: "100px 0px" });
    const start = () => io.observe(box);
    if (document.readyState === "complete") start();
    else window.addEventListener("load", start, { once: true });
    return () => { window.removeEventListener("load", start); io.disconnect(); };
  }, []);

  const toggle = () => {
    const v = videoRef.current;
    if (v && !v.paused) {
      userPaused.current = true;
      v.pause();
    } else {
      userPaused.current = false;
      setLoad(true); // pierwszy raz: film wstawi sie do DOM i ruszy przez autoPlay
      v?.play().catch(() => {});
    }
  };

  const label = playing ? LABELS[lang].pause : LABELS[lang].play;
  return (
    <div ref={boxRef} className={`relative ${className}`}>
      {/* Zwykly <img>: plakat jest juz zmniejszony i skompresowany pod to miejsce. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/filmy/strona/${name}.webp`}
        alt={alt}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        className="absolute inset-0 w-full h-full object-contain"
      />
      {load && (
        <video
          ref={videoRef}
          src={`/filmy/strona/${name}.mp4`}
          autoPlay
          muted
          loop
          playsInline
          aria-hidden="true"
          tabIndex={-1}
          onPlay={() => setPlaying(true)}
          onPlaying={() => setShown(true)}
          onPause={() => setPlaying(false)}
          className={`absolute inset-0 w-full h-full object-contain ${shown ? "" : "opacity-0"}`}
        />
      )}
      <button
        type="button"
        onClick={toggle}
        aria-label={label}
        title={label}
        className="absolute bottom-2 right-2 z-10 w-11 h-11 flex items-center justify-center text-[#F2EDE3]/45 hover:text-[#D8FF3D] focus-visible:text-[#D8FF3D] focus-visible:outline-2 focus-visible:outline-[#D8FF3D] transition-colors cursor-pointer"
      >
        <svg viewBox="0 0 24 24" className="w-4 h-4" fill="currentColor" aria-hidden="true">
          {playing ? <path d="M6 4h4v16H6zM14 4h4v16h-4z" /> : <path d="M6 4l14 8-14 8z" />}
        </svg>
      </button>
    </div>
  );
}
