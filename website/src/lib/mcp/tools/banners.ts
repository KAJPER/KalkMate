// Banery promocyjne na stronie (scope banners:write). Walidacja = ta sama
// co w panelu (lib/siteBanners.ts validateBannerInput). Nowy baner powstaje
// jako NIEAKTYWNY szkic; aktywacja (pokazanie klientom) wymaga jawnego
// `activate: true` + `confirm: true` — Claude ma o to zapytac wlasciciela.

import { z } from "zod";
import {
  BANNER_PALETTE, BANNER_PAGES, BANNER_TONES, MAX_BANNERS, MAX_LABEL, MAX_TEXT,
  bannerAdminView, createBanner, getBanner, listBanners, updateBanner, validateBannerInput, type BannerInput,
} from "@/lib/siteBanners";
import { defineTool, ToolError, type McpTool } from "./types";

const localized = (max: number) =>
  z.object({ pl: z.string().max(max).optional(), en: z.string().max(max).optional(), de: z.string().max(max).optional() });

const bannerFields = {
  text: localized(MAX_TEXT).describe(`Tekst paska (jedna linia, max ${MAX_TEXT} znaków); pl wymagany przy tworzeniu, en/de dla wersji obcojęzycznych`).optional(),
  linkUrl: z.string().max(500).optional().describe("Link: ścieżka na stronie (/koszyk, /#kup) albo https://…; pusty = bez linku"),
  linkLabel: localized(MAX_LABEL).optional().describe("Tekst przycisku linku, np. {pl:'Kup teraz'}"),
  tone: z.enum(BANNER_TONES).optional().describe("Gotowy styl: brand (limonka), info, success, warning, danger"),
  startsAtLocal: z.string().optional().describe("Początek: 'RRRR-MM-DD GG:MM' czasu polskiego; pusty = od razu"),
  endsAtLocal: z.string().optional().describe("Koniec (wyłącznie): 'RRRR-MM-DD GG:MM' czasu polskiego — ustaw zawsze dla promocji z terminem"),
  couponCode: z.string().max(40).optional().describe("Kod kuponu pokazany na pasku z przyciskiem 'kopiuj' (musi istnieć — utwórz create_coupon)"),
  pages: z.enum(BANNER_PAGES).optional().describe("all = każda strona publiczna, home = tylko strona główna"),
  priority: z.number().int().min(-1000).max(1000).optional().describe("Wyższy = wyżej; na stronie max 3 banery naraz"),
  dismissible: z.boolean().optional().describe("Czy klient może zamknąć pasek (domyślnie tak)"),
};

type BannerArgs = {
  text?: { pl?: string; en?: string; de?: string };
  linkUrl?: string;
  linkLabel?: { pl?: string; en?: string; de?: string };
  tone?: (typeof BANNER_TONES)[number];
  startsAtLocal?: string;
  endsAtLocal?: string;
  couponCode?: string;
  pages?: (typeof BANNER_PAGES)[number];
  priority?: number;
  dismissible?: boolean;
};

function toBody(a: BannerArgs): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(a)) if (v !== undefined) body[k] = v;
  return body;
}

function view(b: Parameters<typeof bannerAdminView>[0]) {
  const v = bannerAdminView(b);
  return {
    id: v.id, status: v.status, active: v.active, text: v.text, linkUrl: v.linkUrl, linkLabel: v.linkLabel, tone: v.tone,
    startsAtLocal: v.startsAtLocal, endsAtLocal: v.endsAtLocal, couponCode: v.couponCode, pages: v.pages, priority: v.priority,
    dismissible: v.dismissible, updatedAt: new Date(v.updatedAt).toISOString(),
  };
}

function activationCheck(activate: boolean | undefined, confirm: boolean | undefined): void {
  if (activate && confirm !== true) {
    throw new ToolError("Aktywacja banera pokaże go wszystkim klientom. Zapytaj właściciela i wywołaj ponownie z confirm: true.");
  }
}

