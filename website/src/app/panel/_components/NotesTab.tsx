"use client";

import { usePanel, usePanelState } from "../_lib/panelStore";
import { CALC } from "../_lib/calcData";
import { useCalcItems } from "../_lib/useCalcItems";
import type { CalcInfo } from "../_lib/types";
import { CalcRequired, CalcStatus } from "./CalcSection";

// Zakładka "Notatki" — notatki offline synchronizowane z kalkulatorem przez WiFi.
export default function NotesTab() {
  const { t } = usePanel();
  const [calcInfo] = usePanelState<CalcInfo | null>(CALC.info, null);
  const notes = useCalcItems("notes");
  const { editing, title, content, saving, error } = notes;

  return (
    <div className="km-panel-fade">
      <CalcStatus />
      {calcInfo && !calcInfo.device && <CalcRequired />}
      {calcInfo && calcInfo.device && (
        <div className="bg-[#0E0E0E]  p-6 border border-[rgba(242,237,227,0.10)]">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-xl font-bold text-[#F2EDE3]">
              {t.notesOffline(notes.items.length)}
            </h2>
            <span className="text-xs text-[#F2EDE3]/60">
              {t.syncToDevice}
            </span>
          </div>
          <div className="bg-[#141414] p-5 mb-5 border border-[rgba(242,237,227,0.10)]">
            <div className="km-mono-eyebrow text-[#D8FF3D] mb-3 flex items-center gap-2">
              <span className="w-1.5 h-1.5 bg-[#D8FF3D] rounded-full km-blink" />
              {editing ? t.editNote : t.newNote}
            </div>
            <input
              type="text"
              value={title}
              onChange={(e) => notes.setTitle(e.target.value)}
              placeholder={t.noteTitlePlaceholder}
              maxLength={60}
              className="w-full px-3 py-2.5 bg-[#0B0B0B] border border-[rgba(242,237,227,0.15)] focus:outline-none focus:border-[#D8FF3D] mb-2 text-sm text-[#F2EDE3] placeholder:text-[#F2EDE3]/30 transition-colors"
            />
            <textarea
              value={content}
              onChange={(e) => notes.setContent(e.target.value)}
              placeholder={t.noteContentPlaceholder}
              maxLength={4000}
              rows={4}
              className="w-full px-3 py-2.5 bg-[#0B0B0B] border border-[rgba(242,237,227,0.15)] focus:outline-none focus:border-[#D8FF3D] text-sm font-mono text-[#F2EDE3] placeholder:text-[#F2EDE3]/30 transition-colors resize-none"
            />
            <div className="flex justify-between items-center mt-2">
              <div className="text-xs text-[#F2EDE3]/60">{content.length}/4000</div>
              <div className="flex gap-2">
                {editing && (
                  <button
                    onClick={notes.cancelEdit}
                    className="px-3 py-1.5 km-mono-eyebrow bg-[#1a1a1a] border border-[rgba(242,237,227,0.20)] hover:border-[#F2EDE3] text-[#F2EDE3]/80 hover:text-[#F2EDE3] transition-colors"
                  >{t.cancel}</button>
                )}
                <button
                  onClick={() => void notes.save()}
                  disabled={saving || (!title.trim() && !content.trim())}
                  className="px-4 py-1.5 km-mono-eyebrow bg-[#D8FF3D] hover:bg-[#F2EDE3] text-[#0B0B0B] disabled:opacity-30 transition-colors"
                >{saving ? t.saving : editing ? t.save : t.add}</button>
              </div>
            </div>
            {error && (
              <p role="alert" className="mt-2 text-xs text-[#FF4D2E]">{error}</p>
            )}
          </div>
          {notes.items.length === 0 ? (
            <div className="text-[#F2EDE3]/60 text-sm text-center py-4">
              {t.noNotes}
            </div>
          ) : (
            <div className="space-y-2">
              {notes.items.map((n) => (
                <div key={n.id} className="border border-[rgba(242,237,227,0.10)] p-4 hover:bg-[#141414] hover:border-[rgba(242,237,227,0.20)] transition-colors">
                  <div className="flex justify-between items-start">
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-[#F2EDE3]">{n.title || t.noTitle}</div>
                      <div className="text-xs text-[#F2EDE3]/60 mt-1 line-clamp-2 whitespace-pre-wrap">{n.content || t.empty}</div>
                    </div>
                    <div className="ml-2 flex gap-1">
                      <button onClick={() => notes.startEdit(n)}
                        className="text-xs px-2 py-1 border border-[#D8FF3D]/40 text-[#D8FF3D] hover:bg-[#D8FF3D]/10 km-mono-eyebrow">{t.edit}</button>
                      <button onClick={() => void notes.remove(n.id)}
                        className="text-xs px-2 py-1 border border-[#FF4D2E]/40 text-[#FF4D2E] hover:bg-[#FF4D2E]/10 km-mono-eyebrow">{t.delete}</button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
