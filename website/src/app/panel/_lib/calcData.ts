import { fetchJson, sendJson } from "./fetchJson";
import type { PanelStore } from "./panelStore";
import type { PanelDict } from "./panelDict";
import { errText } from "./errors";
import { CAPTURES_PAGE } from "./constants";
import type { CalcDevice, CalcInfo, CalcItem, Capture, DeviceSolveItem } from "./types";

// Dane zakładek Kalkulator / Notatki / Sprawdziany — jedno wspólne pobranie
// (urządzenie, historia rozwiązań, notatki, sprawdziany, galeria zdjęć).

export const CALC_FETCH = "calc";

export const CALC = {
  info: "calc.info",
  // Historia i zdjęcia tylko z tego kalkulatora ("" = ze wszystkich).
  filter: "calc.filter",
  convs: "calc.convs",
  notes: "calc.notes",
  tests: "calc.tests",
  loading: "calc.loading",
  loadError: "calc.loadError",
  captures: "calc.captures",
  capturesTotal: "calc.capturesTotal",
  capturesLoading: "calc.capturesLoading",
  capturesVisible: "calc.capturesVisible",
  // Kursor stronicowania po stronie serwera (jeśli API go zwraca); null = brak kolejnych stron.
  capturesCursor: "calc.capturesCursor",
  capturesMoreLoading: "calc.capturesMoreLoading",
  // Numer kolejnego pełnego wczytania — "Pokaż więcej" sprzed przeładowania
  // (parowanie / odpięcie) nie dokleja już starych zdjęć do nowej listy.
  generation: "calc.generation",
} as const;

type CapturesResponse = {
  items?: Capture[];
  stats?: { total?: number };
  total?: number;
  nextBefore?: unknown;
  nextCursor?: unknown;
  next?: unknown;
  hasMore?: boolean;
};

// Pierwsza strona galerii + kursor kolejnej (tolerancyjnie: API może zwracać
// wszystko naraz albo nextBefore/nextCursor/hasMore).
function capturesNextCursor(data: CapturesResponse | null, items: Capture[]): string | null {
  const explicit = data?.nextBefore ?? data?.nextCursor ?? data?.next ?? null;
  if (typeof explicit === "string" && explicit) return explicit;
  if (data?.hasMore === true && items.length > 0) return items[items.length - 1].timestamp;
  return null;
}

const NO_DEVICES: CalcDevice[] = [];

export function calcDevices(info: CalcInfo | null): CalcDevice[] {
  return info?.devices ?? (info?.device ? [info.device] : NO_DEVICES);
}

/** Nazwa z panelu albo "KalkMate 2918" (koniec Device ID, jak na etykiecie). */
export function calcName(d: CalcDevice): string {
  return d.name || `KalkMate ${d.deviceId.slice(-4)}`;
}

const deviceQuery = (store: PanelStore) => {
  const id = store.get<string>(CALC.filter, "");
  return id ? `&deviceId=${encodeURIComponent(id)}` : "";
};

/** Przełączenie historii i galerii na inny kalkulator. */
export function selectCalcDevice(store: PanelStore, t: PanelDict, deviceId: string): void {
  if (store.get<string>(CALC.filter, "") === deviceId) return;
  store.set(CALC.filter, deviceId);
  store.set(CALC.convs, []);
  store.set(CALC.captures, []);
  store.set(CALC.capturesTotal, 0);
  store.set(CALC.capturesCursor, null);
  void loadCalcData(store, t, { force: true });
}

