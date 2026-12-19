// Alerty dla admina.

import { FONT_MONO, body, escHtml, eyebrowBlock, headline, infoRow, infoTable, lead, shell } from "./layout";

// ---------------------------------------------------------------------------
// Alert dla admina (blokada logowania do panelu admina)
// ---------------------------------------------------------------------------
export interface AdminLockoutData {
  failures: number;
  windowMinutes: number;
  lockMinutes: number;
  ips: string[];
  at: string;
}

export function adminLockoutAlertEmail(d: AdminLockoutData): string {
  const rows =
    infoRow("Nieudane próby", escHtml(String(d.failures))) +
    infoRow("Okno", `${escHtml(String(d.windowMinutes))} min`) +
    infoRow("Blokada", `${escHtml(String(d.lockMinutes))} min`) +
    infoRow("Czas", escHtml(d.at)) +
    infoRow("Adresy IP", `<span style="font-family:${FONT_MONO};font-size:12px;">${d.ips.slice(0, 20).map(escHtml).join("<br>") || "-"}</span>`);
  const inner = `
    ${eyebrowBlock("Admin · Alert bezpieczeństwa")}
    ${headline("Blokada logowania admina.", "Blokada")}
    ${lead("Wykryto serię nieudanych prób logowania do panelu admina (kod TOTP / hasło). Logowanie do panelu zostało czasowo zablokowane dla wszystkich adresów IP. Istniejące sesje działają dalej.")}
    ${infoTable(rows)}
    ${body("Jeśli to nie Ty — rozważ rotację ADMIN_2FA_SECRET i wylogowanie pozostałych sesji (panel admina → sesje → wyloguj inne).")}
  `;
  return shell(inner, "pl", { footerLabel: "Alert systemowy" });
}
