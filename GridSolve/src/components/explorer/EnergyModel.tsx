"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import SiteNav from "@/components/SiteNav";
import { stationForSubstation, loadClimate, type ClimateStation } from "@/lib/climate";
import { loadSubstations } from "@/lib/data-load";
import type { Substation } from "@/lib/data-meta";
import {
  ARCHITECTURES,
  ENERGY_MODEL,
  DEFAULT_ENERGY,
  energyFromSearch,
  explorerSitePath,
  evaluateFlowsDraft,
  formatMw,
  writeEnergySearch,
  type EnergyDraft,
  type EnergyFlows,
  type FlowShares,
} from "@/lib/energy";
import {
  EMPTY_SCENARIO,
  scenarioFromSearch,
  writeScenarioSearch,
  type ScenarioDraft,
} from "@/lib/scenario";
import { EnergyAssumptions, type ClimateStatus } from "./FacilityEnergy";

const inputClass =
  "mt-1 w-full rounded border border-white/10 bg-white/[0.03] px-2 py-1.5 font-tele text-sm text-neutral-100 outline-none transition-colors placeholder:text-neutral-600 hover:border-white/20 focus:border-blue-500/60";

type FlowKey = "it" | "cooling" | "transport" | "loss";

const STREAMS: { key: FlowKey; label: string; fill: string }[] = [
  { key: "it", label: "IT equipment", fill: "#3d7bff" },
  { key: "cooling", label: "Cooling plant", fill: "#8eb6ff" },
  { key: "transport", label: "Fans and pumps", fill: "#9aa3b5" },
  { key: "loss", label: "UPS and distribution", fill: "#f0a63a" },
];

const STACK_H = 256;

function formatAmount(n: number, unit: "MW" | "GWh"): string {
  if (unit === "MW") return `${formatMw(n)} MW`;
  const rounded = n >= 100 ? Math.round(n) : Math.round(n * 10) / 10;
  const text = Number.isInteger(rounded)
    ? rounded.toLocaleString()
    : rounded.toFixed(1);
  return `${text} GWh`;
}

function percent(part: number, total: number): string {
  if (total <= 0) return "0%";
  return `${Math.round((part / total) * 100)}%`;
}

function ribbonPath(y1: number, h1: number, y2: number, width: number): string {
  const a = Math.max(h1, 1.5) / 2;
  const b = Math.min(Math.max(h1, 1.5), 36) / 2;
  const c = width * 0.55;
  return [
    `M 0 ${y1 - a}`,
    `C ${c} ${y1 - a}, ${width - c} ${y2 - b}, ${width} ${y2 - b}`,
    `L ${width} ${y2 + b}`,
    `C ${width - c} ${y2 + b}, ${c} ${y1 + a}, 0 ${y1 + a}`,
    "Z",
  ].join(" ");
}

function EnergyFlowDiagram({
  shares,
  unit,
  notes,
}: {
  shares: FlowShares;
  unit: "MW" | "GWh";
  notes: Record<FlowKey, string>;
}) {
  const total = shares.total;
  const rows = STREAMS.map((stream) => ({
    ...stream,
    value: shares[stream.key],
    note: notes[stream.key],
  }));
  const positive = rows.filter((row) => row.value > 0);
  const gap = positive.length > 1 ? 3 : 0;
  const usable = STACK_H - gap * Math.max(0, positive.length - 1);
  let cursor = 0;
  const segments = positive.map((row) => {
    const h = total > 0 ? (row.value / total) * usable : 0;
    const mid = cursor + h / 2;
    const segment = { ...row, h, mid };
    cursor += h + gap;
    return segment;
  });

  return (
    <figure className="energy-flow-in">
      <figcaption className="text-sm text-neutral-200 md:sr-only">
        {formatAmount(total, unit)} drawn from this substation
      </figcaption>
      <div className="mt-3 flex gap-3 md:mt-0 md:gap-0">
        <div className="hidden shrink-0 items-center gap-3 md:flex">
          <div className="w-[7.5rem]">
            <div className="text-sm font-medium text-white">Substation</div>
            <div className="mt-1 font-tele text-xs leading-relaxed text-neutral-300">
              {formatAmount(total, unit)}
            </div>
          </div>
          <div className="flex h-64 w-3 flex-col" aria-hidden>
            {segments.map((segment, index) => (
              <div
                key={segment.key}
                style={{
                  height: segment.h,
                  marginBottom: index < segments.length - 1 ? gap : 0,
                  backgroundColor: segment.fill,
                }}
              />
            ))}
          </div>
        </div>
        <svg
          viewBox={`0 0 96 ${STACK_H}`}
          className="hidden h-64 w-24 shrink-0 md:block"
          aria-hidden
        >
          {segments.map((segment) => {
            const index = rows.findIndex((row) => row.key === segment.key);
            const y2 = index * 64 + 32;
            return (
              <path
                key={segment.key}
                d={ribbonPath(segment.mid, segment.h, y2, 96)}
                fill={segment.fill}
                opacity={0.9}
              />
            );
          })}
        </svg>
        <ol className="flex min-w-0 flex-1 flex-col md:h-64">
          {rows.map((row) => (
            <li
              key={row.key}
              className="flex flex-col justify-center border-b border-white/10 py-3 md:h-16 md:border-white/5 md:py-0"
            >
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-sm text-white">{row.label}</span>
                <span className="font-tele text-sm tabular-nums text-white">
                  {formatAmount(row.value, unit)}
                </span>
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-3">
                <span className="text-[11px] leading-relaxed text-neutral-300">
                  {row.note}
                </span>
                <span className="shrink-0 font-tele text-[11px] tabular-nums text-neutral-300">
                  {percent(row.value, total)}
                </span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10 md:hidden">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: total > 0 ? `${(row.value / total) * 100}%` : "0%",
                    backgroundColor: row.fill,
                  }}
                />
              </div>
            </li>
          ))}
        </ol>
      </div>
    </figure>
  );
}

