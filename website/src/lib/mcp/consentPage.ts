// HTML strony /oauth/authorize (zgoda wlasciciela na dostep konektora MCP).
// Zwykly HTML z serwera (bez Reacta) — strona ma byc lekka, dzialac w okienku
// OAuth otwieranym przez claude.ai (takze na telefonie) i nie zalezec od
// layoutu sklepu. Wszystkie dane z zadania sa escapowane.

import { MCP_SCOPES, type McpScope } from "./scopes";

export function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

const STYLE = `
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center; padding:16px;
         background:#2B2D31; color:#E0E0E0; font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; }
  .card { width:100%; max-width:460px; background:#313338; border:1px solid #3F4147; border-radius:14px; padding:22px; }
  h1 { font-size:19px; margin:0 0 4px; }
  .sub { color:#E0E0E0A0; font-size:13px; margin:0 0 18px; }
  .box { background:#2B2D31; border:1px solid #3F4147; border-radius:10px; padding:12px 14px; margin:0 0 14px; }
  .muted { color:#E0E0E099; font-size:13px; }
  .warn { background:#F59E0B22; border:1px solid #F59E0B66; color:#FCD34D; border-radius:10px; padding:10px 12px; font-size:13px; margin:0 0 14px; }
  .err { background:#DC262622; border:1px solid #DC262666; color:#FCA5A5; border-radius:10px; padding:10px 12px; font-size:13px; margin:0 0 14px; }
  label.scope { display:flex; gap:10px; align-items:flex-start; padding:8px 0; border-top:1px solid #3F4147; cursor:pointer; }
  label.scope:first-of-type { border-top:0; }
  label.scope input { margin-top:4px; width:18px; height:18px; flex:none; }
  code { font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:12.5px; color:#D8FF3D; }
  .row { display:flex; gap:10px; margin-top:16px; }
  button { flex:1; padding:11px 14px; border-radius:10px; border:1px solid #3F4147; font-weight:600; font-size:15px; cursor:pointer; }
  .allow { background:#D8FF3D; color:#0B0B0B; border-color:#D8FF3D; }
  .deny { background:#2B2D31; color:#E0E0E0; }
  input.txt { width:100%; padding:10px 12px; border-radius:8px; border:1px solid #3F4147; background:#2B2D31; color:#E0E0E0; font-size:15px; margin:4px 0 12px; }
  ul { margin:6px 0 0; padding-left:18px; }
`;

function shell(title: string, inner: string): string {
  return `<!doctype html><html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><title>${esc(title)}</title><style>${STYLE}</style></head>
<body><main class="card">${inner}</main></body></html>`;
}

export function htmlResponse(html: string, status = 200): Response {
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
    },
  });
}

export function errorPage(title: string, message: string, status = 400): Response {
  return htmlResponse(shell(title, `<h1>${esc(title)}</h1><p class="sub">KalkMate · konektor Claude (MCP)</p><div class="err">${esc(message)}</div>
<p class="muted">Zamknij to okno i spróbuj połączyć konektor ponownie.</p>`), status);
}

export function moderatorDeniedPage(): Response {
  return htmlResponse(shell("Brak uprawnień", `<h1>Tylko właściciel</h1><p class="sub">KalkMate · konektor Claude (MCP)</p>
<div class="err">Jesteś zalogowany(-a) jako moderator. Dostęp dla konektora AI może przyznać wyłącznie właściciel panelu.</div>
<p class="muted">Wyloguj się w panelu admina i zaloguj kodem właściciela, a potem spróbuj ponownie.</p>`), 403);
}

