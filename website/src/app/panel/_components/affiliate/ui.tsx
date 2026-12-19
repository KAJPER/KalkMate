// Wspolne style i drobne elementy UI zakladki "Program partnerski"
// (jak karty w zakladce Ustawienia).

import type { ReactNode } from "react";

export const CARD = "bg-[#0E0E0E] p-6 border border-[rgba(242,237,227,0.10)]";
export const EYEBROW = "km-mono-eyebrow text-[#D8FF3D]";
export const BTN_PRIMARY =
  "px-4 py-2 bg-[#D8FF3D] hover:bg-[#F2EDE3] text-[#0B0B0B] km-mono-eyebrow disabled:opacity-50 disabled:hover:bg-[#D8FF3D] transition-colors";
export const BTN_GHOST =
  "px-4 py-2 border border-[rgba(242,237,227,0.20)] hover:border-[#D8FF3D] text-[#F2EDE3]/80 hover:text-[#D8FF3D] km-mono-eyebrow transition-colors disabled:opacity-50 disabled:hover:border-[rgba(242,237,227,0.20)] disabled:hover:text-[#F2EDE3]/80";
export const INPUT =
  "w-full px-3 py-2.5 bg-[#0B0B0B] border border-[rgba(242,237,227,0.15)] focus:outline-none focus:border-[#D8FF3D] text-sm text-[#F2EDE3] placeholder:text-[#F2EDE3]/30 transition-colors";

export const TONE = {
  ok: "border-[#D8FF3D]/40 text-[#D8FF3D]",
  warn: "border-[#FFB800]/40 text-[#FFB800]",
  bad: "border-[#FF4D2E]/40 text-[#FF4D2E]",
  muted: "border-[rgba(242,237,227,0.20)] text-[#F2EDE3]/60",
} as const;
export type Tone = keyof typeof TONE;

export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`inline-block px-2 py-0.5 border km-mono-eyebrow whitespace-nowrap ${TONE[tone]}`}>{children}</span>;
}
