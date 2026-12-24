"use client";

import { DEVICE_SWITCH_LOCKED, deviceSwitchLockedText } from "@/lib/deviceSwitchText";
import { useState } from "react";
import { fetchJson, sendJson } from "../_lib/fetchJson";
import { usePanel, usePanelState } from "../_lib/panelStore";
import { CALC, calcDevices, calcName, loadCalcData, loadMoreCaptures, selectCalcDevice } from "../_lib/calcData";
import { CAPTURES_PAGE, DATE_LOCALE } from "../_lib/constants";
import { errText } from "../_lib/errors";
import type { CalcDevice, CalcInfo, Capture, DeviceSolveItem } from "../_lib/types";
import { CalcStatus } from "./CalcSection";

// Zakładka "Kalkulator": parowanie, lista kalkulatorów konta (może być kilka),
// galeria zdjęć z kamery i historia rozwiązanych zadań — razem albo z jednego.

const NO_CAPTURES: Capture[] = [];
const NO_SOLVES: DeviceSolveItem[] = [];
const SHORT_DATE: Intl.DateTimeFormatOptions = { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" };

// Narożniki w stylu "celownika" (karta parowania i modal rozwiązania).
function CornerMarks() {
  return (
    <>
      <div className="absolute -top-1.5 -left-1.5 w-3 h-3 border-l border-t border-[#D8FF3D]" />
      <div className="absolute -top-1.5 -right-1.5 w-3 h-3 border-r border-t border-[#D8FF3D]" />
      <div className="absolute -bottom-1.5 -left-1.5 w-3 h-3 border-l border-b border-[#D8FF3D]" />
      <div className="absolute -bottom-1.5 -right-1.5 w-3 h-3 border-r border-b border-[#D8FF3D]" />
    </>
  );
}

export default function CalculatorTab() {
  const [calcInfo] = usePanelState<CalcInfo | null>(CALC.info, null);
  // Modal rozwiązania — tylko lokalnie (zasłania panel, więc nie przeżywa zmiany zakładki).
  const [openedSolve, setOpenedSolve] = useState<DeviceSolveItem | null>(null);
  const devices = calcDevices(calcInfo);

  return (
    <div className="km-panel-fade space-y-6">
      <CalcStatus />

      {calcInfo && devices.length === 0 && <PairDeviceCard />}

      {calcInfo && devices.length > 0 && (
        <>
          <DevicesCard devices={devices} />
          <SharedCard info={calcInfo} />
          {devices.length > 1 && <DeviceFilter devices={devices} />}
          <CaptureGallery />
          <SolutionHistory onOpen={setOpenedSolve} />
        </>
      )}

      {/* Modal pelnego widoku konwersacji */}
      {openedSolve && <SolutionModal item={openedSolve} onClose={() => setOpenedSolve(null)} />}
    </div>
  );
}

// === Parowanie (deviceId + unlockCode) ===
function PairDeviceCard() {
  const { store, t, lang } = usePanel();
  const [pairDeviceId, setPairDeviceId] = usePanelState("pair.deviceId", "");
  const [pairUnlockCode, setPairUnlockCode] = usePanelState("pair.unlockCode", "");
  const [pairing, setPairing] = usePanelState("pair.pairing", false);
  const [pairError, setPairError] = usePanelState<string | null>("pair.error", null);
  const [pairOk, setPairOk] = usePanelState("pair.ok", false);

  const pairDevice = async () => {
    if (store.get<boolean>("pair.pairing")) return;
    setPairError(null);
    setPairOk(false);
    setPairing(true);
    try {
      const r = await sendJson("/api/user/devices", "POST", {
        deviceId: pairDeviceId.trim(),
        unlockCode: pairUnlockCode.trim(),
      });
      if (!r.ok) {
        setPairError(
          r.data?.code === DEVICE_SWITCH_LOCKED && r.data.availableAt
            ? deviceSwitchLockedText(lang, r.data.availableAt)
            : errText(t, r, t.errPairFailed)
        );
        return;
      }
      setPairOk(true);
      store.set("pair.open", false);
      setPairDeviceId("");
      setPairUnlockCode("");
      // Od razu pełne dane: urządzenie, galeria, historia, notatki, sprawdziany.
      await loadCalcData(store, t, { force: true });
    } finally {
      setPairing(false);
    }
  };

  return (
    <div className="relative bg-[#0E0E0E] border border-[rgba(242,237,227,0.18)]">
      <CornerMarks />

      <div className="flex items-center justify-between px-6 py-4 border-b border-[rgba(242,237,227,0.10)]">
        <span className="km-mono-eyebrow text-[#D8FF3D] flex items-center gap-2">
          <span className="w-1.5 h-1.5 bg-[#D8FF3D] rounded-full km-blink" />
          {t.pairCalculator}
        </span>
        <span className="km-mono-eyebrow text-[#F2EDE3]/40">/PAIR</span>
      </div>

      <div className="p-6 lg:p-8">
        <h2 className="km-display text-3xl text-[#F2EDE3]">
          {t.addYourDevice} <span className="italic text-[#D8FF3D]">{t.deviceWord}</span>.
        </h2>
        <p className="mt-3 text-[14px] text-[#F2EDE3]/65 leading-[1.6]">
          {t.pairIntro1}<strong className="text-[#F2EDE3]">Device ID</strong>{t.pairIntro2}<strong className="text-[#F2EDE3]">{t.unlockCodeLabel}</strong>{t.pairIntro3}
        </p>
        <p className="mt-2 km-mono-eyebrow text-[#F2EDE3]/40">
          {t.pairWarning}
        </p>

        <div className="mt-6 space-y-4">
          <div>
            <label className="km-mono-eyebrow text-[#F2EDE3]/55 block mb-2">
              {t.deviceIdLabel}
            </label>
            <input
              type="text"
              value={pairDeviceId}
              onChange={(e) => setPairDeviceId(e.target.value.toUpperCase())}
              placeholder="68FE71E43B94"
              className="w-full px-4 py-3 bg-[#0B0B0B] border border-[rgba(242,237,227,0.18)] focus:outline-none focus:border-[#D8FF3D] text-[15px] font-mono text-[#F2EDE3] placeholder:text-[#F2EDE3]/25 transition-colors"
            />
          </div>
          <div>
            <label className="km-mono-eyebrow text-[#F2EDE3]/55 block mb-2">
              {t.unlockCodeLabel}
            </label>
            <input
              type="text"
              value={pairUnlockCode}
              onChange={(e) => setPairUnlockCode(e.target.value)}
              placeholder="1111"
              className="w-full px-4 py-3 bg-[#0B0B0B] border border-[rgba(242,237,227,0.18)] focus:outline-none focus:border-[#D8FF3D] text-[15px] font-mono text-[#F2EDE3] placeholder:text-[#F2EDE3]/25 transition-colors"
            />
          </div>
          <button
            onClick={() => void pairDevice()}
            disabled={pairing || !pairDeviceId.trim() || !pairUnlockCode.trim()}
            className="w-full inline-flex items-center justify-between px-5 py-3.5 bg-[#D8FF3D] text-[#0B0B0B] km-mono-eyebrow hover:bg-[#F2EDE3] transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <span className="flex items-center gap-2">
              {!pairing && <span className="w-1.5 h-1.5 bg-[#0B0B0B] rounded-full km-blink" />}
              {pairing ? t.pairing : t.pairButton}
            </span>
            {!pairing && <span>→</span>}
          </button>
        </div>

        {pairError && (
          <div className="mt-4 border border-[#FF4D2E]/40 bg-[#FF4D2E]/[0.06] p-3">
            <p className="km-mono-eyebrow text-[#FF4D2E]">{t.errorLabel}</p>
            <p className="text-sm text-[#FF4D2E] mt-1">{pairError}</p>
          </div>
        )}
        {pairOk && (
          <div className="mt-4 border border-[#D8FF3D]/40 bg-[#D8FF3D]/[0.06] p-3">
            <p className="km-mono-eyebrow text-[#D8FF3D]">{t.paired}</p>
            <p className="text-sm text-[#F2EDE3]/80 mt-1">{t.deviceAdded}</p>
          </div>
        )}
      </div>
    </div>
  );
}

// === Lista kalkulatorów: nazwa, stan, odpięcie, dodanie kolejnego ===
function DevicesCard({ devices }: { devices: CalcDevice[] }) {
  const { store, t } = usePanel();
  const [adding, setAdding] = usePanelState("pair.open", false);
  const [pairOk, setPairOk] = usePanelState("pair.ok", false);

  return (
    <>
      <div className="bg-[#0E0E0E] border border-[rgba(242,237,227,0.10)]">
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-[rgba(242,237,227,0.10)]">
          <h2 className="km-display text-2xl text-[#F2EDE3]">{t.calcsHeading}</h2>
          <button
            onClick={() => {
              setPairOk(false);
              store.set("pair.error", null);
              setAdding((v) => !v);
            }}
            aria-expanded={adding}
            className="km-mono-eyebrow px-3 py-1.5 border border-[rgba(242,237,227,0.20)] text-[#F2EDE3]/80 hover:border-[#D8FF3D] hover:text-[#D8FF3D] transition-colors"
          >
            {adding ? t.cancel : `+ ${t.calcAddAnother}`}
          </button>
        </div>
        {pairOk && (
          <p role="status" className="px-6 pt-4 text-sm text-[#D8FF3D]">
            {t.paired} · {t.deviceAdded}
          </p>
        )}
        <div className="divide-y divide-[rgba(242,237,227,0.10)]">
          {devices.map((d) => (
            <DeviceRow key={d.deviceId} device={d} />
          ))}
        </div>
      </div>
      {adding && <PairDeviceCard />}
    </>
  );
}

function DeviceRow({ device }: { device: CalcDevice }) {
  const { store, t, lang } = usePanel();
  const [busy, setBusy] = useState(false);
  // null = nazwa nie jest edytowana
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const url = `/api/user/devices?deviceId=${encodeURIComponent(device.deviceId)}`;

  const rename = async () => {
    if (busy || draft === null) return;
    setBusy(true);
    setError(null);
    try {
      const r = await sendJson<{ name?: string | null }>(url, "PATCH", { name: draft });
      if (!r.ok) {
        setError(errText(t, r, t.alertSaveFailed));
        return;
      }
      const name = r.data?.name ?? null;
      store.set<CalcInfo | null>(CALC.info, (info) =>
        info && { ...info, devices: calcDevices(info).map((d) => (d.deviceId === device.deviceId ? { ...d, name } : d)) }
      );
      setDraft(null);
    } finally {
      setBusy(false);
    }
  };

  const unpair = async () => {
    if (busy || !confirm(t.confirmUnpair(`${calcName(device)} (${device.deviceId})`))) return;
    setBusy(true);
    setError(null);
    try {
      const r = await fetchJson(url, { method: "DELETE" });
      if (!r.ok) {
        setError(errText(t, r, t.alertError));
        return;
      }
      store.set("pair.ok", false);
      await loadCalcData(store, t, { force: true });
    } finally {
      setBusy(false);
    }
  };

  const facts: [string, string][] = [
    [t.deviceIdLabel, device.deviceId],
    [t.firmware, `${device.firmwareVersion || "—"}${device.beta ? " · Beta" : ""}`],
    [t.calcLastSeen, device.lastSeen ? new Date(device.lastSeen).toLocaleString(DATE_LOCALE[lang], SHORT_DATE) : "—"],
    [t.requests, String(device.requestCount ?? 0)],
  ];

  return (
    <div className="px-6 py-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {draft === null ? (
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-3">
            <span className="text-lg font-bold text-[#F2EDE3] break-words">{calcName(device)}</span>
            {device.paired !== false && (
              <button
                onClick={() => setDraft(device.name || "")}
                className="text-xs text-[#F2EDE3]/55 underline hover:text-[#D8FF3D] transition-colors"
              >
                {t.calcRename}
              </button>
            )}
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void rename();
            }}
            className="flex min-w-0 flex-1 flex-wrap items-center gap-2"
          >
            <input
              autoFocus
              type="text"
              value={draft}
              maxLength={24}
              aria-label={t.calcRename}
              placeholder={t.calcNamePlaceholder}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setDraft(null)}
              className="min-w-0 w-56 px-3 py-1.5 bg-[#0B0B0B] border border-[rgba(242,237,227,0.18)] focus:outline-none focus:border-[#D8FF3D] text-base sm:text-sm text-[#F2EDE3] placeholder:text-[#F2EDE3]/30"
            />
            <button type="submit" disabled={busy} className="km-mono-eyebrow px-3 py-1.5 bg-[#D8FF3D] text-[#0B0B0B] disabled:opacity-50">
              {t.save}
            </button>
            <button type="button" onClick={() => setDraft(null)} className="km-mono-eyebrow px-3 py-1.5 border border-[rgba(242,237,227,0.20)] text-[#F2EDE3]/80">
              {t.cancel}
            </button>
          </form>
        )}
        {draft === null && (
          <button
            onClick={() => void unpair()}
            disabled={busy}
            className="km-mono-eyebrow px-3 py-1.5 border border-[#FF4D2E]/40 text-[#FF4D2E] hover:bg-[#FF4D2E]/10 disabled:opacity-50 transition-colors"
          >
            {busy ? t.unpinning : t.unpin}
          </button>
        )}
      </div>
      <dl className="mt-3 grid grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-[#F2EDE3]/60">{label}</dt>
            <dd className="font-mono text-[#F2EDE3] break-words">{value}</dd>
          </div>
        ))}
      </dl>
      {error && <p role="alert" className="mt-3 text-sm text-[#FF4D2E]">{error}</p>}
    </div>
  );
}

