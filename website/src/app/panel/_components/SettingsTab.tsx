"use client";

import { useEffect, useEffectEvent } from "react";
import { signOut } from "next-auth/react";
import { fetchJson, sendJson } from "../_lib/fetchJson";
import { usePanel, usePanelState, type PanelStore } from "../_lib/panelStore";
import type { PanelDict } from "../_lib/panelDict";
import { errText } from "../_lib/errors";
import type { Msg } from "../_lib/types";

// Zakładka "Ustawienia konta": hasło, e-mail, newsletter, eksport/usunięcie
// danych (RODO), wylogowanie.

const INPUT = "w-full px-3 py-2.5 bg-[#0B0B0B] border border-[rgba(242,237,227,0.15)] focus:outline-none focus:border-[#D8FF3D] text-sm text-[#F2EDE3] placeholder:text-[#F2EDE3]/30 transition-colors";
const BTN_PRIMARY = "mt-3 px-4 py-2 bg-[#D8FF3D] hover:bg-[#F2EDE3] text-[#0B0B0B] km-mono-eyebrow disabled:opacity-50 transition-colors";
const CARD = "bg-[#0E0E0E] p-6 border border-[rgba(242,237,227,0.10)]";

export default function SettingsTab({ email }: { email: string | null | undefined }) {
  const { t } = usePanel();
  return (
    <div className="km-panel-fade">
      <div className="max-w-2xl space-y-6">
        {/* Profil */}
        <div className={CARD}>
          <div className="km-mono-eyebrow text-[#D8FF3D] mb-3">{t.account}</div>
          <div className="text-sm text-[#F2EDE3]/55">{t.loggedInAs}</div>
          <div className="text-[#F2EDE3] font-medium break-all">{email}</div>
        </div>

        <PasswordCard />
        <EmailCard />
        <NewsletterCard />
        <AccountDataCard />

        {/* Wyloguj */}
        <div className={CARD}>
          <div className="km-mono-eyebrow text-[#D8FF3D] mb-3">{t.session}</div>
          <button onClick={() => signOut({ callbackUrl: "/" })} className="px-4 py-2 border border-[rgba(242,237,227,0.20)] hover:border-[#FF4D2E] text-[#F2EDE3]/80 hover:text-[#FF4D2E] km-mono-eyebrow transition-colors">{t.logoutLong}</button>
        </div>
      </div>
    </div>
  );
}

// === Zmiana hasła ===
function PasswordCard() {
  const { store, t } = usePanel();
  const [pwCurrent, setPwCurrent] = usePanelState("pw.current", "");
  const [pwNew, setPwNew] = usePanelState("pw.new", "");
  const [pwNew2, setPwNew2] = usePanelState("pw.new2", "");
  const [pwSaving, setPwSaving] = usePanelState("pw.saving", false);
  const [pwMsg, setPwMsg] = usePanelState<Msg | null>("pw.msg", null);

  const changePassword = async () => {
    if (store.get<boolean>("pw.saving")) return;
    setPwMsg(null);
    if (pwNew.length < 6) { setPwMsg({ ok: false, text: t.pwTooShort }); return; }
    if (pwNew !== pwNew2) { setPwMsg({ ok: false, text: t.pwMismatch }); return; }
    setPwSaving(true);
    try {
      const r = await sendJson("/api/user/account/change-password", "POST", {
        currentPassword: pwCurrent,
        newPassword: pwNew,
      });
      if (!r.ok) { setPwMsg({ ok: false, text: errText(t, r, t.errGeneric) }); return; }
      setPwMsg({ ok: true, text: t.pwChanged });
      setPwCurrent(""); setPwNew(""); setPwNew2("");
    } finally { setPwSaving(false); }
  };

  return (
    <div className={CARD}>
      <div className="km-mono-eyebrow text-[#D8FF3D] mb-4">{t.changePassword}</div>
      <div className="space-y-2">
        <input type="password" value={pwCurrent} onChange={(e) => setPwCurrent(e.target.value)} placeholder={t.currentPassword} autoComplete="current-password" className={INPUT} />
        <input type="password" value={pwNew} onChange={(e) => setPwNew(e.target.value)} placeholder={t.newPassword} autoComplete="new-password" className={INPUT} />
        <input type="password" value={pwNew2} onChange={(e) => setPwNew2(e.target.value)} placeholder={t.repeatNewPassword} autoComplete="new-password" className={INPUT} />
      </div>
      {pwMsg && <div className={`text-xs mt-2 ${pwMsg.ok ? "text-[#D8FF3D]" : "text-[#FF4D2E]"}`}>{pwMsg.text}</div>}
      <button onClick={() => void changePassword()} disabled={pwSaving} className={BTN_PRIMARY}>{pwSaving ? t.saving : t.changePasswordBtn}</button>
    </div>
  );
}

