// Kalendarz sezonowy (szkice do akceptacji, idempotencja) + formularz B2B.
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "./helpers/db";
import { sendMail } from "@/lib/mailer";
import {
  DEFAULT_SEASONAL_CONFIG, addDays, dueOccurrences, nextOccurrence, normalizeSeasonalConfig,
  occurrences, runSeasonalCalendar, SEASONAL_EVENTS,
} from "@/lib/mailing/seasonal";
import { getFlow, setFlowConfig } from "@/lib/mailing/core";
import { validNip } from "@/lib/b2bInquiry";
import { POST as b2bPOST } from "@/app/api/b2b-inquiry/route";
import "@/lib/mailing/flows/seasonal";

const cfg = DEFAULT_SEASONAL_CONFIG;
// Poludnie w Warszawie danego dnia.
const at = (d: string) => new Date(`${d}T11:00:00Z`);

async function draftsFor(eventKey: string) {
  return prisma.$queryRaw<{ refKey: string; draftId: string; status: string; subject: string; audience: string; clientId: string }[]>`
    SELECT s."refKey", s."draftId", d."status", d."subject", d."audience", d."clientId"
    FROM "SeasonalDraft" s JOIN "McpNewsletterDraft" d ON d."id" = s."draftId" WHERE s."refKey" = ${eventKey}`;
}

