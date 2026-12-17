"use client";

import { useState, type ReactNode } from "react";
import type { ClimateStation } from "@/lib/climate";
import {
  COST_NOTE,
  ELECTRICITY_SOURCE,
  EMISSIONS_SOURCE,
  FEMA_DISCLAIMER,
  FIT_TIGHT,
  QUEUE_FIT_NOTE,
  RAMP_YEARS,
  STATION_WARN_MILES,
  WATER_SOURCE,
  annualCo2Tonnes,
  annualEnergyCostUsd,
  assumptionRows,
  coolingWaterGallons,
  droughtScore,
  emissionFactor,
  gridFit,
  industrialRate,
  interconnectionCostUsd,
  rampSeries,
  stationMiles,
} from "@/lib/decision";
import { tierMeta, type Substation } from "@/lib/data-meta";
import { getExplorerContactEmail } from "@/lib/explorerContact";
import {
  ENERGY_MODEL,
  defaultAssumptionDraft,
  envelope,
  formatSig,
  formatUsd,
  type AssumptionDraft,
  type AssumptionValues,
  type EnergyBand,
  type EnergyDraft,
} from "@/lib/energy";

const inputClass =
  "mt-1 w-full rounded border border-white/10 bg-white/[0.03] px-2 py-1.5 font-tele text-sm text-neutral-100 outline-none transition-colors placeholder:text-neutral-600 hover:border-white/20 focus:border-blue-500/60";

function parseRamp(raw: string | undefined): number | null | "invalid" {
  const text = raw?.trim() ?? "";
  if (text === "") return null;
  if (!/^\d+(\.\d+)?$/.test(text)) return "invalid";
  const n = Number(text);
  if (!Number.isFinite(n) || n < 0 || n > 5000) return "invalid";
  return n;
}

