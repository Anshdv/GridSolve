"use client";

import { ARCHITECTURE_LIST, type EnergyDraft } from "@/lib/energy";

export type ClimateStatus = "loading" | "ready" | "error";

export function EnergyAssumptions({
  energy,
  onEnergyChange,
}: {
  energy: EnergyDraft;
  onEnergyChange: (next: EnergyDraft) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex flex-wrap gap-1" role="group" aria-label="Cooling architecture">
        {ARCHITECTURE_LIST.map((architecture) => {
          const selected = energy.architecture === architecture.id;
          return (
            <button
              key={architecture.id}
              type="button"
              aria-pressed={selected}
              title={architecture.detail}
              onClick={() => onEnergyChange({ ...energy, architecture: architecture.id })}
              className={`rounded border px-2.5 py-1 text-[12px] transition-colors ${
                selected
                  ? "border-blue-500/60 text-white"
                  : "border-white/10 text-neutral-400 hover:border-white/25 hover:text-neutral-100"
              }`}
            >
              {architecture.label}
            </button>
          );
        })}
      </div>
      <label className="flex items-center gap-2">
        <span className="text-[12px] text-neutral-400">Utilization</span>
        <input
          inputMode="decimal"
          value={energy.utilization}
          onChange={(e) => onEnergyChange({ ...energy, utilization: e.target.value })}
          className="w-16 rounded border border-white/10 bg-white/[0.03] px-2 py-1 font-tele text-xs text-neutral-100 outline-none transition-colors placeholder:text-neutral-600 hover:border-white/20 focus:border-blue-500/60"
        />
      </label>
    </div>
  );
}