export const bannerTools: McpTool[] = [
  defineTool({
    name: "list_banners",
    title: "Lista banerów",
    description: "Banery promocyjne (pasek na górze strony) ze statusem: live (widoczny teraz), scheduled, expired, disabled (szkic/wyłączony). Daty w czasie polskim.",
    scope: "banners:write",
    inputSchema: {},
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    async handler() {
      const list = (await listBanners()).map(view);
      const live = list.filter((b) => b.status === "live").length;
      return { summary: `${list.length} banerów (widocznych teraz: ${live}).`, data: { banners: list, tones: BANNER_TONES, palette: Object.keys(BANNER_PALETTE), maxBanners: MAX_BANNERS } };
    },
  }),
  defineTool({
    name: "create_banner",
    title: "Utwórz baner",
    description:
      "Tworzy baner promocyjny na górze strony. Domyślnie jako NIEAKTYWNY szkic (właściciel może go włączyć w panelu). " +
      "Żeby od razu go pokazać klientom, podaj activate: true ORAZ confirm: true — rób to tylko po wyraźnej zgodzie właściciela. " +
      "Tekst zwykły, bez HTML/emoji-spamu, krótki (np. 'Mikołajki: −10% z kodem MIKOLAJKI10 do 6.12'). Dla promocji ustaw endsAtLocal.",
    scope: "banners:write",
    inputSchema: {
      ...bannerFields,
      text: localized(MAX_TEXT).describe(`Tekst paska; pl wymagany (max ${MAX_TEXT} znaków), en/de opcjonalnie`),
      activate: z.boolean().optional().describe("true = od razu aktywny (wymaga confirm: true)"),
      confirm: z.boolean().optional().describe("Potwierdzenie właściciela dla activate"),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    async handler({ activate, confirm, ...rest }) {
      activationCheck(activate, confirm);
      const v = validateBannerInput({ ...toBody(rest), active: activate === true });
      if (!v.ok) throw new ToolError(v.error);
      const created = await createBanner(v.value);
      if (created === "limit") throw new ToolError(`Najwyżej ${MAX_BANNERS} banerów — usuń stare w panelu.`);
      const b = view(created);
      return { summary: `Utworzono baner ${b.active ? "AKTYWNY" : "jako szkic (nieaktywny)"}: „${b.text.pl}”.`, data: b };
    },
  }),
  defineTool({
    name: "update_banner",
    title: "Edytuj baner",
    description:
      "Zmienia istniejący baner (id z list_banners). Podaj tylko zmieniane pola. active: true (włączenie/pokazanie klientom) wymaga confirm: true po zgodzie właściciela; active: false wyłącza bez potwierdzenia.",
    scope: "banners:write",
    inputSchema: {
      id: z.string().min(1).max(100).describe("id banera"),
      ...bannerFields,
      active: z.boolean().optional().describe("true = włącz (wymaga confirm: true), false = wyłącz"),
      confirm: z.boolean().optional().describe("Potwierdzenie właściciela dla active: true"),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async handler({ id, active, confirm, ...rest }) {
      const existing = await getBanner(id);
      if (!existing) throw new ToolError("Nie ma banera o tym id.");
      if (active === true && !existing.active) activationCheck(true, confirm);
      const { id: _i, version: _v, createdAt: _c, updatedAt: _u, ...base } = existing;
      void _i; void _v; void _c; void _u;
      const body = toBody(rest);
      if (active !== undefined) body.active = active;
      const v = validateBannerInput(body, base as BannerInput);
      if (!v.ok) throw new ToolError(v.error);
      const updated = await updateBanner(id, v.value);
      if (!updated) throw new ToolError("Baner zniknął w międzyczasie.");
      const b = view(updated);
      return { summary: `Zapisano baner (${b.status}).`, data: b };
    },
  }),
];
