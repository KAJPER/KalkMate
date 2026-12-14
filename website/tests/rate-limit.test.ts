import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clientIp, rateLimit } from "@/lib/rate-limit";

let n = 0;
const key = () => `k-${++n}`;

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-03-01T12:00:00Z")); });
afterEach(() => { vi.useRealTimers(); });

describe("rateLimit", () => {
  it("allows maxHits then blocks; remaining counts down", () => {
    const k = key();
    expect(rateLimit(k, 3, 60_000)).toMatchObject({ ok: true, remaining: 2 });
    expect(rateLimit(k, 3, 60_000)).toMatchObject({ ok: true, remaining: 1 });
    expect(rateLimit(k, 3, 60_000)).toMatchObject({ ok: true, remaining: 0 });
    const blocked = rateLimit(k, 3, 60_000);
    expect(blocked).toMatchObject({ ok: false, remaining: 0 });
    expect(blocked.resetMs).toBe(60_000);
  });

  it("blocked attempts are not counted (the window does not keep extending)", () => {
    const k = key();
    rateLimit(k, 1, 10_000);
    vi.advanceTimersByTime(4_000);
    expect(rateLimit(k, 1, 10_000).ok).toBe(false);
    vi.advanceTimersByTime(4_000);
    expect(rateLimit(k, 1, 10_000).ok).toBe(false);
    vi.advanceTimersByTime(2_001); // 10.001 s after the single counted hit
    expect(rateLimit(k, 1, 10_000).ok).toBe(true);
  });

  it("resetMs shrinks as time passes and the window resets when it elapses", () => {
    const k = key();
    for (let i = 0; i < 2; i++) rateLimit(k, 2, 60_000);
    vi.advanceTimersByTime(25_000);
    const r = rateLimit(k, 2, 60_000);
    expect(r.ok).toBe(false);
    expect(r.resetMs).toBe(35_000);
    vi.advanceTimersByTime(35_001);
    expect(rateLimit(k, 2, 60_000)).toMatchObject({ ok: true, remaining: 1 });
  });

  it("is a sliding window: old hits expire individually", () => {
    const k = key();
    rateLimit(k, 2, 10_000);           // t=0
    vi.advanceTimersByTime(6_000);
    rateLimit(k, 2, 10_000);           // t=6s
    expect(rateLimit(k, 2, 10_000).ok).toBe(false);
    vi.advanceTimersByTime(4_500);     // t=10.5s: first hit expired, second still counts
    expect(rateLimit(k, 2, 10_000)).toMatchObject({ ok: true, remaining: 0 });
    expect(rateLimit(k, 2, 10_000).ok).toBe(false);
  });

  it("keys are independent", () => {
    const a = key(), b = key();
    rateLimit(a, 1, 60_000);
    expect(rateLimit(a, 1, 60_000).ok).toBe(false);
    expect(rateLimit(b, 1, 60_000).ok).toBe(true);
  });

  it("maxHits 0 always blocks", () => {
    expect(rateLimit(key(), 0, 60_000).ok).toBe(false);
  });

  it("5-minute sweep timer does not drop live buckets", () => {
    const k = key();
    rateLimit(k, 1, 60 * 60_000);
    vi.advanceTimersByTime(10 * 60_000);
    expect(rateLimit(k, 1, 60 * 60_000).ok).toBe(false); // 1h window still active after sweeps
  });
});

function reqWith(headers: Record<string, string>) {
  return new NextRequest("http://localhost/x", { headers });
}

describe("clientIp", () => {
  it("takes the LAST X-Forwarded-For entry (the one nginx appended), never the client-controlled first", () => {
    expect(clientIp(reqWith({ "x-forwarded-for": "6.6.6.6, 1.2.3.4" }))).toBe("1.2.3.4");
    expect(clientIp(reqWith({ "x-forwarded-for": "6.6.6.6, 7.7.7.7, 8.8.8.8, 203.0.113.9" }))).toBe("203.0.113.9");
    expect(clientIp(reqWith({ "x-forwarded-for": "203.0.113.9" }))).toBe("203.0.113.9");
  });

  it("a spoofed rotating first entry cannot dodge a per-IP limit", () => {
    const k = (spoof: string) => `login:${clientIp(reqWith({ "x-forwarded-for": `${spoof}, 203.0.113.9` }))}`;
    const results = ["1.1.1.1", "2.2.2.2", "3.3.3.3", "4.4.4.4"].map((s) => rateLimit(k(s), 2, 60_000).ok);
    expect(results).toEqual([true, true, false, false]);
  });

  it("trims whitespace and ignores empty entries", () => {
    expect(clientIp(reqWith({ "x-forwarded-for": " 6.6.6.6 ,  1.2.3.4  , " }))).toBe("1.2.3.4");
  });

  it("X-Real-IP wins over X-Forwarded-For", () => {
    expect(clientIp(reqWith({ "x-real-ip": " 9.9.9.9 ", "x-forwarded-for": "6.6.6.6, 1.2.3.4" }))).toBe("9.9.9.9");
  });

  it("falls back to 'unknown' with no proxy headers", () => {
    expect(clientIp(reqWith({}))).toBe("unknown");
    expect(clientIp(reqWith({ "x-forwarded-for": " , " }))).toBe("unknown");
  });
});
