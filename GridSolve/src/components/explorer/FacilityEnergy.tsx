"use client";

import type { ClimateStation } from "@/lib/climate";
import {
  ARCHITECTURE_LIST,
  evaluateEnergyDraft,
  formatMw,
  type EnergyDraft,
  type EnergyResult,
} from "@/lib/energy";
import type { ScenarioDraft } from "@/lib/scenario";

const inputClass =
  "mt-1 w-full rounded border border-white/10 bg-white/[0.03] px-2 py-1.5 font-tele text-xs text-neutral-100 outline-none transition-colors placeholder:text-neutral-600 hover:border-white/20 focus:border-blue-500/60";

export type ClimateStatus = "loading" | "ready" | "error";

export function EnergyAssumptions({
  energy,
  onEnergyChange,
}: {
  energy: EnergyDraft;
  onEnergyChange: (next: EnergyDraft) => void;
}) {
  return (
    <div className="space-y-2">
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
              className={`rounded border px-2 py-1 font-tele text-[10px] uppercase tracking-[0.12em] transition-colors ${
                selected
                  ? "border-blue-500/60 text-white"
                  : "border-white/10 text-neutral-500 hover:border-white/25 hover:text-neutral-200"
              }`}
            >
              {architecture.label}
            </button>
          );
        })}
      </div>
      <label className="block max-w-[8rem]">
        <span className="font-tele text-[10px] uppercase tracking-[0.12em] text-neutral-500">
          Utilization
        </span>
        <input
          inputMode="decimal"
          value={energy.utilization}
          onChange={(e) => onEnergyChange({ ...energy, utilization: e.target.value })}
          className={inputClass}
        />
      </label>
    </div>
  );
}

function binRange(midpointF: number): string {
  const fmt = (n: number) => {
    const rounded = Math.round(n * 10) / 10;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  };
  return `${fmt(midpointF - 2.5)}–${fmt(midpointF + 2.5)}°F`;
}

function formatGwh(n: number): string {
  if (n >= 100) return Math.round(n).toLocaleString();
  return n.toFixed(1);
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="font-tele text-[10px] uppercase tracking-[0.12em] text-neutral-500">
        {label}
      </div>
      <div className="mt-0.5 font-tele text-sm text-white">{value}</div>
    </div>
  );
}

export default function FacilityEnergy({
  scenario,
  onScenarioChange,
  energy,
  onEnergyChange,
  station,
  climateStatus,
  approximate,
}: {
  scenario: ScenarioDraft;
  onScenarioChange: (next: ScenarioDraft) => void;
  energy: EnergyDraft;
  onEnergyChange: (next: EnergyDraft) => void;
  station: ClimateStation | null;
  climateStatus: ClimateStatus;
  approximate: boolean;
}) {
  const evaluation: EnergyResult | string | null =
    climateStatus === "ready"
      ? evaluateEnergyDraft(scenario, energy, station)
      : null;
  const result = evaluation && typeof evaluation !== "string" ? evaluation : null;
  const pinned = energy.itMw.trim() !== "";

  return (
    <div className="mt-4 border-t border-white/5 pt-3">
      <h4 className="text-xs font-medium text-neutral-200">Facility energy</h4>
      <p className="mt-1 text-[11px] leading-relaxed text-neutral-500">
        {pinned
          ? `IT nameplate is ${energy.itMw.trim()} MW. The target load is what the queue screen uses.`
          : "IT nameplate is the target load. Cooling is an energy balance on the nearest weather station."}
      </p>
      <div className="mt-2">
        <EnergyAssumptions energy={energy} onEnergyChange={onEnergyChange} />
      </div>
      {pinned && (
        <button
          type="button"
          onClick={() => onEnergyChange({ ...energy, itMw: "" })}
          className="mt-2 text-[11px] text-neutral-400 underline decoration-white/20 underline-offset-2 hover:text-white"
        >
          Use the target load as IT nameplate
        </button>
      )}
      {climateStatus === "loading" && (
        <p className="mt-2 text-[11px] text-neutral-500">Loading climate for this site.</p>
      )}
      {climateStatus === "error" && (
        <p className="mt-2 text-[11px] text-amber-200/90">Climate data did not load.</p>
      )}
      {climateStatus === "ready" && evaluation == null && (
        <p className="mt-2 text-[11px] text-neutral-500">
          Enter a target MW to estimate facility energy at this climate.
        </p>
      )}
      {climateStatus === "ready" && typeof evaluation === "string" && (
        <p className="mt-2 text-[11px] text-amber-200/90">{evaluation}</p>
      )}
      {result && station && (
        <>
          <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
            <Stat label="Annual PUE" value={result.annualPue.toFixed(2)} />
            <Stat label="Peak PUE" value={result.peakPue.toFixed(2)} />
            <Stat label="Annual energy" value={`${formatGwh(result.annualGwh)} GWh`} />
            <Stat label="Peak facility" value={`${formatMw(result.peakFacilityMw)} MW`} />
          </div>
          <button
            type="button"
            onClick={() => {
              const typed = energy.itMw.trim() || scenario.targetMw.trim();
              const pin = Number(typed) === result.itMw ? typed : formatMw(result.itMw);
              onEnergyChange({ ...energy, itMw: pin });
              onScenarioChange({
                ...scenario,
                targetMw: formatMw(result.peakFacilityMw),
              });
            }}
            className="mt-3 rounded border border-white/10 px-2.5 py-1 text-[11px] text-neutral-300 transition-colors hover:border-white/25 hover:text-white"
          >
            Use peak as target load
          </button>
          <p className="mt-2 text-[11px] leading-relaxed text-neutral-500">
            {station.name} · {station.yearStart}–{station.yearEnd}. Warmest bin{" "}
            {binRange(result.warmestBinF)}. Peak uses that bin, not an ASHRAE design day.
            Free cooling {Math.round(result.freeCoolingHours).toLocaleString()} hours in the
            average year.
          </p>
          {station.shortRecord && (
            <p className="mt-1 text-[11px] text-amber-200/90">
              This station&apos;s sample is short.
            </p>
          )}
          {approximate && (
            <p className="mt-1 text-[11px] leading-relaxed text-neutral-500">
              Coordinates are approximate, so this station is tied to the plotted point.
            </p>
          )}
          <p className="mt-2 text-[11px] leading-relaxed text-neutral-600">
            Planning estimate from a temperature-bin balance. Not a metered PUE and not a
            load study.
          </p>
        </>
      )}
    </div>
  );
}