describe("kalendarz sezonowy — daty", () => {
  it("matura 2027-05-04: −100/−30/−7 dni, bez Black Friday", () => {
    const occ = occurrences("2027-01-01", cfg);
    const send = (id: string) => occ.find((o) => o.refKey === `${id}:2027`)?.ctx.sendDate;
    expect(send("matura-100")).toBe("2027-01-24");
    expect(send("matura-30")).toBe("2027-04-04");
    expect(send("matura-7")).toBe("2027-04-27");
    expect(SEASONAL_EVENTS.some((e) => /black|friday/i.test(e.id + e.name))).toBe(false);
  });

  it("brak daty matury w configu = brak wydarzen maturalnych w tym roku (nie zgadujemy)", () => {
    const occ = occurrences("2028-01-01", cfg);
    expect(occ.some((o) => o.refKey === "matura-100:2028")).toBe(false);
    const own = normalizeSeasonalConfig({ maturaStart: { "2028": "2028-05-05" } });
    expect(occurrences("2028-01-01", own).find((o) => o.refKey === "matura-7:2028")?.ctx.sendDate).toBe("2028-04-28");
  });

  it("okno szkicu: 7 dni przed wysylka do dnia wysylki", () => {
    const send = "2027-01-24";
    expect(dueOccurrences(addDays(send, -8), cfg).some((o) => o.refKey === "matura-100:2027")).toBe(false);
    expect(dueOccurrences(addDays(send, -7), cfg).some((o) => o.refKey === "matura-100:2027")).toBe(true);
    expect(dueOccurrences(send, cfg).some((o) => o.refKey === "matura-100:2027")).toBe(true);
    expect(dueOccurrences(addDays(send, 1), cfg).some((o) => o.refKey === "matura-100:2027")).toBe(false);
  });

  it("najblizsze wydarzenie po 19.12.2026 to matura −100", () => {
    expect(nextOccurrence("2026-12-19", cfg)?.refKey).toBe("matura-100:2027");
  });

  it("tresci: uczciwie o zakazie na maturze, bez falszywej presji", () => {
    for (const o of occurrences("2027-01-01", cfg)) {
      const c = o.event.content(o.ctx);
      expect(c.subject.length).toBeGreaterThan(10);
      expect(c.ctaUrl).toMatch(/^https:\/\/kalkmate\.pl\//);
      const all = `${c.subject} ${c.preheader} ${c.body}`;
      expect(all).not.toMatch(/ostatnie sztuki|zostało tylko|tylko dziś|black friday/i);
      if (o.event.id !== "matura-7") expect(c.body).toMatch(/nie jest dozwolony/);
    }
  });
});

describe("kalendarz sezonowy — szkice", () => {
  it("tworzy szkic awaiting_approval raz we wlasciwym oknie (idempotentnie)", async () => {
    expect(await runSeasonalCalendar(cfg, at("2027-01-10"))).toHaveLength(0); // przed oknem
    const first = await runSeasonalCalendar(cfg, at("2027-01-18"));
    expect(first.map((d) => d.subject)).toEqual(["100 dni do matury — plan, który da się zrealizować"]);
    expect(first[0].status).toBe("awaiting_approval");
    // kolejne przebiegi (ta sama godzina, nastepne dni okna) nic nie dublują
    expect(await runSeasonalCalendar(cfg, at("2027-01-18"))).toHaveLength(0);
    expect(await runSeasonalCalendar(cfg, at("2027-01-24"))).toHaveLength(0);
    const rows = await draftsFor("matura-100:2027");
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("awaiting_approval");
    expect(rows[0].clientId).toBe("seasonal-calendar");
    expect(JSON.parse(rows[0].audience).consentOnly).toBe(true);
    expect(vi.mocked(sendMail)).not.toHaveBeenCalled(); // nic nie wyslane
  });

  it("flow run czyta config (wlasna data matury) i zwraca 0 wyslanych", async () => {
    const flow = getFlow("seasonal-calendar")!;
    expect(flow.category).toBe("marketing");
    expect(flow.defaultEnabled).toBe(true);
    await setFlowConfig("seasonal-calendar", { maturaStart: { "2027": "2027-05-04" }, disabledEvents: ["mikolajki"] });
    const p = await flow.preview("pl");
    expect(p.subject).toContain("100 dni do matury");
    expect(p.html).toContain("kalkmate.pl/materialy");
    expect(await flow.run!()).toBe(0);
  });
});

describe("B2B /api/b2b-inquiry", () => {
  const ok = {
    institution: "XIV LO w Testowie", kind: "szkoła", nip: "", name: "Anna Nowak",
    email: "anna@szkola.example", phone: "+48 600 100 200", quantity: 25, mode: "rental",
    message: "Na kurs maturalny <b>od lutego</b>", website: "",
  };
  let ipSeq = 0;
  const req = (body: unknown) =>
    new NextRequest("http://localhost/api/b2b-inquiry", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": `10.0.0.${++ipSeq}` },
      body: JSON.stringify(body),
    });

  beforeEach(() => vi.mocked(sendMail).mockClear());

  it("NIP: suma kontrolna", () => {
    expect(validNip("966-222-29-51")).toBe("9662222951");
    expect(validNip("9662222950")).toBeNull();
    expect(validNip("123")).toBeNull();
  });

  it("waliduje pola", async () => {
    for (const patch of [
      { institution: "" }, { email: "zly" }, { phone: "abc" }, { quantity: 0 }, { quantity: 1.5 },
      { mode: "leasing" }, { nip: "1234567890" }, { name: "" },
    ]) {
      const r = await b2bPOST(req({ ...ok, ...patch }));
      expect(r.status, JSON.stringify(patch)).toBe(400);
    }
    expect(vi.mocked(sendMail)).not.toHaveBeenCalled();
  });

  it("honeypot: udaje sukces, nic nie zapisuje ani nie wysyla", async () => {
    const r = await b2bPOST(req({ ...ok, website: "http://spam.example" }));
    expect(r.status).toBe(200);
    expect(vi.mocked(sendMail)).not.toHaveBeenCalled();
  });

  it("zapisuje, wysyla do kontakt@ z replyTo klienta i potwierdzenie", async () => {
    const r = await b2bPOST(req({ ...ok, nip: "9662222951" }));
    expect(r.status).toBe(200);
    const j = await r.json();
    expect(j.ok).toBe(true);
    const calls = vi.mocked(sendMail).mock.calls.map((c) => c[0]);
    expect(calls).toHaveLength(2);
    expect(calls[0].to).toBe("kontakt@example.test");
    expect(calls[0].replyTo).toBe("anna@szkola.example");
    expect(calls[0].subject).toContain("25 szt.");
    expect(calls[0].html).toContain("&lt;b&gt;od lutego&lt;/b&gt;"); // escapowane
    expect(calls[1].to).toBe("anna@szkola.example");
    const rows = await prisma.$queryRaw<{ nip: string; quantity: number | bigint; mode: string; mailOk: number | bigint }[]>`
      SELECT "nip", "quantity", "mode", "mailOk" FROM "B2bInquiry" WHERE "id" = ${j.id}`;
    expect(rows[0].nip).toBe("9662222951");
    expect(Number(rows[0].quantity)).toBe(25);
    expect(rows[0].mode).toBe("rental");
    expect(Number(rows[0].mailOk)).toBe(1);
  });

  it("rate limit z jednego IP", async () => {
    const mk = () => new NextRequest("http://localhost/api/b2b-inquiry", {
      method: "POST", headers: { "content-type": "application/json", "x-real-ip": "10.9.9.9" }, body: JSON.stringify(ok),
    });
    expect((await b2bPOST(mk())).status).toBe(200);
    expect((await b2bPOST(mk())).status).toBe(200);
    expect((await b2bPOST(mk())).status).toBe(429);
  });
});