// === To, co należy do konta, a nie do pojedynczego kalkulatora ===
function SharedCard({ info }: { info: CalcInfo }) {
  const { t, navigate } = usePanel();
  return (
    <div className="bg-[#0E0E0E] p-6 border border-[rgba(242,237,227,0.10)] text-sm">
      <div className="km-mono-eyebrow text-[#D8FF3D] mb-2">/ {t.calcShared}</div>
      <p className="text-[#F2EDE3]/70">{t.calcSharedNote}</p>
      <p className="mt-1 text-[#F2EDE3]/70">
        {t.aiModeSetInTab(
          <button onClick={() => navigate("ai")} className="text-[#D8FF3D] underline hover:no-underline">AI</button>
        )}
      </p>
      {info.license?.code && (
        <p className="mt-3 text-[#F2EDE3]/60">
          {t.license}: <span className="font-mono text-[#F2EDE3]">{info.license.code}</span>
        </p>
      )}
    </div>
  );
}

// === Wybór kalkulatora dla galerii i historii (od dwóch urządzeń) ===
function DeviceFilter({ devices }: { devices: CalcDevice[] }) {
  const { store, t } = usePanel();
  const [filter] = usePanelState(CALC.filter, "");
  const options = [{ id: "", label: t.calcAll }, ...devices.map((d) => ({ id: d.deviceId, label: calcName(d) }))];
  return (
    <div role="group" aria-label={t.calcShow} className="flex flex-wrap items-center gap-2">
      <span className="km-mono-eyebrow text-[#F2EDE3]/55 mr-1">{t.calcShow}:</span>
      {options.map((o) => (
        <button
          key={o.id}
          aria-pressed={filter === o.id}
          onClick={() => selectCalcDevice(store, t, o.id)}
          className={`px-3 py-1.5 text-sm border transition-colors ${
            filter === o.id
              ? "bg-[#D8FF3D] border-[#D8FF3D] text-[#0B0B0B] font-bold"
              : "border-[rgba(242,237,227,0.20)] text-[#F2EDE3]/80 hover:border-[#D8FF3D] hover:text-[#D8FF3D]"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Podpis "z którego kalkulatora" — tylko przy kilku i widoku wszystkich. */
function useDeviceTag(): (deviceId?: string) => string | null {
  const [info] = usePanelState<CalcInfo | null>(CALC.info, null);
  const [filter] = usePanelState(CALC.filter, "");
  const devices = calcDevices(info);
  if (filter || devices.length < 2) return () => null;
  return (id) => {
    if (!id) return null;
    return calcName(devices.find((d) => d.deviceId === id) ?? { deviceId: id });
  };
}

// === Galeria zdjęć z kamery ===
function CaptureGallery() {
  const { store, t, lang } = usePanel();
  const [captures] = usePanelState<Capture[]>(CALC.captures, NO_CAPTURES);
  const [capturesTotal] = usePanelState(CALC.capturesTotal, 0);
  const [capturesLoading] = usePanelState(CALC.capturesLoading, false);
  const [capturesVisible] = usePanelState(CALC.capturesVisible, CAPTURES_PAGE);
  const [capturesCursor] = usePanelState<string | null>(CALC.capturesCursor, null);
  const [capturesMoreLoading] = usePanelState(CALC.capturesMoreLoading, false);
  const [openedCapture, setOpenedCapture] = useState<string | null>(null);
  const tag = useDeviceTag();

  return (
    <>
      <div className="bg-[#0E0E0E] border border-[rgba(242,237,227,0.10)]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[rgba(242,237,227,0.10)]">
          <span className="km-mono-eyebrow text-[#D8FF3D]">{t.photoGallery}</span>
          <span className="km-mono-eyebrow text-[#F2EDE3]/45">
            {t.photosCount(String(Math.max(capturesTotal, captures.length)).padStart(2, "0"))}
          </span>
        </div>
        {capturesLoading && captures.length === 0 ? (
          <div className="px-6 py-10 text-center km-mono-eyebrow text-[#F2EDE3]/45">
            {t.loading}
          </div>
        ) : captures.length === 0 ? (
          <div className="px-6 py-10 text-center km-mono-eyebrow text-[#F2EDE3]/45">
            {t.noPhotos}
          </div>
        ) : (
          <>
          <div className="p-4 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {captures.slice(0, capturesVisible).map((c) => (
              <button
                key={c.filename}
                onClick={() => setOpenedCapture(c.filename)}
                className="group relative aspect-[4/3] bg-[#1A1A1A] overflow-hidden border border-[rgba(242,237,227,0.10)] hover:border-[#D8FF3D] transition-colors"
                title={`${new Date(c.timestamp).toLocaleString(DATE_LOCALE[lang])} · ${c.sizeKB} kB`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/api/user/captures/${encodeURIComponent(c.filename)}`}
                  alt={c.filename}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover"
                />
                <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent px-2 py-1.5">
                  <div className="km-mono-eyebrow text-[10px] text-[#F2EDE3]/80 truncate">
                    {new Date(c.timestamp).toLocaleString(DATE_LOCALE[lang], {
                      day: "2-digit",
                      month: "2-digit",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </div>
                  {tag(c.deviceId) && <div className="text-[11px] text-[#D8FF3D] truncate">{tag(c.deviceId)}</div>}
                </div>
              </button>
            ))}
          </div>
          {(capturesVisible < captures.length || capturesCursor) && (
            <div className="px-4 pb-4">
              <button
                onClick={() => void loadMoreCaptures(store, t)}
                disabled={capturesMoreLoading}
                className="w-full km-mono-eyebrow px-4 py-2.5 border border-[rgba(242,237,227,0.18)] text-[#F2EDE3]/80 hover:border-[#D8FF3D] hover:text-[#D8FF3D] disabled:opacity-50 transition-colors"
              >
                {capturesMoreLoading ? t.loading : t.loadMore}
              </button>
            </div>
          )}
          </>
        )}
      </div>

      {/* Modal — pelnoekranowy podglad zdjecia */}
      {openedCapture && (
        <div
          onClick={() => setOpenedCapture(null)}
          className="fixed inset-0 z-[200] bg-black/90 backdrop-blur-sm flex items-center justify-center p-6 cursor-zoom-out"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`/api/user/captures/${encodeURIComponent(openedCapture)}`}
            alt={openedCapture}
            decoding="async"
            className="max-w-full max-h-full object-contain"
            onClick={(e) => e.stopPropagation()}
          />
          <button
            onClick={() => setOpenedCapture(null)}
            className="absolute top-4 right-4 km-mono-eyebrow text-[#F2EDE3]/80 hover:text-[#D8FF3D] border border-[rgba(242,237,227,0.20)] px-3 py-1.5"
          >
            {t.close}
          </button>
        </div>
      )}
    </>
  );
}

