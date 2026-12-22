"use client";

import { DEVICE_SWITCH_LOCKED, deviceSwitchLockedText } from "@/lib/deviceSwitchText";
import { useState } from "react";
import { fetchJson, sendJson } from "../_lib/fetchJson";
import { usePanel, usePanelState } from "../_lib/panelStore";
import { CALC, loadCalcData, loadMoreCaptures } from "../_lib/calcData";
import { CAPTURES_PAGE, DATE_LOCALE } from "../_lib/constants";
import { errText } from "../_lib/errors";
import type { CalcInfo, Capture, DeviceSolveItem } from "../_lib/types";
import { CalcStatus } from "./CalcSection";

// Zakładka "Kalkulator": parowanie urządzenia albo jego dane, galeria zdjęć
// z kamery i historia rozwiązanych zadań.

const NO_CAPTURES: Capture[] = [];
const NO_SOLVES: DeviceSolveItem[] = [];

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

  return (
    <div className="km-panel-fade space-y-6">
      <CalcStatus />

      {calcInfo && !calcInfo.device && <PairDeviceCard />}

      {calcInfo && calcInfo.device && (
        <>
          <DeviceInfoCard info={calcInfo} />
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

// === Info o urządzeniu + odpięcie ===
function DeviceInfoCard({ info }: { info: CalcInfo }) {
  const { store, t, navigate } = usePanel();
  const [unclaiming, setUnclaiming] = usePanelState("calc.unclaiming", false);
  const device = info.device;

  const calcUnclaim = async () => {
    const deviceId = device?.deviceId;
    if (!deviceId) {
      alert(t.alertNoDeviceUnpair);
      return;
    }
    if (store.get<boolean>("calc.unclaiming")) return;
    if (!confirm(t.confirmUnpair(deviceId))) return;
    setUnclaiming(true);
    try {
      const r = await fetchJson(`/api/user/devices?deviceId=${encodeURIComponent(deviceId)}`, { method: "DELETE" });
      if (!r.ok) {
        alert(errText(t, r, t.alertError));
        return;
      }
      store.set("pair.ok", false);
      await loadCalcData(store, t, { force: true });
    } finally {
      setUnclaiming(false);
    }
  };

  return (
    <div className="bg-[#0E0E0E] p-6 border border-[rgba(242,237,227,0.10)]">
      <div className="flex justify-between items-start mb-3">
        <h2 className="km-display text-2xl text-[#F2EDE3]">
          {t.yourDevice} <span className="italic text-[#D8FF3D]">{t.deviceWord}</span>
        </h2>
        <button
          onClick={() => void calcUnclaim()}
          disabled={unclaiming}
          className="km-mono-eyebrow px-3 py-1.5 border border-[#FF4D2E]/40 text-[#FF4D2E] hover:bg-[#FF4D2E]/10 disabled:opacity-50 transition-colors"
        >
          {unclaiming ? t.unpinning : t.unpin}
        </button>
      </div>
      <div className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <div className="text-[#F2EDE3]/60">{t.license}</div>
          <div className="font-mono text-[#F2EDE3]">{info.license?.code}</div>
        </div>
        {device && (
          <>
            <div>
              <div className="text-[#F2EDE3]/60">{t.deviceIdLabel}</div>
              <div className="font-mono text-[#F2EDE3]">{device.deviceId}</div>
            </div>
            <div>
              <div className="text-[#F2EDE3]/60">{t.firmware}</div>
              <div className="font-mono text-[#F2EDE3]">{device.firmwareVersion || "—"}</div>
            </div>
            <div>
              <div className="text-[#F2EDE3]/60">{t.requests}</div>
              <div className="font-bold text-[#D8FF3D]">{device.requestCount}</div>
            </div>
          </>
        )}
      </div>

      {/* Tryb AI + model — przeniesione do zakładki "AI" */}
      <div className="mt-5 pt-5 border-t border-[rgba(242,237,227,0.10)]">
        <div className="km-mono-eyebrow text-[#D8FF3D] mb-1">{t.aiModeAndModel}</div>
        <div className="text-xs text-[#F2EDE3]/45">
          {t.aiModeSetInTab(
            <button onClick={() => navigate("ai")} className="text-[#D8FF3D] underline hover:no-underline">AI</button>
          )}
        </div>
      </div>
    </div>
  );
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
          {t.noTasksSolved}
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
                </div>
                <span className="km-mono-eyebrow text-[#F2EDE3]/40 whitespace-nowrap tabular-nums">
                  {new Date(it.createdAt).toLocaleString(DATE_LOCALE[lang], { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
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
  return (
    <div className="fixed inset-0 bg-[#0B0B0B]/80 backdrop-blur-md flex items-center justify-center p-4 z-50" onClick={onClose}>
      <div className="relative bg-[#0B0B0B] max-w-2xl w-full max-h-[85vh] overflow-y-auto border border-[rgba(242,237,227,0.18)]" onClick={(e) => e.stopPropagation()}>
        <CornerMarks />

        <div className="flex justify-between items-center px-6 py-4 border-b border-[rgba(242,237,227,0.10)] sticky top-0 bg-[#0B0B0B] z-10">
          <div className="flex flex-col">
            <span className="km-mono-eyebrow text-[#D8FF3D]">{t.solution}</span>
            <span className="km-mono-eyebrow text-[#F2EDE3]/45 mt-1">
              {new Date(item.createdAt).toLocaleString(DATE_LOCALE[lang])} · {item.deviceId}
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