// === Zmiana e-maila ===
function EmailCard() {
  const { store, t } = usePanel();
  const [emNew, setEmNew] = usePanelState("em.new", "");
  const [emPassword, setEmPassword] = usePanelState("em.password", "");
  const [emSaving, setEmSaving] = usePanelState("em.saving", false);
  const [emMsg, setEmMsg] = usePanelState<Msg | null>("em.msg", null);

  const changeEmail = async () => {
    if (store.get<boolean>("em.saving")) return;
    setEmMsg(null);
    setEmSaving(true);
    try {
      const r = await sendJson<{ pendingVerification?: boolean; verificationSent?: boolean }>(
        "/api/user/account/change-email", "POST", { newEmail: emNew, password: emPassword }
      );
      if (!r.ok) { setEmMsg({ ok: false, text: errText(t, r, t.errGeneric) }); return; }
      // Zmiana wymaga potwierdzenia linkiem na nowy adres — do tego czasu konto
      // działa na starym e-mailu, więc NIE wylogowujemy.
      const pending = r.data?.pendingVerification === true || r.data?.verificationSent === true;
      if (pending) {
        setEmMsg({ ok: true, text: t.emailChanged });
        setEmNew(""); setEmPassword("");
        return;
      }
      // Starsze API (zmiana natychmiastowa) — sesja ma stary e-mail, trzeba się przelogować.
      setEmMsg({ ok: true, text: t.emailChangeLogout });
      setTimeout(() => signOut({ callbackUrl: "/auth/signin" }), 1600);
    } finally { setEmSaving(false); }
  };

  return (
    <div className={CARD}>
      <div className="km-mono-eyebrow text-[#D8FF3D] mb-4">{t.changeEmail}</div>
      <div className="space-y-2">
        <input type="email" value={emNew} onChange={(e) => setEmNew(e.target.value)} placeholder={t.newEmail} autoComplete="email" className={INPUT} />
        <input type="password" value={emPassword} onChange={(e) => setEmPassword(e.target.value)} placeholder={t.confirmWithPassword} autoComplete="current-password" className={INPUT} />
      </div>
      {emMsg && <div className={`text-xs mt-2 ${emMsg.ok ? "text-[#D8FF3D]" : "text-[#FF4D2E]"}`}>{emMsg.text}</div>}
      <button onClick={() => void changeEmail()} disabled={emSaving} className={BTN_PRIMARY}>{emSaving ? t.saving : t.changeEmailBtn}</button>
      <p className="text-xs text-[#F2EDE3]/40 mt-2">{t.emailChangeNote}</p>
    </div>
  );
}

// === Newsletter / zgoda marketingowa (/api/user/marketing-consent) ===
const NL = { consent: "nl.consent", saving: "nl.saving", loading: "nl.loading", error: "nl.error" } as const;
const NL_FETCH = "newsletter";

async function loadNewsletter(store: PanelStore, t: PanelDict): Promise<void> {
  const ac = store.begin(NL_FETCH);
  store.set(NL.loading, true);
  store.set(NL.error, null);
  try {
    const r = await fetchJson<{ consent?: boolean }>("/api/user/marketing-consent", { cache: "no-store", signal: ac.signal });
    if (r.aborted || !store.isCurrent(NL_FETCH, ac)) return;
    if (!r.ok) { store.set(NL.error, errText(t, r, t.newsletterLoadFailed)); return; }
    store.set(NL.consent, !!r.data?.consent);
  } finally {
    // Wcześniej przerwane żądanie zostawiało nlLoading=true na zawsze.
    if (store.isCurrent(NL_FETCH, ac)) {
      store.set(NL.loading, false);
      store.end(NL_FETCH, ac);
    }
  }
}

