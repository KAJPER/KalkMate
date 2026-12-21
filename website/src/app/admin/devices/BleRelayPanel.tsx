"use client";

import { useEffect, useState } from "react";

// "Internet przez telefon" (BLE relay, docs/ble-protocol.md 17.1): udzial
// rozwiazan wyslanych przez aplikacje mobilna i urzadzenia z ostatnim relay.
// Dane: GET /api/admin/devices/ble-relay. Panel zwiniety, gdy nikt jeszcze
// nie korzystal z relay (fw < 3.0.0 = zawsze zero).

type Share = { total: number; ble: number };
type RelayDevice = {
  deviceId: string;
  userId: string | null;
  firmwareVersion: string | null;
  lastBleRelayAt: number;
  lastRelayApp: string | null;
  lastTransport: string | null;
};
type RelayStats = {
  day: Share;
  week: Share;
  apps: { relayApp: string; count: number }[];
  devices: RelayDevice[];
  relayDevicesWeek: number;
};

function pct(s: Share): string {
  return s.total ? `${Math.round((s.ble / s.total) * 1000) / 10}%` : "—";
}

function ago(ms: number, now: number): string {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return `${s} s temu`;
  if (s < 3600) return `${Math.round(s / 60)} min temu`;
  if (s < 86400) return `${Math.round(s / 3600)} h temu`;
  return `${Math.round(s / 86400)} d temu`;
}

export default function BleRelayPanel({ refreshKey }: { refreshKey?: number }) {
  const [stats, setStats] = useState<RelayStats | null>(null);
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(0);

  useEffect(() => {
    let alive = true;
    fetch("/api/admin/devices/ble-relay", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!alive || !j?.ok) return;
        setStats(j as RelayStats);
        setNow(Date.now());
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [refreshKey]);

  if (!stats) return null;
  const empty = stats.week.ble === 0 && stats.devices.length === 0;

  return (
    <div className="mb-5 bg-[#313338] rounded-lg border border-[#3F4147] p-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex flex-wrap items-center justify-between gap-2 text-left"
        aria-expanded={open}
      >
        <span className="text-sm font-semibold text-[#E0E0E0]">Internet przez telefon (BLE)</span>
        <span className="text-xs text-[#E0E0E0]/60">
          24 h: {stats.day.ble}/{stats.day.total} ({pct(stats.day)}) · 7 dni: {stats.week.ble}/{stats.week.total} ({pct(stats.week)}) ·
          urządzeń (7 dni): {stats.relayDevicesWeek} {open ? "▲" : "▼"}
        </span>
      </button>
      {open && (
        <div className="mt-3 space-y-3">
          {empty ? (
            <p className="text-xs text-[#E0E0E0]/50">Jeszcze nikt nie wysłał zadania przez telefon (firmware ≥ 3.0.0 + aplikacja KalkMate).</p>
          ) : (
            <>
              {stats.apps.length > 0 && (
                <div className="flex flex-wrap gap-2 text-xs">
                  {stats.apps.map((a) => (
                    <span key={a.relayApp} className="px-2 py-1 rounded bg-[#2B2D31] border border-[#3F4147] text-[#E0E0E0]/80 font-mono">
                      {a.relayApp}: {a.count}
                    </span>
                  ))}
                </div>
              )}
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-[#E0E0E0]/80">
                  <thead>
                    <tr className="text-left text-[#E0E0E0]/40">
                      <th className="py-1 pr-3 font-medium">Device ID</th>
                      <th className="py-1 pr-3 font-medium">Ostatnio przez telefon</th>
                      <th className="py-1 pr-3 font-medium">Aplikacja</th>
                      <th className="py-1 pr-3 font-medium">Firmware</th>
                      <th className="py-1 pr-3 font-medium">Ostatni transport</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.devices.map((d) => (
                      <tr key={d.deviceId} className="border-t border-[#3F4147]">
                        <td className="py-1 pr-3 font-mono">
                          <a className="hover:underline" href={`/admin/devices?q=${encodeURIComponent(d.deviceId)}`}>{d.deviceId}</a>
                        </td>
                        <td className="py-1 pr-3" title={new Date(d.lastBleRelayAt).toLocaleString("pl-PL")}>{ago(d.lastBleRelayAt, now)}</td>
                        <td className="py-1 pr-3 font-mono">{d.lastRelayApp ?? "—"}</td>
                        <td className="py-1 pr-3 font-mono">{d.firmwareVersion ?? "—"}</td>
                        <td className="py-1 pr-3">{d.lastTransport === "ble" ? "telefon" : d.lastTransport === "wifi" ? "Wi-Fi" : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
