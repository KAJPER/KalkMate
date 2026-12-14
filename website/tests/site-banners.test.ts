import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import {
  bannerStatus, createBanner, getLiveBanners, localizedBannerText, msToWarsawLocal, normalizeBannerLink,
  validateBannerInput, warsawLocalToMs, invalidateBannerCache, bannerColors, type BannerInput,
} from "@/lib/siteBanners";
import { GET as listRoute, POST as createRoute } from "@/app/api/admin/banners/route";
import { PATCH as patchRoute, DELETE as deleteRoute } from "@/app/api/admin/banners/[id]/route";
import { createAdminSession, COOKIE_NAME } from "@/lib/admin-auth";
import { createModerator } from "@/lib/admin-moderators";
import { uniq } from "./helpers/db";

function valid(body: Record<string, unknown>): BannerInput {
  const r = validateBannerInput(body);
  if (!r.ok) throw new Error(r.error);
  return r.value;
}

describe("banner validation", () => {
  it("links: https:// or /relative only", () => {
    expect(normalizeBannerLink("https://kalkmate.pl/x?y=1")).toEqual({ ok: true, url: "https://kalkmate.pl/x?y=1" });
    expect(normalizeBannerLink("/#kup-teraz")).toEqual({ ok: true, url: "/#kup-teraz" });
    expect(normalizeBannerLink("")).toEqual({ ok: true, url: "" });
    for (const bad of ["javascript:alert(1)", "http://kalkmate.pl", "//evil.com", "data:text/html,x", "/a b", "https://u:p@x.pl", "/\\evil", "JAVASCRIPT:x", "ftp://x"]) {
      expect(normalizeBannerLink(bad).ok, bad).toBe(false);
    }
  });

  it("pl text required, trimmed to one line, length capped; plain text kept as-is (escaped by React)", () => {
    expect(validateBannerInput({ text: { en: "x" } }).ok).toBe(false);
    expect(validateBannerInput({ text: { pl: "a".repeat(201) } }).ok).toBe(false);
    const v = valid({ text: { pl: "  Święta\n −10% <b>x</b> " } });
    expect(v.text.pl).toBe("Święta −10% <b>x</b>");
  });

  it("colors only from the palette, both or none; tones from the list", () => {
    expect(validateBannerInput({ text: { pl: "x" }, tone: "neon" }).ok).toBe(false);
    expect(validateBannerInput({ text: { pl: "x" }, bg: "#ff0000", fg: "ink" }).ok).toBe(false);
    expect(validateBannerInput({ text: { pl: "x" }, bg: "red; position:fixed", fg: "ink" }).ok).toBe(false);
    expect(validateBannerInput({ text: { pl: "x" }, bg: "red" }).ok).toBe(false);
    expect(validateBannerInput({ text: { pl: "x" }, bg: "red", fg: "red" }).ok).toBe(false);
    expect(bannerColors(valid({ text: { pl: "x" }, bg: "purple", fg: "white" }))).toEqual({ bg: "#7C3AED", fg: "#FFFFFF" });
    expect(bannerColors(valid({ text: { pl: "x" }, tone: "danger" }))).toEqual({ bg: "#DC2626", fg: "#FFFFFF" });
  });

  it("dates in Warsaw time (CET/CEST), end after start", () => {
    expect(warsawLocalToMs("2026-12-20 23:59")).toBe(Date.parse("2026-12-20T23:59:00+01:00"));
    expect(warsawLocalToMs("2026-07-01T10:00")).toBe(Date.parse("2026-07-01T10:00:00+02:00"));
    expect(warsawLocalToMs("2026-02-31 10:00")).toBeNull();
    expect(warsawLocalToMs("20.12.2026")).toBeNull();
    expect(msToWarsawLocal(Date.parse("2026-12-20T22:59:00Z"))).toBe("2026-12-20 23:59");
    expect(validateBannerInput({ text: { pl: "x" }, startsAtLocal: "2026-12-20 10:00", endsAtLocal: "2026-12-20 09:00" }).ok).toBe(false);
  });

  it("coupon code, priority, pages", () => {
    expect(valid({ text: { pl: "x" }, couponCode: "swieta10" }).couponCode).toBe("SWIETA10");
    expect(validateBannerInput({ text: { pl: "x" }, couponCode: "a b" }).ok).toBe(false);
    expect(validateBannerInput({ text: { pl: "x" }, priority: 5000 }).ok).toBe(false);
    expect(validateBannerInput({ text: { pl: "x" }, pages: "panel" }).ok).toBe(false);
  });

  it("status and locale fallback (other locales -> en -> pl)", () => {
    const now = Date.parse("2026-12-14T12:00:00Z");
    expect(bannerStatus({ active: false, startsAt: null, endsAt: null }, now)).toBe("disabled");
    expect(bannerStatus({ active: true, startsAt: now + 1, endsAt: null }, now)).toBe("scheduled");
    expect(bannerStatus({ active: true, startsAt: null, endsAt: now }, now)).toBe("expired");
    expect(bannerStatus({ active: true, startsAt: now - 1, endsAt: now + 1 }, now)).toBe("live");
    const t = { pl: "PL", en: "EN", de: "DE" };
    expect(localizedBannerText(t, "pl")).toBe("PL");
    expect(localizedBannerText(t, "de")).toBe("DE");
    expect(localizedBannerText(t, "fr")).toBe("EN");
    expect(localizedBannerText({ pl: "PL" }, "it")).toBe("PL");
    expect(localizedBannerText({ pl: "PL", en: "EN" }, "de")).toBe("EN");
  });
});