export default function EnergyReport({
  site,
  station,
  flows,
  band,
  assumptions,
  energy,
  onEnergyChange,
  scores,
  diagram,
  children,
  canPrint = false,
}: {
  site: Substation;
  station: ClimateStation | null;
  flows: EnergyBand["base"];
  band: EnergyBand;
  assumptions: AssumptionValues;
  energy: EnergyDraft;
  onEnergyChange: (next: EnergyDraft) => void;
  scores: { site: string; power: string; risk: string; combined: string };
  diagram?: ReactNode;
  children?: ReactNode;
  /** Diligence only. Screening can read the model; it cannot print the brief. */
  canPrint?: boolean;
}) {
  const [assumptionsOpen, setAssumptionsOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const peak = envelope(band.base.peakFacilityMw, band.low.peakFacilityMw, band.high.peakFacilityMw);
  const annual = envelope(band.base.annualGwh, band.low.annualGwh, band.high.annualGwh);
  const adjusted = site.hasActiveQueue && Number.isFinite(site.adjustedMw) ? site.adjustedMw : null;
  const fit = gridFit(peak.base, adjusted, site.hasActiveQueue);
  const fitLabel = fit == null ? "—" : fit === "fits" ? "Fits" : fit === "tight" ? "Tight" : "Exceeds";
  const cost = interconnectionCostUsd(peak.base, site.medianNetworkCostPerKw);
  const tier = tierMeta(site.modelTier);
  const miles = stationMiles(site, station);
  const ramp = parseRamp(energy.rampMw);
  const rampPoints =
    typeof ramp === "number"
      ? rampSeries(flows.itMw, ramp, peak.base, adjusted, RAMP_YEARS)
      : null;
  const water = coolingWaterGallons(flows.architecture, flows.annual.it, assumptions.roomOverhead);
  const drought = droughtScore(site);
  const energyCost = annualEnergyCostUsd(annual.base, site.state);
  const co2 = annualCo2Tonnes(annual.base, site.state);
  const rate = industrialRate(site.state);
  const factor = emissionFactor(site.state);
  const rows = assumptionRows(assumptions, energy.assumptions ?? {});
  const assumptionDefaults = defaultAssumptionDraft(flows.architecture);
  const assumptionEdited = rows.some((row) => {
    const baseline = Number(assumptionDefaults[row.key as keyof typeof assumptionDefaults]);
    const current = Number(row.value);
    return Number.isFinite(baseline) && Number.isFinite(current) && current !== baseline;
  });

  const body = [
    `Substation: ${site.name}`,
    `${site.county} County, ${site.state} · ${site.region}`,
    `IT nameplate: ${formatSig(flows.itMw)} MW`,
    `Peak request estimate: ${formatSig(peak.base)} MW (${formatSig(peak.low)}–${formatSig(peak.high)})`,
    `Grid fit: ${fitLabel}`,
    ENERGY_MODEL.boundary,
  ].join("\n");
  const mailto = `mailto:${getExplorerContactEmail()}?subject=${encodeURIComponent(
    `GridSolve: ${site.name}`
  )}&body=${encodeURIComponent(body)}`;

  return (
    <>
      <div className="no-print">
        <p className="text-[12px] text-neutral-400">
          {station ? `${station.name} · ${station.yearStart}–${station.yearEnd}` : "No climate station"}
          <span className="text-neutral-600"> · </span>
          {miles != null ? `${formatSig(miles)} mi` : "— mi"}
          {station?.shortRecord ? " · short sample" : ""}
          {site.approxLocation ? " · plotted point is approximate" : ""}
        </p>
        {miles != null && miles > STATION_WARN_MILES && (
          <p className="mt-2 text-[12px] text-amber-200">
            {formatSig(miles)} miles away, past 50. The temperature sample may not match this site.
          </p>
        )}

        <dl className="mt-8 grid divide-y divide-white/10 border-y border-white/10 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <Answer
            label="Peak request"
            value={`${formatSig(peak.base)} MW`}
            note={`${formatSig(peak.low)}–${formatSig(peak.high)} MW`}
          />
          <Answer
            label="Grid fit"
            value={fitLabel}
            note={`Adjusted queue ${formatSig(adjusted)} MW`}
          />
          <Answer
            label="Connection cost"
            value={formatUsd(cost)}
            note={`${tier.label} · concordance ${formatSig(site.regionConcordance)}`}
          />
        </dl>
        <p className="mt-3 max-w-3xl text-[12px] leading-relaxed text-neutral-400">
          Estimates. Tight is a request at least {Math.round(FIT_TIGHT * 100)}% of the adjusted queue.{" "}
          {QUEUE_FIT_NOTE} {COST_NOTE}
        </p>

        <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
          <Quiet label="Annual energy" value={`${formatSig(annual.base)} GWh`} note={`${formatSig(annual.low)}–${formatSig(annual.high)}`} />
          <Quiet label="Annual PUE" value={formatSig(flows.annualPue)} note="Facility ÷ IT" />
          <Quiet label="Peak PUE" value={formatSig(flows.peakPue)} note="Peak ÷ nameplate" />
          <Quiet label="Site score" value={scores.site} note={`Power ${scores.power} · risk ${scores.risk}`} />
        </dl>

        {diagram}

        <section className="mt-10 border border-white/15 px-4 py-4 sm:px-5">
          <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
            <div className="min-w-0">
              <h2 className="text-sm font-medium text-white">
                Assumptions
                {assumptionEdited ? <span className="ml-2 font-tele text-[12px] font-normal text-blue-300">Edited</span> : null}
              </h2>
              <p className="mt-1 max-w-xl text-[12px] leading-relaxed text-neutral-300">
                These set the {formatSig(peak.low)}–{formatSig(peak.high)} MW range and the chart below. Change them to match your plant.
              </p>
            </div>
            <button
              type="button"
              aria-expanded={assumptionsOpen}
              onClick={() => setAssumptionsOpen((open) => !open)}
              className="rounded border border-blue-500/70 px-3 py-1.5 text-[12px] text-white hover:bg-blue-500/10"
            >
              {assumptionsOpen ? "Hide assumptions" : "Edit assumptions"}
            </button>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 lg:grid-cols-6">
            {rows.map((row) => {
              const baseline = Number(assumptionDefaults[row.key as keyof typeof assumptionDefaults]);
              const current = Number(row.value);
              const edited = Number.isFinite(baseline) && Number.isFinite(current) && current !== baseline;
              const shown = row.unit === "°F" ? `${row.value}°F` : row.value;
              return (
                <div key={row.key} className="min-w-0">
                  <dt className="truncate text-[11px] text-neutral-400">{ASSUMPTION_SHORT[row.key] ?? row.label}</dt>
                  <dd className={`mt-0.5 font-tele text-[13px] tabular-nums ${edited ? "text-blue-200" : "text-neutral-100"}`}>
                    {shown}
                  </dd>
                </div>
              );
            })}
          </dl>
          {assumptionsOpen && (
            <div className="mt-5 border-t border-white/10 pt-4">
              <p className="max-w-2xl text-[12px] leading-relaxed text-neutral-400">
                Low and high shift cooling efficiency and the loss fractions around these values.
                The IT nameplate stays put. {ENERGY_MODEL.temperature}
              </p>
              <ul className="mt-4 space-y-4">
                {rows.map((row) => (
                  <li key={row.key} className="grid gap-2 border-t border-white/5 pt-3 sm:grid-cols-[14rem_8rem_1fr] sm:items-start">
                    <label className="text-[13px] text-neutral-200" htmlFor={`assume-${row.key}`}>
                      {row.label}
                      <span className="mt-0.5 block text-[11px] text-neutral-400">{row.unit}</span>
                    </label>
                    <input
                      id={`assume-${row.key}`}
                      inputMode="decimal"
                      value={row.value}
                      onChange={(event) =>
                        onEnergyChange({
                          ...energy,
                          assumptions: {
                            ...(energy.assumptions ?? {}),
                            [row.key]: event.target.value,
                          } as AssumptionDraft,
                        })
                      }
                      className={inputClass}
                    />
                    <p className="text-[11px] leading-relaxed text-neutral-400">
                      {row.source} Allowed {row.min} to {row.max}.
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {children}

        <section className="mt-10 border-t border-white/10">
          <button
            type="button"
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen((open) => !open)}
            className="flex w-full items-center justify-between gap-4 py-4 text-left"
          >
            <span>
              <span className="block text-sm font-medium text-white">Build-out and operating cost</span>
              <span className="mt-1 block font-tele text-[12px] tabular-nums text-neutral-400">
                Water {water == null ? "—" : water === 0 ? "0" : formatSig(water)} gal/yr
                <span className="text-neutral-600"> · </span>
                Bill {formatUsd(energyCost)}
                <span className="text-neutral-600"> · </span>
                {co2 == null ? "—" : `${formatSig(co2)} t`} CO2
              </span>
            </span>
            <span className="shrink-0 text-[12px] text-neutral-400">{moreOpen ? "Hide" : "Show"}</span>
          </button>
          {moreOpen && (
            <div className="pb-6">
              <div className="grid gap-8 lg:grid-cols-[16rem_minmax(0,1fr)] lg:items-start">
                <label className="block">
                  <span className="text-[12px] text-neutral-300">IT megawatts added each year</span>
                  <input
                    inputMode="decimal"
                    value={energy.rampMw ?? ""}
                    placeholder="—"
                    onChange={(event) => onEnergyChange({ ...energy, rampMw: event.target.value })}
                    className={inputClass}
                  />
                  {ramp === "invalid" && (
                    <span className="mt-2 block text-[12px] text-amber-200">Enter 0 to 5,000.</span>
                  )}
                </label>
                <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
                  <Quiet label="Cooling water" value={water == null ? "—" : water === 0 ? "0 gal/yr" : `${formatSig(water)} gal/yr`} note={flows.architecture === "water" ? "Tower evaporation" : "Dry rejection"} />
                  <Quiet label="Drought" value={drought == null ? "—" : formatSig(drought)} note="FEMA, higher is worse" />
                  <Quiet label="Energy bill" value={formatUsd(energyCost)} note={rate == null ? "No state rate" : `${formatSig(rate)} $/kWh`} />
                  <Quiet label="CO2" value={co2 == null ? "—" : `${formatSig(co2)} t`} note={factor == null ? "No state factor" : `${formatSig(factor)} lb/MWh`} />
                </dl>
              </div>
              {rampPoints && <RampChart points={rampPoints} />}
              {ramp == null && <p className="mt-4 text-[12px] text-neutral-500">Add megawatts per year to draw the ramp.</p>}
              <p className="mt-4 max-w-3xl text-[11px] leading-relaxed text-neutral-500">
                {WATER_SOURCE} {FEMA_DISCLAIMER}
              </p>
              <p className="mt-2 max-w-3xl text-[11px] leading-relaxed text-neutral-500">{ELECTRICITY_SOURCE}</p>
              <p className="mt-1 max-w-3xl text-[11px] leading-relaxed text-neutral-500">{EMISSIONS_SOURCE}</p>
            </div>
          )}
        </section>

        <div className="mt-10 flex flex-wrap items-center gap-4 border-t border-white/10 py-4">
          {canPrint ? (
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded border border-white/10 px-2.5 py-1 text-[11px] text-neutral-200 hover:border-white/25 hover:text-white"
          >
            Print site brief
          </button>
          ) : (
          <a
            href="/pricing"
            className="rounded border border-white/10 px-2.5 py-1 text-[11px] text-neutral-500 hover:border-white/25 hover:text-white"
          >
            Print · diligence
          </a>
          )}
          <button
            type="button"
            onClick={() => {
              const href = window.location.href;
              void navigator.clipboard?.writeText(href).then(
                () => setCopied(true),
                () => setCopied(false)
              );
            }}
            className="rounded border border-white/10 px-2.5 py-1 text-[11px] text-neutral-200 hover:border-white/25 hover:text-white"
          >
            {copied ? "Link copied" : "Copy link"}
          </button>
          <a
            href={mailto}
            className="text-[11px] text-neutral-200 underline decoration-white/20 underline-offset-2 hover:text-white"
          >
            Discuss this site
          </a>
        </div>
        <p className="max-w-2xl pb-2 text-[12px] leading-relaxed text-neutral-500">
          {ENERGY_MODEL.boundary} This page address keeps the load, plant, ramp, and any assumption you changed.
        </p>
      </div>

      {canPrint && <article className="print-report bg-white p-8 text-black">
        <p className="text-xs uppercase tracking-wide">GridSolve site brief · estimate</p>
        <h1 className="mt-2 text-2xl font-bold">{site.name}</h1>
        <p className="text-sm">
          {site.county} County, {site.state} · {site.region}
        </p>
        <p className="mt-2 text-sm">
          Site score {scores.site}. Power {scores.power}. Risk {scores.risk}. Combined {scores.combined}.
        </p>
        <p className="mt-4 text-sm">
          IT nameplate {formatSig(flows.itMw)} MW. Plant {flows.architecture}. Utilization{" "}
          {formatSig(flows.utilization)}.
        </p>
        <p className="mt-2 text-sm">
          Peak request {formatSig(peak.base)} MW (low {formatSig(peak.low)}, high {formatSig(peak.high)}).
          Annual energy {formatSig(annual.base)} GWh (low {formatSig(annual.low)}, high {formatSig(annual.high)}).
          Annual PUE {formatSig(flows.annualPue)}. Peak PUE {formatSig(flows.peakPue)}.
        </p>
        <p className="mt-2 text-sm">
          Grid fit {fitLabel}. Adjusted queue {formatSig(adjusted)} MW. {QUEUE_FIT_NOTE}
        </p>
        <p className="mt-2 text-sm">
          Interconnection cost {formatUsd(cost)}. {COST_NOTE} {tier.label} model. Region concordance{" "}
          {formatSig(site.regionConcordance)}.
        </p>
        <p className="mt-2 text-sm">
          Weather station {station ? station.name : "—"}. {miles != null ? `${formatSig(miles)} mi` : "— mi"}.
          {miles != null && miles > STATION_WARN_MILES ? " Over 50 miles." : ""}
        </p>
        <p className="mt-2 text-sm">
          Cooling water {water == null ? "—" : water === 0 ? "0 gal/yr" : `${formatSig(water)} gal/yr`}.
          Drought {drought == null ? "—" : formatSig(drought)}. Annual energy cost {formatUsd(energyCost)}.
          CO2 {co2 == null ? "—" : `${formatSig(co2)} t`}.
        </p>
        <p className="mt-4 text-sm">{ENERGY_MODEL.boundary}</p>
        <p className="mt-2 text-sm">{FEMA_DISCLAIMER}</p>
        <p className="mt-2 text-xs">{ELECTRICITY_SOURCE}</p>
        <p className="mt-1 text-xs">{EMISSIONS_SOURCE}</p>
      </article>}
    </>
  );
}

const ASSUMPTION_SHORT: Record<string, string> = {
  roomOverhead: "Overhead",
  electricalLoss: "UPS loss",
  transportFree: "Economizer fans",
  transportMechanical: "Compressor fans",
  secondLawEfficiency: "Efficiency",
  copMin: "COP min",
  copMax: "COP max",
  freeCoolingApproachF: "Approach",
  freeCoolingSetpointF: "Setpoint",
  evaporatorF: "Evaporator",
  condenserApproachF: "Condenser",
};

function Answer({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="py-5 sm:px-6 sm:first:pl-0 sm:last:pr-0">
      <dt className="text-[12px] text-neutral-400">{label}</dt>
      <dd className="mt-1.5 font-tele text-2xl tracking-tight text-white tabular-nums">{value}</dd>
      <dd className="mt-1.5 text-[12px] text-neutral-500">{note}</dd>
    </div>
  );
}

function Quiet({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[12px] text-neutral-500">{label}</dt>
      <dd className="mt-1 font-tele text-sm text-neutral-100 tabular-nums">{value}</dd>
      <dd className="mt-1 text-[12px] text-neutral-400">{note}</dd>
    </div>
  );
}

function RampChart({
  points,
}: {
  points: { year: number; inServiceMw: number; availableMw: number | null }[];
}) {
  const width = 720;
  const height = 220;
  const padL = 72;
  const padR = 16;
  const padT = 16;
  const padB = 36;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const maxMw = Math.max(
    ...points.map((point) => point.inServiceMw),
    ...points.map((point) => point.availableMw ?? 0),
    1
  );
  const xOf = (index: number) =>
    padL + (points.length === 1 ? plotW / 2 : (index / (points.length - 1)) * plotW);
  const yOf = (mw: number) => padT + plotH - (mw / maxMw) * plotH;
  const inService = points.map((point, index) => `${index === 0 ? "M" : "L"} ${xOf(index)} ${yOf(point.inServiceMw)}`).join(" ");
  const available = points[0]?.availableMw;
  return (
    <div className="mt-3">
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full min-w-[280px]" role="img" aria-label="In-service megawatts against adjusted queue megawatts by year">
      <text x={16} y={padT + plotH / 2} fill="#b7bcc8" fontFamily="var(--font-mono), ui-monospace, monospace" fontSize="11" textAnchor="middle" transform={`rotate(-90 16 ${padT + plotH / 2})`}>
        Power (MW)
      </text>
      <text x={padL + plotW / 2} y={height - 6} fill="#b7bcc8" fontFamily="var(--font-mono), ui-monospace, monospace" fontSize="11" textAnchor="middle">
        Year
      </text>
      <text x={padL - 6} y={padT + 8} fill="#b7bcc8" fontFamily="var(--font-mono), ui-monospace, monospace" fontSize="11" textAnchor="end">
        {formatSig(maxMw)}
      </text>
      <text x={padL - 6} y={padT + plotH} fill="#b7bcc8" fontFamily="var(--font-mono), ui-monospace, monospace" fontSize="11" textAnchor="end">
        0
      </text>
      {available != null && (
        <line x1={padL} y1={yOf(available)} x2={width - padR} y2={yOf(available)} stroke="#9aa3b5" strokeDasharray="4 4" />
      )}
      <path d={inService} fill="none" stroke="#3d7bff" strokeWidth="2" />
      {points.map((point, index) => (
        <g key={point.year}>
          <circle cx={xOf(index)} cy={yOf(point.inServiceMw)} r="3" fill="#3d7bff" />
          <text x={xOf(index)} y={height - 20} fill="#b7bcc8" fontFamily="var(--font-mono), ui-monospace, monospace" fontSize="11" textAnchor="middle">
            {point.year}
          </text>
        </g>
      ))}
    </svg>
    <p className="mt-1 text-[11px] text-neutral-400">
      Blue is in service, {formatSig(points[0]?.inServiceMw)}–{formatSig(points[points.length - 1]?.inServiceMw)} MW.
      Gray is the adjusted queue, {formatSig(available)} MW.
    </p>
    </div>
  );
}