// === Historia rozwiązań z kalkulatora ===
function SolutionHistory({ onOpen }: { onOpen: (item: DeviceSolveItem) => void }) {
  const { t, lang } = usePanel();
  const [calcConvs] = usePanelState<DeviceSolveItem[]>(CALC.convs, NO_SOLVES);
  const [loading] = usePanelState(CALC.loading, false);
  const tag = useDeviceTag();
  return (
    <div className="bg-[#0E0E0E] border border-[rgba(242,237,227,0.10)]">
      <div className="flex items-center justify-between px-6 py-4 border-b border-[rgba(242,237,227,0.10)]">
        <span className="km-mono-eyebrow text-[#D8FF3D]">{t.solutionHistory}</span>
        <span className="km-mono-eyebrow text-[#F2EDE3]/45">
          {t.recordsCount(String(calcConvs.length).padStart(2, "0"))}
        </span>
      </div>
      {calcConvs.length === 0 ? (
        <div className="px-6 py-10 text-center km-mono-eyebrow text-[#F2EDE3]/45">
          {loading ? t.loading : t.noTasksSolved}
        </div>
      ) : (
        <div className="divide-y divide-[rgba(242,237,227,0.08)]">
          {calcConvs.map((it, idx) => (
            <button
              key={it.id}
              onClick={() => onOpen(it)}
              className="block w-full text-left px-6 py-4 hover:bg-[#141414] transition-colors group"
            >
              <div className="flex items-start gap-4">
                <span className="km-mono-eyebrow text-[#F2EDE3]/30 pt-1 group-hover:text-[#D8FF3D] transition-colors">
                  {String(idx + 1).padStart(2, "0")}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="text-[15px] text-[#F2EDE3] truncate">
                    {it.mode === "image" ? t.photo : it.question}
                  </div>
                  <div className="text-[13px] text-[#F2EDE3]/55 mt-1 line-clamp-1">
                    {String(it.answer || "").slice(0, 140)}…
                  </div>
                  {tag(it.deviceId) && <div className="text-xs text-[#D8FF3D]/80 mt-1 truncate">{tag(it.deviceId)}</div>}
                </div>
                <span className="km-mono-eyebrow text-[#F2EDE3]/40 whitespace-nowrap tabular-nums">
                  {new Date(it.createdAt).toLocaleString(DATE_LOCALE[lang], SHORT_DATE)}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function SolutionModal({ item, onClose }: { item: DeviceSolveItem; onClose: () => void }) {
  const { t, lang } = usePanel();
  const [info] = usePanelState<CalcInfo | null>(CALC.info, null);
  const from = calcDevices(info).find((d) => d.deviceId === item.deviceId);
  return (
    <div className="fixed inset-0 bg-[#0B0B0B]/80 backdrop-blur-md flex items-center justify-center p-4 z-50" onClick={onClose}>
      <div className="relative bg-[#0B0B0B] max-w-2xl w-full max-h-[85vh] overflow-y-auto border border-[rgba(242,237,227,0.18)]" onClick={(e) => e.stopPropagation()}>
        <CornerMarks />

        <div className="flex justify-between items-center px-6 py-4 border-b border-[rgba(242,237,227,0.10)] sticky top-0 bg-[#0B0B0B] z-10">
          <div className="flex flex-col">
            <span className="km-mono-eyebrow text-[#D8FF3D]">{t.solution}</span>
            <span className="km-mono-eyebrow text-[#F2EDE3]/45 mt-1">
              {new Date(item.createdAt).toLocaleString(DATE_LOCALE[lang])} · {from ? calcName(from) : item.deviceId}
            </span>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 border border-[rgba(242,237,227,0.20)] flex items-center justify-center text-[#F2EDE3] hover:bg-[#F2EDE3] hover:text-[#0B0B0B] transition-colors"
          >
            ✕
          </button>
        </div>

        <div className="p-6 lg:p-8 space-y-5">
          <div>
            <p className="km-mono-eyebrow text-[#F2EDE3]/55 mb-2">{t.task}</p>
            <div className="bg-[#0E0E0E] border border-[rgba(242,237,227,0.10)] p-4 text-[14.5px] text-[#F2EDE3] whitespace-pre-wrap leading-relaxed">
              {item.question}
            </div>
          </div>
          <div>
            <p className="km-mono-eyebrow text-[#D8FF3D] mb-2">{t.solution}</p>
            <div className="bg-[#0E0E0E] border border-[#D8FF3D]/30 border-l-2 p-4 text-[14px] text-[#F2EDE3] whitespace-pre-wrap font-mono leading-relaxed">
              {item.answer}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
