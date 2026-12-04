"use client";

import React from "react";
import { Plus, Trash2, ListPlus } from "lucide-react";

interface ReportNotePointsEditorProps {
  value: string;
  onChange: (nextValue: string) => void;
}

const stripLeadingArrow = (line: string): string =>
  line.replace(/^(?:=>|\u21D2)\s*/, "");

/**
 * Reusable point-by-point clinical report note editor.
 * Serializes points as newline-delimited strings in Sample.reportNote.
 */
export default function ReportNotePointsEditor({
  value,
  onChange,
}: ReportNotePointsEditorProps) {
  const points: string[] = value === "" ? [] : value.split(/\r\n|\r|\n/);

  const emit = (nextPoints: string[]) => {
    onChange(nextPoints.join("\n"));
  };

  const handlePointChange = (idx: number, nextText: string) => {
    const sanitized = nextText.replace(/\r?\n/g, " ");
    const next = [...points];
    next[idx] = stripLeadingArrow(sanitized);
    emit(next);
  };

  const handlePointPaste = (
    idx: number,
    e: React.ClipboardEvent<HTMLTextAreaElement>
  ) => {
    const pasted = e.clipboardData.getData("text");
    if (!pasted || !/\r?\n/.test(pasted)) return;

    const pastedLines = pasted
      .split(/\r\n|\r|\n/)
      .map((l) => stripLeadingArrow(l.trim()))
      .filter(Boolean);

    if (pastedLines.length <= 1) return;

    e.preventDefault();
    const next = [...points];
    const currentText = (next[idx] || "").trim();
    if (!currentText) {
      next.splice(idx, 1, ...pastedLines);
    } else {
      next.splice(idx + 1, 0, ...pastedLines);
    }
    emit(next);
  };

  const handleAddPoint = () => {
    emit([...points, ""]);
  };

  const handleRemovePoint = (idx: number) => {
    const next = points.filter((_, i) => i !== idx);
    emit(next);
  };

  const handleClearAll = () => {
    onChange("");
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-black text-slate-550 dark:text-slate-400 uppercase tracking-wider">
            Report Clinical Note Points (Optional)
          </span>
          {points.length > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200/70 dark:border-blue-800 text-[10px] font-black">
              {points.length} Point{points.length > 1 ? "s" : ""}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {points.length > 0 && (
            <button
              type="button"
              onClick={handleClearAll}
              className="px-2.5 py-1 text-[10px] font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg border border-rose-200/70 dark:border-rose-900/50 transition-colors cursor-pointer"
            >
              Clear All
            </button>
          )}
          <button
            type="button"
            onClick={handleAddPoint}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-blue-600 dark:text-blue-400 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/50 dark:hover:bg-blue-900/50 rounded-lg border border-blue-200/70 dark:border-blue-800 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Point
          </button>
        </div>
      </div>

      {points.length === 0 ? (
        <div className="p-3.5 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/30 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-semibold">
            <ListPlus className="w-4 h-4 text-slate-400 shrink-0" />
            <span>
              No note points added. Each point prints with a &rArr; bullet inside a bordered box below this test.
            </span>
          </div>
          <button
            type="button"
            onClick={handleAddPoint}
            className="px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-blue-400 text-blue-600 dark:text-blue-400 font-bold text-xs rounded-lg transition-colors cursor-pointer shrink-0"
          >
            + Add First Point
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          {points.map((pt, idx) => (
            <div
              key={idx}
              className="flex items-start gap-2 p-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl"
            >
              <div className="flex items-center gap-1 pt-1.5 pl-1 shrink-0 select-none">
                <span className="text-[10px] font-black text-slate-400 w-4 text-right">
                  {idx + 1}.
                </span>
                <span className="text-xs font-black text-blue-600 dark:text-blue-400">
                  &rArr;
                </span>
              </div>
              <textarea
                rows={2}
                value={stripLeadingArrow(pt)}
                onChange={(e) => handlePointChange(idx, e.target.value)}
                onPaste={(e) => handlePointPaste(idx, e)}
                placeholder={`Enter point ${idx + 1} (or paste multiple lines to split automatically)...`}
                className="flex-1 px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium leading-relaxed text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-blue-500 resize-y min-h-[46px]"
              />
              <button
                type="button"
                onClick={() => handleRemovePoint(idx)}
                className="p-1.5 mt-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg transition-colors cursor-pointer shrink-0"
                title="Remove point"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          <p className="text-[10px] text-slate-400 font-semibold">
            Tip: You can paste multi-line text into any point box to automatically split it into separate points.
          </p>
        </div>
      )}
    </div>
  );
}
