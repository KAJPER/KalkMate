// Helpery tekstu strony /pomoc: lekki markup (**bold**, `kod`), linkowanie adresów,
// odpowiedzi FAQ i fallback changeloga firmware.

import type React from "react";
import Link from "next/link";
import { localePath, type Locale } from "@/lib/i18n";
import { FAQ_LINK_RE } from "@/components/pomocFaqData";

// ============================================================
// richText — lekki markup: **bold** i `code`, bez Markdown-parsera.
// ============================================================
export function richText(s: string): React.ReactNode {
  const parts = s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((p, i) => {
    if (p.startsWith("**") && p.endsWith("**")) {
      return <strong key={i} className="text-[#F2EDE3]">{p.slice(2, -2)}</strong>;
    }
    if (p.startsWith("`") && p.endsWith("`")) {
      return <code key={i} className="km-mono-eyebrow text-[#D8FF3D]">{p.slice(1, -1)}</code>;
    }
    return <span key={i}>{linkify(p)}</span>;
  });
}

// "kalkmate.pl/panel" i "kontakt@kalkmate.pl" w tekstach pomocy jako klikalne
// linki — Clarity pokazywal martwe klikniecia na /pomoc (ludzie tapali w adresy).
export const LINK_RE = /(kontakt@kalkmate\.pl|kalkmate\.pl(?:\/[a-z0-9\-/]+)?)/g;

export function linkify(s: string): React.ReactNode {
  const parts = s.split(LINK_RE);
  if (parts.length === 1) return s;
  return parts.map((p, i) => {
    if (i % 2 === 0) return p;
    const href = p.includes("@") ? `mailto:${p}` : p.slice("kalkmate.pl".length) || "/";
    return <a key={i} href={href} className="text-[#D8FF3D] hover:underline">{p}</a>;
  });
}

// Odpowiedz FAQ: [etykieta](/sciezka#kotwica) -> link w jezyku strony (localePath),
// reszta przez linkify. Ten sam tekst (bez markupu) idzie do JSON-LD — pomocFaqData.ts.
export function faqText(s: string, lang: Locale): React.ReactNode {
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const m of s.matchAll(FAQ_LINK_RE)) {
    const idx = m.index ?? 0;
    if (idx > last) out.push(<span key={`t${last}`}>{linkify(s.slice(last, idx))}</span>);
    out.push(
      <Link key={`l${idx}`} href={localePath(lang, m[2])} className="text-[#D8FF3D] hover:underline">
        {m[1]}
      </Link>,
    );
    last = idx + m[0].length;
  }
  if (last < s.length) out.push(<span key={`t${last}`}>{linkify(s.slice(last))}</span>);
  return out;
}

export function richParagraphs(s: string): React.ReactNode {
  const paras = s.split("\n\n");
  return paras.map((p, i) => (
    <span key={i}>
      {i > 0 && <><br /><br /></>}
      {richText(p)}
    </span>
  ));
}