function NewsletterCard() {
  const { store, t } = usePanel();
  const [nlConsent, setNlConsent] = usePanelState<boolean | null>(NL.consent, null);
  const [nlSaving, setNlSaving] = usePanelState(NL.saving, false);
  const [nlLoading] = usePanelState(NL.loading, false);
  const [nlError, setNlError] = usePanelState<string | null>(NL.error, null);

  // Raz na sesję panelu (do skutku): stan zgody nie zmienia się sam z siebie.
  const load = useEffectEvent(() => void loadNewsletter(store, t));
  useEffect(() => {
    if (store.get<boolean | null>(NL.consent, null) !== null) return;
    load();
    return () => store.abort(NL_FETCH);
  }, [store]);

  const toggleNewsletter = async () => {
    const current = store.get<boolean | null>(NL.consent, null);
    if (store.get<boolean>(NL.saving) || current === null) return;
    setNlSaving(true);
    setNlError(null);
    try {
      const r = await sendJson<{ consent?: boolean }>("/api/user/marketing-consent", "POST", { consent: !current });
      if (!r.ok) { setNlError(errText(t, r, t.newsletterSaveFailed)); return; }
      setNlConsent(!!r.data?.consent);
    } finally {
      setNlSaving(false);
    }
  };

  return (
    <div className={CARD}>
      <div className="km-mono-eyebrow text-[#D8FF3D] mb-3">{t.newsletterTitle}</div>
      <p className="text-sm text-[#F2EDE3]/55 mb-4 leading-relaxed">{t.newsletterDesc}</p>
      {nlConsent === null && nlError && !nlLoading ? (
        <button
          onClick={() => void loadNewsletter(store, t)}
          className="px-4 py-2 km-mono-eyebrow border border-[rgba(242,237,227,0.20)] text-[#F2EDE3]/80 hover:border-[#D8FF3D] hover:text-[#D8FF3D] transition-colors"
        >
          {t.retry}
        </button>
      ) : (
        <button
          onClick={() => void toggleNewsletter()}
          disabled={nlSaving || nlConsent === null}
          className={`px-4 py-2 km-mono-eyebrow transition-colors disabled:opacity-50 ${
            nlConsent
              ? "border border-[#D8FF3D]/50 text-[#D8FF3D] hover:border-[#FF4D2E] hover:text-[#FF4D2E]"
              : "bg-[#D8FF3D] hover:bg-[#F2EDE3] text-[#0B0B0B]"
          }`}
        >
          {nlConsent === null ? "…" : nlConsent ? t.newsletterOn : t.newsletterOff}
        </button>
      )}
      {nlError && <div role="alert" className="text-xs mt-2 text-[#FF4D2E]">{nlError}</div>}
    </div>
  );
}

// === Twoje dane: eksport (RODO art. 20) + usunięcie konta ===
const DELETE_PHRASE = "USUN KONTO";

const normalizePhrase = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toUpperCase().replace(/\s+/g, " ");

// Nazwa pliku z Content-Disposition (filename / filename*=UTF-8'').
function downloadName(cd: string): string {
  const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd);
  if (!m) return `kalkmate-dane-${new Date().toISOString().slice(0, 10)}.json`;
  try { return decodeURIComponent(m[1]); } catch { return m[1]; }
}

