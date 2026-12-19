"use client";

import { fetchJson } from "./fetchJson";
import { usePanel, usePanelState } from "./panelStore";
import { CALC, reloadCalcItems, saveCalcItem, type CalcItemsKind } from "./calcData";
import { errText } from "./errors";
import type { CalcItem } from "./types";

const EMPTY: CalcItem[] = [];

/**
 * Lista + formularz notatek albo sprawdzianów (synchronizowanych z kalkulatorem).
 * Szkic formularza żyje w PanelStore — przełączenie zakładki go nie kasuje.
 */
export function useCalcItems(kind: CalcItemsKind) {
  const { store, t } = usePanel();
  const k = (name: string) => `${kind}.${name}`;
  const [items] = usePanelState<CalcItem[]>(CALC[kind], EMPTY);
  const [editing, setEditing] = usePanelState<CalcItem | null>(k("editing"), null);
  const [title, setTitle] = usePanelState(k("title"), "");
  const [content, setContent] = usePanelState(k("content"), "");
  const [saving, setSaving] = usePanelState(k("saving"), false);
  const [error, setError] = usePanelState<string | null>(k("error"), null);

  const resetForm = () => {
    setEditing(null);
    setTitle("");
    setContent("");
  };

  const startEdit = (item: CalcItem) => {
    setEditing(item);
    setTitle(item.title);
    setContent(item.content);
  };

  const cancelEdit = () => {
    resetForm();
    setError(null);
  };

  const save = async () => {
    if (store.get<boolean>(k("saving"))) return;
    if (!title.trim() && !content.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const { r, saved } = await saveCalcItem(kind, editing, title, content);
      // Przy błędzie formularz zostaje nietknięty — uczeń nie traci wpisanej treści.
      if (!r.ok) { setError(errText(t, r, t.alertSaveFailed)); return; }
      if (saved?.id) {
        store.set<CalcItem[]>(CALC[kind], (prev) =>
          editing ? prev.map((x) => (x.id === saved.id ? saved : x)) : [...prev, saved]
        );
      }
      resetForm();
      await reloadCalcItems(store, kind);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    if (!confirm(kind === "notes" ? t.confirmDeleteNote : t.confirmDeleteTest)) return;
    setError(null);
    const r = await fetchJson(`/api/user/${kind}?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (!r.ok) { setError(errText(t, r, t.alertError)); return; }
    store.set<CalcItem[]>(CALC[kind], (prev) => prev.filter((x) => x.id !== id));
    // Aktualna edycja ze store (użytkownik mógł zacząć edytować w trakcie żądania).
    if (store.get<CalcItem | null>(k("editing"))?.id === id) resetForm();
    void reloadCalcItems(store, kind);
  };

  return { items, editing, title, content, saving, error, setTitle, setContent, startEdit, cancelEdit, save, remove };
}