describe("live banners on the public site", () => {
  it("filters by time, active flag and pages; sorted by priority", async () => {
    const now = Date.now();
    await createBanner(valid({ text: { pl: "niski" }, priority: 1 }));
    await createBanner(valid({ text: { pl: "wysoki", en: "high" }, priority: 9 }));
    await createBanner(valid({ text: { pl: "tylko home" }, pages: "home", priority: 5 }));
    await createBanner(valid({ text: { pl: "wyłączony" }, active: false, priority: 100 }));
    await createBanner(valid({ text: { pl: "przyszły" }, startsAt: now + 3600_000, priority: 100 }));
    await createBanner(valid({ text: { pl: "wygasły" }, endsAt: now - 1000, priority: 100 }));
    invalidateBannerCache();
    const home = await getLiveBanners({ lang: "pl", isHome: true });
    expect(home.map((b) => b.text)).toEqual(["wysoki", "tylko home", "niski"]);
    const sub = await getLiveBanners({ lang: "en", isHome: false });
    expect(sub.map((b) => b.text)).toEqual(["high", "niski"]);
    expect(sub[0].key).toMatch(/^[0-9a-f-]{36}:1$/);
  });
});

describe("admin API /api/admin/banners", () => {
  function req(method: string, path: string, cookie: string | null, body?: unknown) {
    return new NextRequest(`http://localhost${path}`, {
      method,
      headers: { "content-type": "application/json", ...(cookie ? { cookie: `${COOKIE_NAME}=${cookie}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  it("CRUD as owner; version bumps on edit; moderators denied (no permission rule)", async () => {
    const { cookie } = await createAdminSession(null, null);
    const bad = await createRoute(req("POST", "/api/admin/banners", cookie, { text: { pl: "x" }, linkUrl: "javascript:alert(1)" }));
    expect(bad.status).toBe(400);
    const big = await createRoute(req("POST", "/api/admin/banners", cookie, { text: { pl: "x".repeat(9000) } }));
    expect(big.status).toBe(413);

    const res = await createRoute(req("POST", "/api/admin/banners", cookie, {
      text: { pl: "Wysyłka gratis do 20.12" }, linkUrl: "/#kup-teraz", tone: "success", endsAtLocal: "2099-12-20 23:59",
    }));
    expect(res.status).toBe(201);
    const { banner } = await res.json();
    expect(banner).toMatchObject({ status: "live", version: 1, endsAtLocal: "2099-12-20 23:59", linkUrl: "/#kup-teraz" });

    const ctx = { params: Promise.resolve({ id: banner.id }) };
    const p = await patchRoute(req("PATCH", `/api/admin/banners/${banner.id}`, cookie, { active: false }), ctx);
    expect((await p.json()).banner).toMatchObject({ active: false, status: "disabled", version: 2, text: { pl: "Wysyłka gratis do 20.12" } });

    const list = await (await listRoute(req("GET", "/api/admin/banners", cookie))).json();
    expect(list.banners.some((b: { id: string }) => b.id === banner.id)).toBe(true);
    expect(list.palette.lime).toBe("#D8FF3D");

    const { moderator } = await createModerator(uniq("mod"), ["orders", "coupons", "dashboard"]);
    const mod = await createAdminSession(null, null, moderator.id);
    expect((await listRoute(req("GET", "/api/admin/banners", mod.cookie))).status).toBe(403);

    expect((await deleteRoute(req("DELETE", `/api/admin/banners/${banner.id}`, cookie), ctx)).status).toBe(200);
    expect((await deleteRoute(req("DELETE", `/api/admin/banners/${banner.id}`, cookie), ctx)).status).toBe(404);
  });
});