// Wartosc poczatkowa/fallback — realne dane ciagniemy z /api/firmware/changelog
// (single source of truth: firmware-private/releases.json karmiony przez deploy.ps1).
export const CHANGELOG_FALLBACK = [
  { v: "1.4.1", date: "2026-05-28", notes: "Bezpieczeństwo: Signed OTA (ECDSA P-256) + obfuskacja API key w binarce — chronione przed wstrzyknięciem firmware i strings extraction" },
  { v: "1.4.0", date: "2026-05-28", notes: "Bezpieczeństwo: OTA wymaga autoryzacji (x-api-key + zarejestrowany device-id), pliki .bin poza public/" },
  { v: "1.3.9", date: "2026-05-28", notes: "Kamera: test rotacji — tylko vflip + Serial log z aktualną konfiguracją" },
  { v: "1.3.8", date: "2026-05-28", notes: "Kamera: hmirror+vflip dla rotacji 180° (sensor zamontowany do góry nogami)" },
  { v: "1.3.7", date: "2026-05-28", notes: "Kamera OV2640: AEC/AGC/AWB włączone + gamma/lens correction + 5-klatkowy warm-up (fix prześwietlenia + zielonego tintu)" },
  { v: "1.3.6", date: "2026-05-28", notes: "Polskie znaki UTF-8 → ASCII w odpowiedziach AI + błędach (wzorzec z tests.h)" },
  { v: "1.3.5", date: "2026-05-28", notes: "Auto-sync licencji z serwera do NVS (fix dla x-license-key 403)" },
  { v: "1.3.4", date: "2026-05-28", notes: "Kamera UXGA 1600×1200 (max sensora 2MP) + auto-WiFi po AI menu z 3s delay" },
  { v: "1.3.3", date: "2026-05-28", notes: "Solve_screen: camBegin → capture → camEnd przed WiFi (anty-XCLK interference)" },
  { v: "1.3.2", date: "2026-05-28", notes: "Wspólny bus I2C dla MCP23017 + OV2640 SCCB (fix Error 263)" },
  { v: "1.3.1", date: "2026-05-28", notes: "Kamera: CAMERA_GRAB_WHEN_EMPTY + fb_count=1 (fix freeze ekranu testu)" },
  { v: "1.3.0", date: "2026-05-28", notes: "Kamera OV2640 — realny test w Settings + pełna persistencja ustawień w NVS" },
  { v: "1.2.0", date: "2026-05-27", notes: "Production release PCB v4: kontrast 60, VBAT watchdog, early-battery splash" },
  { v: "1.1.5", date: "2026-05-27", notes: "Niski kontrast OLED (anty-brownout na batery LiPo) + VBAT watchdog co 2s" },
  { v: "1.1.4", date: "2026-05-27", notes: "Diagnostic markery wokół powrotu z runCalculator dla logowania crashy" },
  { v: "1.1.3", date: "2026-05-27", notes: "Wyłączenie auto-WiFi przy boot (peak prądu psuł LiPo)" },
  { v: "1.1.2", date: "2026-05-27", notes: "Early battery check + splash NISKA BATERIA przed boost EN" },
  { v: "1.1.1", date: "2026-05-27", notes: "Lazy WiFi init z 2s opóźnieniem po menu (anty-brownout)" },
  { v: "1.1.0", date: "2026-05-27", notes: "Pomiar baterii LiPo + ikonka + auto-shutdown + ekran w Ustawieniach + charging detect" },
  { v: "1.0.0", date: "2026-05-26", notes: "Migracja na PCB v4 (ESP32-S3-WROOM-1-N16R8 + native USB-C)" },
  { v: "0.6.8", date: "2026-05-18", notes: "Reset fabryczny w Settings (NVS + SPIFFS + restart)" },
  { v: "0.6.7", date: "2026-05-15", notes: "Streaming HTTP do PSRAM — fix przy 28+ sprawdzianach" },
  { v: "0.6.6", date: "2026-05-15", notes: "Streaming JSON do SPIFFS + polskie znaki w tytułach" },
  { v: "0.6.5", date: "2026-05-15", notes: "Cache tytułów sprawdzianów — eliminuje lagi listy" },
  { v: "0.6.4", date: "2026-05-15", notes: "WiFi scan: reset radia przed skanem (fix dla niedostępnej zapisanej sieci)" },
  { v: "0.6.3", date: "2026-05-15", notes: "LaTeX: sqrt[n], overrightarrow, środowiska cases/bmatrix" },
  { v: "0.6.2", date: "2026-05-15", notes: "LaTeX stripper: greckie, zbiory, logika, strzałki, mathbb, vec" },
  { v: "0.6.1", date: "2026-05-15", notes: "Funkcje matematyczne LaTeX (log, ln, sin, cos itd.)" },
  { v: "0.6.0", date: "2026-05-15", notes: "GPA7 OUTPUT HIGH przy boot — MT3608 EN nie floatuje" },
  { v: "0.5.8", date: "2026-05-09", notes: "Settings — reorganizacja (Preferencje/Konto/System/Diagnostyka)" },
  { v: "0.5.4", date: "2026-05-08", notes: "JSON-aware parser dla notes/tests (fix dla LaTeX z [ { } ])" },
  { v: "0.5.0", date: "2026-05-07", notes: "Parowanie deviceId + unlockCode, Status konta w Settings" },
  { v: "0.4.9", date: "2026-05-08", notes: "Nowy keyboard mapping po przelutowaniu klawiatury" },
  { v: "0.4.7", date: "2026-05-06", notes: "Mapowanie klawiatury — kreator z zapisem do NVS" },
  { v: "0.4.6", date: "2026-05-06", notes: "Pin Driver Test — diagnostyka MCP23017" },
  { v: "0.4.0", date: "2026-04-30", notes: "Notatki + Sprawdziany przez WiFi sync" },
  { v: "0.3.0", date: "2026-04-25", notes: "Tryb AI: zdjęcie / tekst / historia" },
  { v: "0.2.0", date: "2026-04-20", notes: "OTA update przez HTTPS" },
  { v: "0.1.0", date: "2026-04-15", notes: "Pierwsza działająca wersja: kalkulator + WiFi" },
];
