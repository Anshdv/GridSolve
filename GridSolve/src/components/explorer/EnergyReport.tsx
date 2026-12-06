"use client";

import { useState } from "react";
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
  RANGE_SHIFT,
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
}: {
  site: Substation;
  station: ClimateStation | null;
  flows: EnergyBand["base"];
  band: EnergyBand;
  assumptions: AssumptionValues;
  energy: EnergyDraft;
  onEnergyChange: (next: EnergyDraft) => void;
  scores: { site: string; power: string; risk: string; combined: string };
}) {
  const [assumptionsOpen, setAssumptionsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const peak = envelope(band.base.peakFacilityMw, band.low.peakFacilityMw, band.high.peakFacilityMw);
  const annual = envelope(band.base.annualGwh, band.low.annualGwh, band.high.annualGwh);
  const adjusted = site.hasActiveQueue && Number.isFinite(site.adjustedMw) ? site.adjustedMw : null;
  const fit = gridFit(peak.base, adjusted, site.hasActiveQueue);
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

  const body = [
    `Substation: ${site.name}`,
    `${site.county} County, ${site.state} · ${site.region}`,
    `IT nameplate: ${formatSig(flows.itMw)} MW`,
    `Peak request estimate: ${formatSig(peak.base)} MW (${formatSig(peak.low)}–${formatSig(peak.high)})`,
    `Grid fit: ${fit ?? "—"}`,
    ENERGY_MODEL.boundary,
  ].join("\n");
  const mailto = `mailto:${getExplorerContactEmail()}?subject=${encodeURIComponent(
    `GridSolve: ${site.name}`
  )}&body=${encodeURIComponent(body)}`;

  return (
    <>
      <div className="no-print">
        <p className="text-[11px] leading-relaxed text-neutral-300">
          {station
            ? `${station.name}, ${station.yearStart}–${station.yearEnd}`
            : "No climate station"}
          {miles != null ? ` · ${formatSig(miles)} mi` : " · — mi"}
          {station?.shortRecord ? " · short sample" : ""}
          {site.approxLocation ? " · distance uses the plotted point, which is approximate" : ""}
        </p>
        {miles != null && miles > STATION_WARN_MILES && (
          <p className="mt-1 text-[11px] leading-relaxed text-amber-200">
            This station is {formatSig(miles)} miles from the substation, past 50 miles. The
            temperature sample may not match the site.
          </p>
        )}

        <section className="mt-6 border-t border-white/10 pt-4">
          <h2 className="text-sm font-medium text-white">How much to request</h2>
          <dl className="mt-3 grid gap-x-8 gap-y-5 sm:grid-cols-3">
            <div>
              <dt className="text-[11px] text-neutral-300">Peak request, estimate</dt>
              <dd className="mt-1 font-tele text-lg text-white tabular-nums">
                {formatSig(peak.base)} MW
              </dd>
              <dd className="mt-1 text-[11px] leading-relaxed text-neutral-400">
                Low {formatSig(peak.low)} MW · high {formatSig(peak.high)} MW. The base case uses
                the assumptions below.
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-neutral-300">Grid fit, estimate</dt>
              <dd className="mt-1 font-tele text-lg text-white">{fit ?? "—"}</dd>
              <dd className="mt-1 text-[11px] leading-relaxed text-neutral-400">
                Adjusted queue {formatSig(adjusted)} MW. Tight means the request is at least{" "}
                {Math.round(FIT_TIGHT * 100)}% of that figure and not over it. {QUEUE_FIT_NOTE}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-neutral-300">Interconnection cost, estimate</dt>
              <dd className="mt-1 font-tele text-lg text-white tabular-nums">{formatUsd(cost)}</dd>
              <dd className="mt-1 text-[11px] leading-relaxed text-neutral-400">
                {COST_NOTE} Peak MW × 1,000 × {formatSig(site.medianNetworkCostPerKw)} $/kW.
              </dd>
              <dd className="mt-1 text-[11px] text-neutral-400">
                {tier.label} model · region concordance {formatSig(site.regionConcordance)}
              </dd>
            </div>
          </dl>
          <dl className="mt-5 grid gap-x-8 gap-y-3 border-t border-white/5 pt-4 sm:grid-cols-2 lg:grid-cols-4">
            <Fact label="Annual energy, estimate" value={`${formatSig(annual.base)} GWh`} detail={`Low ${formatSig(annual.low)} · high ${formatSig(annual.high)} GWh`} />
            <Fact label="Annual PUE, estimate" value={formatSig(flows.annualPue)} detail="Annual facility energy ÷ annual IT energy." />
            <Fact label="Peak PUE, estimate" value={formatSig(flows.peakPue)} detail="Peak facility MW ÷ IT nameplate." />
            <Fact
              label="Scores, relative"
              value={scores.site}
              detail={`Power ${scores.power} · risk ${scores.risk} · combined ${scores.combined}`}
            />
          </dl>
        </section>

        <section className="mt-8 border-t border-white/10 pt-4">
          <h2 className="text-sm font-medium text-white">Phased ramp</h2>
          <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-neutral-300">
            IT megawatts added each year after the nameplate. The line is the peak request that
            nameplate would make. The flat line is the adjusted queue.
          </p>
          <label className="mt-3 block max-w-[12rem]">
            <span className="font-tele text-[10px] uppercase tracking-[0.12em] text-neutral-400">
              MW added per year
            </span>
            <input
              inputMode="decimal"
              value={energy.rampMw ?? ""}
              placeholder="—"
              onChange={(event) => onEnergyChange({ ...energy, rampMw: event.target.value })}
              className={inputClass}
            />
          </label>
          {ramp === "invalid" && (
            <p className="mt-2 text-[11px] text-amber-200">Enter 0 to 5,000 MW per year.</p>
          )}
          {ramp == null && <p className="mt-3 text-[11px] text-neutral-400">—</p>}
          {rampPoints && <RampChart points={rampPoints} />}
        </section>

        <section className="mt-8 border-t border-white/10 pt-4">
          <h2 className="text-sm font-medium text-white">Water, power bill, and CO2</h2>
          <dl className="mt-3 grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
            <Fact
              label="Cooling water, estimate"
              value={water == null ? "—" : water === 0 ? "0 gal/yr" : `${formatSig(water)} gal/yr`}
              detail={WATER_SOURCE}
            />
            <Fact
              label="Drought, FEMA"
              value={drought == null ? "—" : formatSig(drought)}
              detail="County score, 0–100, higher is worse. Same score for every substation in the county."
            />
            <Fact
              label="Annual energy cost, estimate"
              value={formatUsd(energyCost)}
              detail={
                rate == null
                  ? "No industrial rate for this state."
                  : `${formatSig(rate)} $/kWh industrial, ${site.state}. ${ELECTRICITY_SOURCE}`
              }
            />
            <Fact
              label="Annual CO2, estimate"
              value={co2 == null ? "—" : `${formatSig(co2)} t`}
              detail={
                factor == null
                  ? "No grid factor for this state."
                  : `${formatSig(factor)} lb CO2/MWh, state output. ${EMISSIONS_SOURCE}`
              }
            />
          </dl>
          <p className="mt-3 text-[11px] leading-relaxed text-neutral-400">{FEMA_DISCLAIMER}</p>
        </section>

        <section className="mt-8 border-t border-white/10 pt-1">
          <button
            type="button"
            aria-expanded={assumptionsOpen}
            onClick={() => setAssumptionsOpen((open) => !open)}
            className="flex w-full items-center justify-between gap-3 py-3 text-left"
          >
            <h2 className="text-sm font-medium text-white">Assumptions</h2>
            <span className="font-tele text-[11px] text-neutral-400">{assumptionsOpen ? "Hide" : "Edit"}</span>
          </button>
          {assumptionsOpen && (
            <div className="pb-2">
              <p className="max-w-2xl text-[11px] leading-relaxed text-neutral-300">
                Low and high move room overhead by {RANGE_SHIFT.low.roomOverhead} / +
                {RANGE_SHIFT.high.roomOverhead}, electrical loss by {RANGE_SHIFT.low.electricalLoss} / +
                {RANGE_SHIFT.high.electricalLoss}, economizer transport by {RANGE_SHIFT.low.transportFree} / +
                {RANGE_SHIFT.high.transportFree}, mechanical transport by {RANGE_SHIFT.low.transportMechanical} / +
                {RANGE_SHIFT.high.transportMechanical}, and second-law efficiency by +
                {RANGE_SHIFT.low.secondLawEfficiency} / {RANGE_SHIFT.high.secondLawEfficiency}. IT nameplate
                does not move. Climate is NOAA ISD-Lite hourly temperature, precomputed into 5°F bins.{" "}
                {ENERGY_MODEL.temperature}
              </p>
              <ul className="mt-4 space-y-4">
                {rows.map((row) => (
                  <li key={row.key} className="grid gap-2 border-t border-white/5 pt-3 sm:grid-cols-[14rem_8rem_1fr] sm:items-start">
                    <label className="text-[13px] text-neutral-200" htmlFor={`assume-${row.key}`}>
                      {row.label}
                      <span className="mt-0.5 block text-[11px] text-neutral-500">{row.unit}</span>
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

        <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-white/10 pt-4">
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded border border-white/10 px-2.5 py-1 text-[11px] text-neutral-200 hover:border-white/25 hover:text-white"
          >
            Print site brief
          </button>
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
        <p className="mt-4 max-w-2xl text-[11px] leading-relaxed text-neutral-400">
          {ENERGY_MODEL.boundary} The address of this page is the shareable screen: it carries the
          IT load, plant, utilization, ramp, and any assumption you changed.
        </p>
      </div>

      <article className="print-report bg-white p-8 text-black">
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
          Grid fit {fit ?? "—"}. Adjusted queue {formatSig(adjusted)} MW. {QUEUE_FIT_NOTE}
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
      </article>
    </>
  );
}

function Fact({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-neutral-300">{label}</dt>
      <dd className="mt-1 font-tele text-sm text-white tabular-nums">{value}</dd>
      <dd className="mt-1 text-[11px] leading-relaxed text-neutral-400">{detail}</dd>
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
