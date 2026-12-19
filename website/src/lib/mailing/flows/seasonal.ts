// Flow "seasonal-calendar" — kalendarz kampanii sezonowych (lib/mailing/seasonal.ts).
//
// NIE wysyla maili sam. Cron (co godzine, tylko gdy flow wlaczony) sprawdza
// date i w oknie [planowana wysylka − draftLeadDays, planowana wysylka] tworzy
// szkic newslettera "awaiting_approval" w tabeli szkicow MCP. Wysylka rusza
// dopiero po zatwierdzeniu przez wlasciciela w panelu. Idempotentnie: jeden
// szkic per wydarzenie per rok, wiec kolejne godziny/dni nic nie dublują.
//
// Konfiguracja (setFlowConfig("seasonal-calendar", {...})):
//   maturaStart: {"2027": "2027-05-04", "2028": "..."}  — start matury majowej
//   mockExams:   {"2026-12": "2026-12-08", "2027-03": "2027-03-16"}
//   draftLeadDays: 7, disabledEvents: ["mikolajki", ...]

import { getFlowConfig, registerFlow } from "../core";
import { buildMail } from "@/lib/newsletter";
import {
  DEFAULT_SEASONAL_CONFIG,
  SEASONAL_FLOW_ID,
  fmtPl,
  nextOccurrence,
  normalizeSeasonalConfig,
  runSeasonalCalendar,
  warsawToday,
  type SeasonalConfig,
} from "../seasonal";

export async function seasonalConfig(): Promise<SeasonalConfig> {
  return normalizeSeasonalConfig(await getFlowConfig<SeasonalConfig>(SEASONAL_FLOW_ID, DEFAULT_SEASONAL_CONFIG));
}

registerFlow({
  id: SEASONAL_FLOW_ID,
  name: "Kalendarz sezonowy (szkice do akceptacji)",
  description:
    "Matura −100/−30/−7 dni, wrzesień, próbne matury, Mikołajki, Święta + kampania dla rodziców. " +
    "Tydzień przed planowaną wysyłką tworzy szkic newslettera do Twojej akceptacji — sam niczego nie wysyła.",
  category: "marketing",
  defaultEnabled: true,
  run: async () => {
    const created = await runSeasonalCalendar(await seasonalConfig());
    if (created.length) console.log(`[seasonal] nowe szkice do akceptacji: ${created.map((d) => d.subject).join(" | ")}`);
    return 0; // szkice, nie wysylki
  },
  preview: async () => {
    let cfg = DEFAULT_SEASONAL_CONFIG;
    try {
      cfg = await seasonalConfig();
    } catch {
      // podglad bez bazy — domyslny config
    }
    const today = warsawToday();
    const next = nextOccurrence(today, cfg);
    if (!next) {
      return {
        subject: "Brak zaplanowanych wydarzeń",
        html: "<p>Brak nadchodzących wydarzeń — uzupełnij datę matury na kolejny rok w konfiguracji flow (maturaStart).</p>",
      };
    }
    const content = next.event.content(next.ctx);
    const mail = buildMail(content, "podglad@example.com", null, "pl");
    return {
      subject: `[${next.event.name} · wysyłka ${fmtPl(next.ctx.sendDate)}] ${mail.subject}`,
      html: mail.html,
    };
  },
});