export async function loadCalcData(store: PanelStore, t: PanelDict, opts?: { force?: boolean }): Promise<void> {
  if (!opts?.force && store.isFresh(CALC_FETCH)) return;
  const ac = store.begin(CALC_FETCH);
  const isCurrent = () => store.isCurrent(CALC_FETCH, ac);
  store.set<number>(CALC.generation, (g) => (g ?? 0) + 1);
  store.set(CALC.loading, true);
  store.set(CALC.loadError, null);
  try {
    const r1 = await fetchJson<CalcInfo>("/api/user/license/claim", { cache: "no-store", signal: ac.signal });
    if (!isCurrent() || r1.aborted) return;
    if (!r1.ok) { store.set(CALC.loadError, errText(t, r1, t.loadFailed)); return; }
    store.set(CALC.info, r1.data);
    // Wybrany kalkulator został odpięty — wracamy do widoku wszystkich.
    const filter = store.get<string>(CALC.filter, "");
    if (filter && !calcDevices(r1.data).some((d) => d.deviceId === filter)) store.set(CALC.filter, "");
    const only = deviceQuery(store);
    if (!r1.data?.claimed) {
      store.set(CALC.convs, []); store.set(CALC.notes, []); store.set(CALC.tests, []);
      store.set(CALC.captures, []); store.set(CALC.capturesTotal, 0);
      store.markFetched(CALC_FETCH);
      return;
    }
    store.set(CALC.capturesLoading, true);
    const [r2, r3, r4, r5] = await Promise.all([
      fetchJson<{ items?: DeviceSolveItem[] }>(`/api/user/conversations?limit=50${only}`, { cache: "no-store", signal: ac.signal }),
      fetchJson<{ notes?: CalcItem[] }>("/api/user/notes", { cache: "no-store", signal: ac.signal }),
      fetchJson<{ tests?: CalcItem[] }>("/api/user/tests", { cache: "no-store", signal: ac.signal }),
      fetchJson<CapturesResponse>(`/api/user/captures?limit=${CAPTURES_PAGE}${only}`, { cache: "no-store", signal: ac.signal }),
    ]);
    if (!isCurrent()) return;
    if (r2.ok) store.set(CALC.convs, r2.data?.items || []);
    if (r3.ok) store.set(CALC.notes, r3.data?.notes || []);
    if (r4.ok) store.set(CALC.tests, r4.data?.tests || []);
    if (r5.ok) {
      const items = Array.isArray(r5.data?.items) ? r5.data.items : [];
      store.set(CALC.captures, items);
      store.set(CALC.capturesTotal, Number(r5.data?.stats?.total ?? r5.data?.total ?? items.length) || items.length);
      store.set(CALC.capturesCursor, capturesNextCursor(r5.data, items));
      store.set(CALC.capturesVisible, CAPTURES_PAGE);
    }
    const all = [r2, r3, r4, r5];
    const failed = all.find((r) => !r.ok && !r.aborted);
    if (failed) store.set(CALC.loadError, errText(t, failed, t.loadFailed));
    else if (!all.some((r) => r.aborted)) store.markFetched(CALC_FETCH);
  } finally {
    if (isCurrent()) {
      store.set(CALC.loading, false);
      store.set(CALC.capturesLoading, false);
      store.end(CALC_FETCH, ac);
    }
  }
}

export async function loadMoreCaptures(store: PanelStore, t: PanelDict): Promise<void> {
  const captures = store.get<Capture[]>(CALC.captures, []);
  if (store.get<number>(CALC.capturesVisible, CAPTURES_PAGE) < captures.length) {
    store.set<number>(CALC.capturesVisible, (v) => v + CAPTURES_PAGE);
    return;
  }
  const cursor = store.get<string | null>(CALC.capturesCursor, null);
  if (!cursor || store.get<boolean>(CALC.capturesMoreLoading, false)) return;
  const gen = store.get<number>(CALC.generation, 0);
  store.set(CALC.capturesMoreLoading, true);
  try {
    const r = await fetchJson<CapturesResponse>(
      `/api/user/captures?limit=${CAPTURES_PAGE}&before=${encodeURIComponent(cursor)}${deviceQuery(store)}`,
      { cache: "no-store" }
    );
    if (store.get<number>(CALC.generation, 0) !== gen) return; // lista została w międzyczasie przeładowana
    if (!r.ok) { store.set(CALC.loadError, errText(t, r, t.loadFailed)); return; }
    const items = Array.isArray(r.data?.items) ? r.data.items : [];
    const known = new Set(store.get<Capture[]>(CALC.captures, []).map((c) => c.filename));
    const fresh = items.filter((c) => !known.has(c.filename));
    store.set<Capture[]>(CALC.captures, (prev) => [...prev, ...fresh]);
    // Brak nowych elementów = API zignorowało kursor — kończymy, żeby nie zapętlić.
    store.set(CALC.capturesCursor, fresh.length > 0 ? capturesNextCursor(r.data, items) : null);
    store.set<number>(CALC.capturesVisible, (v) => v + CAPTURES_PAGE);
  } finally {
    store.set(CALC.capturesMoreLoading, false);
  }
}

// --- Notatki / sprawdziany: wspólne CRUD (różnią się endpointem i polem odpowiedzi) ---

export type CalcItemsKind = "notes" | "tests";

const ITEM_FIELD: Record<CalcItemsKind, "note" | "test"> = { notes: "note", tests: "test" };

/** Pełna lista z serwera (po zapisie/usunięciu — kolejność i pozycje ustala serwer). */
export async function reloadCalcItems(store: PanelStore, kind: CalcItemsKind): Promise<void> {
  const r = await fetchJson<Record<CalcItemsKind, CalcItem[] | undefined>>(`/api/user/${kind}`, { cache: "no-store" });
  if (r.ok) store.set(CALC[kind], r.data?.[kind] || []);
}

export async function saveCalcItem(
  kind: CalcItemsKind,
  editing: CalcItem | null,
  title: string,
  content: string
) {
  const url = `/api/user/${kind}`;
  const r = editing
    ? await sendJson<Partial<Record<"note" | "test", CalcItem>>>(url, "PUT", { id: editing.id, title, content })
    : await sendJson<Partial<Record<"note" | "test", CalcItem>>>(url, "POST", { title, content });
  return { r, saved: r.data?.[ITEM_FIELD[kind]] ?? null };
}
