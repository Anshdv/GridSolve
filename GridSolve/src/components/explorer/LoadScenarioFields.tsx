"use client";

import type { ScenarioDraft } from "@/lib/scenario";

const inputClass =
  "mt-1 w-full rounded border border-white/10 bg-white/[0.03] px-2 py-1.5 font-tele text-xs text-neutral-100 outline-none transition-colors placeholder:text-neutral-600 hover:border-white/20 focus:border-blue-500/60";

export default function LoadScenarioFields({
  draft,
  onChange,
}: {
  draft: ScenarioDraft;
  onChange: (next: ScenarioDraft) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <label className="min-w-0">
        <span className="font-tele text-[10px] uppercase tracking-[0.12em] text-neutral-500">
          Target load
        </span>
        <input
          inputMode="decimal"
          value={draft.targetMw}
          placeholder="MW"
          onChange={(e) => onChange({ ...draft, targetMw: e.target.value })}
          className={inputClass}
        />
      </label>
      <label className="min-w-0">
        <span className="font-tele text-[10px] uppercase tracking-[0.12em] text-neutral-500">
          On-site MW
        </span>
        <input
          inputMode="decimal"
          value={draft.onsiteMw}
          placeholder="0"
          onChange={(e) => onChange({ ...draft, onsiteMw: e.target.value })}
          className={inputClass}
        />
      </label>
    </div>
  );
}