function AccountDataCard() {
  const { store, t } = usePanel();
  const [exporting, setExporting] = usePanelState("data.exporting", false);
  const [exportMsg, setExportMsg] = usePanelState<string | null>("data.exportMsg", null);
  const [showDelete, setShowDelete] = usePanelState("data.showDelete", false);
  const [delPassword, setDelPassword] = usePanelState("data.delPassword", "");
  const [delPhrase, setDelPhrase] = usePanelState("data.delPhrase", "");
  const [deleting, setDeleting] = usePanelState("data.deleting", false);
  const [delMsg, setDelMsg] = usePanelState<string | null>("data.delMsg", null);

  const exportData = async () => {
    if (store.get<boolean>("data.exporting")) return;
    setExporting(true);
    setExportMsg(null);
    try {
      let res: Response;
      try {
        res = await fetch("/api/user/account/export", { cache: "no-store" });
      } catch {
        setExportMsg(t.errNetwork);
        return;
      }
      const ct = res.headers.get("content-type") || "";
      const isJson = ct.includes("application/json");
      if (!res.ok) {
        let msg = t.exportFailed;
        if (res.status === 401) msg = t.sessionExpired;
        else if ((res.status === 404 || res.status === 405) && !isJson) msg = t.featureUnavailable;
        else if (isJson) {
          try {
            const j: unknown = await res.json();
            const err = (j as { error?: unknown } | null)?.error;
            if (typeof err === "string" && err) msg = err;
          } catch { /* zostaje ogólny komunikat */ }
        }
        setExportMsg(msg);
        return;
      }
      if (ct.includes("text/html")) { setExportMsg(t.exportFailed); return; }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = downloadName(res.headers.get("content-disposition") || "");
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } finally {
      setExporting(false);
    }
  };

  const deleteAccount = async () => {
    if (store.get<boolean>("data.deleting")) return;
    const pw = delPassword;
    const phraseOk = normalizePhrase(delPhrase) === DELETE_PHRASE;
    if (!pw && !phraseOk) { setDelMsg(t.deleteNeedConfirm(DELETE_PHRASE)); return; }
    if (!confirm(t.deleteAccountDesc)) return;
    setDeleting(true);
    setDelMsg(null);
    try {
      const r = await sendJson("/api/user/account", "DELETE", pw ? { password: pw } : { confirm: DELETE_PHRASE });
      if (r.ok) {
        await signOut({ callbackUrl: "/" });
        return;
      }
      if ((r.status === 404 || r.status === 405) && r.notJson) { setDelMsg(t.featureUnavailable); return; }
      setDelMsg(errText(t, r, t.deleteFailed));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className={CARD}>
      <div className="km-mono-eyebrow text-[#D8FF3D] mb-3">{t.dataHeading}</div>
      <p className="text-sm text-[#F2EDE3]/55 mb-3 leading-relaxed">{t.exportDataDesc}</p>
      <button
        onClick={() => void exportData()}
        disabled={exporting}
        className="px-4 py-2 border border-[rgba(242,237,227,0.20)] hover:border-[#D8FF3D] text-[#F2EDE3]/80 hover:text-[#D8FF3D] km-mono-eyebrow transition-colors disabled:opacity-50"
      >
        {exporting ? t.exporting : t.exportData}
      </button>
      {exportMsg && <div role="alert" className="text-xs mt-2 text-[#FF4D2E]">{exportMsg}</div>}

      <div className="mt-6 pt-5 border-t border-[rgba(242,237,227,0.10)]">
        {!showDelete ? (
          <button
            onClick={() => { setShowDelete(true); setDelMsg(null); }}
            className="px-4 py-2 border border-[#FF4D2E]/40 text-[#FF4D2E] hover:bg-[#FF4D2E]/10 km-mono-eyebrow transition-colors"
          >
            {t.deleteAccount}
          </button>
        ) : (
          <div className="border border-[#FF4D2E]/40 bg-[#FF4D2E]/[0.04] p-4">
            <p className="km-mono-eyebrow text-[#FF4D2E] mb-2">{t.deleteAccount}</p>
            <p className="text-sm text-[#F2EDE3]/70 mb-3 leading-relaxed">{t.deleteAccountDesc}</p>
            <div className="space-y-2">
              <input
                type="password"
                value={delPassword}
                onChange={(e) => setDelPassword(e.target.value)}
                placeholder={t.deletePasswordPlaceholder}
                autoComplete="current-password"
                className="w-full px-3 py-2.5 bg-[#0B0B0B] border border-[rgba(242,237,227,0.15)] focus:outline-none focus:border-[#FF4D2E] text-sm text-[#F2EDE3] placeholder:text-[#F2EDE3]/30 transition-colors"
              />
              <p className="text-xs text-[#F2EDE3]/45">{t.deleteGoogleHint(DELETE_PHRASE)}</p>
              <input
                type="text"
                value={delPhrase}
                onChange={(e) => setDelPhrase(e.target.value)}
                placeholder={DELETE_PHRASE}
                autoComplete="off"
                className="w-full px-3 py-2.5 bg-[#0B0B0B] border border-[rgba(242,237,227,0.15)] focus:outline-none focus:border-[#FF4D2E] text-sm font-mono text-[#F2EDE3] placeholder:text-[#F2EDE3]/20 transition-colors"
              />
            </div>
            {delMsg && <div role="alert" className="text-xs mt-2 text-[#FF4D2E]">{delMsg}</div>}
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                onClick={() => void deleteAccount()}
                disabled={deleting}
                className="px-4 py-2 bg-[#FF4D2E] hover:bg-[#FF4D2E]/85 text-[#0B0B0B] km-mono-eyebrow disabled:opacity-50 transition-colors"
              >
                {deleting ? t.deleting : t.deleteAccountBtn}
              </button>
              <button
                onClick={() => { setShowDelete(false); setDelPassword(""); setDelPhrase(""); setDelMsg(null); }}
                disabled={deleting}
                className="px-4 py-2 border border-[rgba(242,237,227,0.20)] text-[#F2EDE3]/80 hover:text-[#F2EDE3] km-mono-eyebrow transition-colors disabled:opacity-50"
              >
                {t.cancel}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