export default function EnergyModel() {
  const [ready, setReady] = useState(false);
  const [siteId, setSiteId] = useState<string | null>(null);
  const [scenario, setScenario] = useState<ScenarioDraft>(EMPTY_SCENARIO);
  const [energy, setEnergy] = useState<EnergyDraft>(DEFAULT_ENERGY);
  const [view, setView] = useState<"annual" | "peak">("annual");
  const [itBuffer, setItBuffer] = useState<string | null>(null);
  const [substations, setSubstations] = useState<Substation[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [station, setStation] = useState<ClimateStation | null>(null);
  const [climateStatus, setClimateStatus] = useState<ClimateStatus>("loading");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setSiteId(params.get("site"));
    setScenario(scenarioFromSearch(params));
    setEnergy(energyFromSearch(params));
    setView(params.get("flow") === "peak" ? "peak" : "annual");
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const url = new URL(window.location.href);
    if (siteId) url.searchParams.set("site", siteId);
    else url.searchParams.delete("site");
    writeScenarioSearch(url, scenario);
    writeEnergySearch(url, energy);
    if (view === "peak") url.searchParams.set("flow", "peak");
    else url.searchParams.delete("flow");
    const next = `${url.pathname}${url.search}${url.hash}`;
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (next !== current) window.history.replaceState(null, "", next);
  }, [ready, siteId, scenario, energy, view]);

  useEffect(() => {
    let cancelled = false;
    loadSubstations()
      .then((rows) => {
        if (!cancelled) setSubstations(rows);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "The catalog did not load.");
        }
      });
    loadClimate()
      .then((catalog) => {
        if (cancelled) return;
        setStation(siteId ? stationForSubstation(catalog, siteId) : null);
        setClimateStatus("ready");
      })
      .catch(() => {
        if (!cancelled) setClimateStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [siteId]);

  const site = substations?.find((row) => row.id === siteId) ?? null;
  const itField =
    itBuffer ??
    (energy.itMw.trim() !== "" ? energy.itMw : scenario.targetMw);
  const evaluation =
    climateStatus === "ready" ? evaluateFlowsDraft(scenario, energy, station) : null;
  const flows: EnergyFlows | null =
    evaluation && typeof evaluation !== "string" ? evaluation : null;
  const message = typeof evaluation === "string" ? evaluation : null;
  const backHref = siteId
    ? explorerSitePath(siteId, scenario, energy)
    : "/explorer";
  const unit = view === "peak" ? "MW" : "GWh";
  const shares = flows ? (view === "peak" ? flows.peak : flows.annual) : null;
  const pinned = energy.itMw.trim() !== "";

  const notes: Record<FlowKey, string> = {
    it: view === "peak" ? "Nameplate compute" : "At the chosen utilization",
    cooling: flows
      ? view === "peak"
        ? flows.peakFreeCooling
          ? "Compressor off"
          : `COP ${flows.peakCop?.toFixed(2)}`
        : `Off ${Math.round(flows.freeCoolingHours).toLocaleString()} hours`
      : "Removes IT heat",
    transport: "Air or water movement",
    loss: "Does not reach the IT load",
  };

  return (
    <main className="energy-page min-h-dvh bg-[#0a0a0b] text-neutral-200">
      <SiteNav variant="explorer" />
      <div className="mx-auto max-w-5xl px-5 py-6 md:px-8 md:py-8">
        <Link
          href={backHref}
          className="text-[11px] text-neutral-300 underline decoration-white/20 underline-offset-2 hover:text-white"
        >
          Back to the substation
        </Link>

        {!ready || (siteId && !substations && !loadError) ? (
          <p className="mt-8 text-sm text-neutral-300">Loading this substation.</p>
        ) : loadError ? (
          <p className="mt-8 text-sm text-amber-200">{loadError}</p>
        ) : !siteId || !site ? (
          <div className="mt-8 max-w-lg">
            <h1 className="text-xl font-semibold tracking-tight text-white">Energy model</h1>
            <p className="mt-3 text-sm leading-relaxed text-neutral-300">
              {siteId
                ? "This substation is not in the catalog."
                : "Open a substation in the explorer, then Energy, to see where its power would go."}
            </p>
          </div>
        ) : (
          <>
            <h1 className="mt-4 text-xl font-semibold tracking-tight text-white md:text-2xl">
              {site.name}
            </h1>
            <p className="mt-1 text-sm text-neutral-300">
              {site.county} County, {site.state} · {site.region}
            </p>

            <div className="mt-8 grid items-start gap-10 lg:grid-cols-[16rem_minmax(0,1fr)]">
              <form
                className="space-y-4"
                onSubmit={(event) => event.preventDefault()}
              >
                <label className="block">
                  <span className="font-tele text-[10px] uppercase tracking-[0.12em] text-neutral-400">
                    IT nameplate, MW
                  </span>
                  <input
                    inputMode="decimal"
                    value={itField}
                    placeholder={scenario.targetMw.trim() || "0"}
                    onFocus={() =>
                      setItBuffer(
                        energy.itMw.trim() !== "" ? energy.itMw : scenario.targetMw
                      )
                    }
                    onBlur={(event) => {
                      const next = event.currentTarget.value;
                      if (next.trim() === scenario.targetMw.trim()) {
                        setEnergy({ ...energy, itMw: "" });
                      }
                      setItBuffer(null);
                    }}
                    onChange={(event) => {
                      setItBuffer(event.target.value);
                      setEnergy({ ...energy, itMw: event.target.value });
                    }}
                    className={inputClass}
                  />
                </label>
                <EnergyAssumptions energy={energy} onEnergyChange={setEnergy} />
                <p className="text-[11px] leading-relaxed text-neutral-300">
                  {ARCHITECTURES[energy.architecture].detail} Utilization scales the
                  year’s energy. It does not change the peak.
                </p>
                <div className="flex flex-wrap gap-1" role="group" aria-label="What the diagram shows">
                  {(
                    [
                      ["annual", "Annual energy"],
                      ["peak", "Peak demand"],
                    ] as const
                  ).map(([id, label]) => {
                    const selected = view === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setView(id)}
                        className={`rounded border px-2 py-1 text-[11px] transition-colors ${
                          selected
                            ? "border-blue-500/60 text-white"
                            : "border-white/10 text-neutral-400 hover:border-white/25 hover:text-neutral-100"
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] leading-relaxed text-neutral-300">
                  Queue target{" "}
                  {scenario.targetMw.trim()
                    ? `${scenario.targetMw.trim()} MW`
                    : "is not set"}
                  .
                </p>
                {pinned && (
                  <button
                    type="button"
                    onClick={() => setEnergy({ ...energy, itMw: "" })}
                    className="block text-left text-[11px] text-neutral-300 underline decoration-white/20 underline-offset-2 hover:text-white"
                  >
                    Use the target load as IT nameplate
                  </button>
                )}
                <button
                  type="button"
                  disabled={!flows}
                  onClick={() => {
                    if (!flows) return;
                    const typed = energy.itMw.trim() || scenario.targetMw.trim();
                    const pin =
                      Number(typed) === flows.itMw ? typed : formatMw(flows.itMw);
                    setEnergy({ ...energy, itMw: pin });
                    setScenario({
                      ...scenario,
                      targetMw: formatMw(flows.peakFacilityMw),
                    });
                  }}
                  className="rounded border border-white/10 px-2.5 py-1 text-[11px] text-neutral-200 transition-colors hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Use peak as target load
                </button>
              </form>

              <div>
                {climateStatus === "loading" && (
                  <p className="text-sm text-neutral-300">Loading climate for this site.</p>
                )}
                {climateStatus === "error" && (
                  <p className="text-sm text-amber-200">Climate data did not load.</p>
                )}
                {climateStatus === "ready" && !flows && !message && (
                  <p className="max-w-md text-sm leading-relaxed text-neutral-300">
                    Enter an IT nameplate. The diagram shows where power from this
                    substation goes: the compute, the cooling plant, the fans and
                    pumps, and what the UPS and distribution leave behind.
                  </p>
                )}
                {message && <p className="text-sm text-amber-200">{message}</p>}
                {flows && shares && (
                  <>
                    <EnergyFlowDiagram
                      key={view}
                      shares={shares}
                      unit={unit}
                      notes={notes}
                    />
                    <p className="mt-4 text-[11px] leading-relaxed text-neutral-300">
                      Annual PUE {flows.annualPue.toFixed(2)}. Peak facility{" "}
                      {formatMw(flows.peakFacilityMw)} MW
                      {view === "annual" ? " on the warmest bin" : ""}.
                    </p>
                  </>
                )}
              </div>
            </div>

            {station && flows && (
              <p className="mt-8 max-w-2xl text-[11px] leading-relaxed text-neutral-400">
                {station.name}, {station.yearStart}–{station.yearEnd}. The cooling
                plant removes heat from the IT load plus a small room overhead.
                {station.shortRecord ? " This station’s sample is short." : ""}
                {site.approxLocation
                  ? " Coordinates are approximate, so the station is tied to the plotted point."
                  : ""}{" "}
                {ENERGY_MODEL.boundary}
              </p>
            )}
          </>
        )}
      </div>
    </main>
  );
}
