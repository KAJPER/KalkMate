import { describe, expect, it } from "vitest";
import {
  PANEL_SLUGS,
  TAB_IDS,
  canonicalPanelUrl,
  readLegacyParams,
  tabFromPath,
  tabFromSlug,
  tabPath,
} from "@/app/panel/_lib/constants";

describe("panel: adresy zakładek", () => {
  it("każda zakładka ma unikalny adres i mapowanie działa w obie strony", () => {
    const paths = TAB_IDS.map(tabPath);
    expect(new Set(paths).size).toBe(TAB_IDS.length);
    for (const id of TAB_IDS) expect(tabFromPath(tabPath(id))).toBe(id);
    expect(tabPath("orders")).toBe("/panel");
    expect(tabPath("chat")).toBe("/panel/czat");
    expect(tabPath("calculator")).toBe("/panel/kalkulator");
    expect(tabPath("affiliate")).toBe("/panel/partner");
    expect(tabPath("referral")).toBe("/panel/polec");
    expect(tabPath("settings")).toBe("/panel/ustawienia");
  });

  it("slugi /panel/[tab] — bez zamówień, nieznane → null", () => {
    expect(PANEL_SLUGS).toHaveLength(TAB_IDS.length - 1);
    expect(PANEL_SLUGS).not.toContain("orders");
    expect(tabFromSlug("notatki")).toBe("notes");
    expect(tabFromSlug("sprawdziany")).toBe("tests");
    expect(tabFromSlug("nieznany")).toBeNull();
    expect(tabFromSlug("orders")).toBeNull();
    expect(tabFromSlug("")).toBeNull();
  });

  it("tabFromPath: końcowy ukośnik, zagnieżdżenie, inne ścieżki", () => {
    expect(tabFromPath("/panel/")).toBe("orders");
    expect(tabFromPath("/panel/ai/")).toBe("ai");
    expect(tabFromPath("/panel/ai/x")).toBeNull();
    expect(tabFromPath("/panelx")).toBeNull();
    expect(tabFromPath("/")).toBeNull();
  });
});

describe("panel: stare adresy ?tab= i powrót z płatności", () => {
  it("?tab=<id> i ?tab=<slug>", () => {
    expect(readLegacyParams("?tab=affiliate")).toEqual({ tab: "affiliate", notice: null, hasParams: true });
    expect(readLegacyParams("?tab=referral").tab).toBe("referral");
    expect(readLegacyParams("?tab=czat").tab).toBe("chat");
    expect(readLegacyParams("?tab=bzdura")).toEqual({ tab: null, notice: null, hasParams: true });
  });

  it("tokens / subscription → AI", () => {
    expect(readLegacyParams("?tokens=success")).toEqual({ tab: "ai", notice: "tokens_success", hasParams: true });
    expect(readLegacyParams("?tokens=cancelled")).toEqual({ tab: "ai", notice: "tokens_cancelled", hasParams: true });
    expect(readLegacyParams("?subscription=ok").tab).toBe("ai");
    expect(readLegacyParams("?tab=subscription").tab).toBe("ai");
  });

  it("brak parametrów", () => {
    expect(readLegacyParams("")).toEqual({ tab: null, notice: null, hasParams: false });
    expect(readLegacyParams("?utm_source=email").hasParams).toBe(false);
  });

  it("canonicalPanelUrl usuwa obsłużone parametry, zostawia resztę i hash", () => {
    expect(canonicalPanelUrl("affiliate", "?tab=affiliate")).toBe("/panel/partner");
    expect(canonicalPanelUrl("ai", "?tokens=success&utm_source=email", "#x")).toBe("/panel/ai?utm_source=email#x");
    expect(canonicalPanelUrl("orders", "?tab=orders")).toBe("/panel");
  });
});