/** Logowanie wlasciciela bez wychodzenia z okna OAuth: POST /api/admin/auth (to samo co /admin/login), potem przeladowanie. */
export function loginPage(clientName: string): Response {
  const inner = `<h1>Zaloguj się, aby połączyć</h1>
<p class="sub">Aplikacja <b>${esc(clientName)}</b> prosi o dostęp do sklepu KalkMate. Najpierw potwierdź, że to Ty — kodem z aplikacji Authenticator (konto właściciela).</p>
<form id="f" autocomplete="off">
  <label class="muted" for="t">Kod Authenticator</label>
  <input class="txt" id="t" name="token" inputmode="numeric" pattern="[0-9 ]*" maxlength="7" autocomplete="one-time-code" required autofocus>
  <label class="muted" for="p">Hasło (tylko jeśli panel go wymaga)</label>
  <input class="txt" id="p" name="password" type="password" autocomplete="current-password">
  <div id="e" class="err" style="display:none"></div>
  <div class="row"><button class="allow" type="submit">Zaloguj</button></div>
</form>
<script>
document.getElementById('f').addEventListener('submit', async function (ev) {
  ev.preventDefault();
  var e = document.getElementById('e'); e.style.display = 'none';
  try {
    var r = await fetch('/api/admin/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
      body: JSON.stringify({ token: document.getElementById('t').value, password: document.getElementById('p').value }) });
    if (r.ok) { location.reload(); return; }
    var d = {}; try { d = await r.json(); } catch (x) {}
    e.textContent = d.error || 'Nie udało się zalogować.'; e.style.display = 'block';
  } catch (x) { e.textContent = 'Błąd sieci — spróbuj ponownie.'; e.style.display = 'block'; }
});
</script>`;
  return htmlResponse(shell("Logowanie — KalkMate", inner), 200);
}

export interface ConsentView {
  clientName: string;
  clientId: string;
  redirectUri: string;
  loopbackOnly: boolean;
  requested: McpScope[];
  tx: string;
  error?: string;
}

export function consentPage(v: ConsentView): Response {
  let host = v.redirectUri;
  try { host = new URL(v.redirectUri).host; } catch { /* jak jest */ }
  const scopes = v.requested
    .map((s) => `<label class="scope"><input type="checkbox" name="scope" value="${esc(s)}" checked>
<span><code>${esc(s)}</code><br><span class="muted">${esc(MCP_SCOPES[s])}</span></span></label>`)
    .join("");
  const inner = `<h1>Połączyć „${esc(v.clientName)}” ze sklepem?</h1>
<p class="sub">KalkMate · konektor Claude (MCP) · zalogowano jako właściciel</p>
${v.error ? `<div class="err">${esc(v.error)}</div>` : ""}
<div class="box">
  <div class="muted">Po zgodzie przekierujemy do:</div>
  <div><code>${esc(host)}</code></div>
  <div class="muted" style="margin-top:6px">Identyfikator klienta: <code>${esc(v.clientId)}</code></div>
</div>
${v.loopbackOnly ? `<div class="warn">Uwaga: ten klient działa lokalnie na komputerze (adres <code>localhost</code>). Zezwól tylko, jeśli właśnie sam(a) uruchomiłeś(-aś) narzędzie typu MCP Inspector lub Claude Code.</div>` : ""}
<form method="post" action="/oauth/authorize">
  <input type="hidden" name="tx" value="${esc(v.tx)}">
  <div class="box">
    <div class="muted" style="margin-bottom:4px">Uprawnienia (możesz odznaczyć):</div>
    ${scopes}
  </div>
  <p class="muted">Bez dostępu do: zmiany cen, kopii zapasowych, moderatorów, sterowania urządzeniami ani eksportu danych klientów. Newsletter nie wyśle się sam — wysyłkę zatwierdzasz w panelu. Każde użycie trafia do dziennika (Panel → MCP), a dostęp odwołasz tam w każdej chwili.</p>
  <div class="row">
    <button class="deny" type="submit" name="decision" value="deny">Odmów</button>
    <button class="allow" type="submit" name="decision" value="allow">Zezwól</button>
  </div>
</form>`;
  return htmlResponse(shell("Zgoda — KalkMate", inner), 200);
}

/**
 * Po decyzji: przejscie do redirect_uri klienta. Nie 302 z odpowiedzi na
 * POST formularza — CSP strony ma form-action 'self', a przegladarki stosuja
 * je tez do przekierowan po wyslaniu formularza. Nawigacja z nowej strony
 * (meta refresh / location) nie podlega form-action.
 */
export function redirectPage(url: string): Response {
  const u = esc(url);
  return htmlResponse(shell("Przekierowanie…", `<h1>Gotowe</h1><p class="sub">Wracasz do aplikacji…</p>
<meta http-equiv="refresh" content="0;url=${u}">
<p><a href="${u}" style="color:#D8FF3D">Kliknij, jeśli nic się nie dzieje</a></p>
<script>location.replace(${JSON.stringify(url).replace(/</g, "\\u003c")});</script>`), 200);
}
