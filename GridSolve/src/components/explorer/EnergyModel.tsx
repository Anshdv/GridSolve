"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import SiteNav from "@/components/SiteNav";
import { stationForSubstation, loadClimate, type ClimateStation } from "@/lib/climate";
import { loadSubstations } from "@/lib/data-load";
import type { Substation } from "@/lib/data-meta";
import { makeScoreOf } from "@/lib/scores";
import { scoreInputs, scoreSubstation as scoreSite } from "@/lib/siteScore";
import {
  ARCHITECTURES,
  ENERGY_PAGE_IT_DEFAULT,
  IT_PRESETS,
  DEFAULT_ENERGY,
  energyFromSearch,
  evaluateBand,
  explorerSitePath,
  formatSig,
  resolveAssumptions,
  resolveItMw,
  writeEnergySearch,
  type EnergyDraft,
} from "@/lib/energy";
import EnergyReport from "./EnergyReport";
import EnergySupplement from "./EnergySupplement";
import FacilitySchematic from "./FacilitySchematic";
import {
  EMPTY_SCENARIO,
  scenarioFromSearch,
  writeScenarioSearch,
  type ScenarioDraft,
} from "@/lib/scenario";
import { EnergyAssumptions, type ClimateStatus } from "./FacilityEnergy";

const inputClass =
  "mt-1 w-full rounded border border-white/10 bg-white/[0.03] px-2 py-1.5 font-tele text-sm text-neutral-100 outline-none transition-colors placeholder:text-neutral-600 hover:border-white/20 focus:border-blue-500/60";

export default function EnergyModel() {
  const [ready, setReady] = useState(false);
  const [siteId, setSiteId] = useState<string | null>(null);
  const [scenario, setScenario] = useState<ScenarioDraft>(EMPTY_SCENARIO);
  const [energy, setEnergy] = useState<EnergyDraft>(DEFAULT_ENERGY);
  const [view, setView] = useState<"annual" | "peak">("annual");
  const [customIt, setCustomIt] = useState("");
  const [substations, setSubstations] = useState<Substation[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [station, setStation] = useState<ClimateStation | null>(null);
  const [climateStatus, setClimateStatus] = useState<ClimateStatus>("loading");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setSiteId(params.get("site"));
    setScenario(scenarioFromSearch(params));
    const draft = energyFromSearch(params);
    if (!params.has("it")) draft.itMw = ENERGY_PAGE_IT_DEFAULT;
    setEnergy(draft);
    const preset = IT_PRESETS.some((mw) => String(mw) === draft.itMw.trim());
    setCustomIt(preset ? "" : draft.itMw);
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
  const itParsed = resolveItMw(energy);
  const assumptions =
    climateStatus === "ready" ? resolveAssumptions(energy.architecture, energy.assumptions) : null;
  const utilization = Number(energy.utilization);
  const evaluation =
    climateStatus !== "ready" || assumptions == null
      ? null
      : typeof assumptions === "string"
        ? assumptions
        : itParsed === "empty"
          ? null
          : itParsed === "invalid"
            ? null
            : evaluateBand(itParsed, energy.architecture, utilization, station, assumptions);
  const band = evaluation && typeof evaluation !== "string" ? evaluation : null;
  const flows = band?.base ?? null;
  const message = typeof evaluation === "string" ? evaluation : itParsed === "invalid" ? "Enter an IT load above 0." : null;
  const scores = useMemo(() => {
    if (!substations || !site) return { site: "—", power: "—", risk: "—", combined: "—" };
    const inputs = scoreInputs(substations);
    const siteScore = scoreSite(site, inputs);
    const axes = makeScoreOf(inputs)(site);
    return {
      site: formatSig(siteScore?.score),
      power: formatSig(axes.powerScore),
      risk: formatSig(axes.riskScore),
      combined: formatSig(axes.combined),
    };
  }, [substations, site]);
  const backHref = siteId
    ? explorerSitePath(siteId, scenario, energy)
    : "/explorer";
  return (
    <main className="energy-page min-h-dvh bg-[#0a0a0b] text-neutral-200">
      <SiteNav variant="explorer" />
      <div className="mx-auto max-w-[88rem] px-5 py-6 md:px-8 md:py-8">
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
            <div className="no-print mt-4">
              <h1 className="text-xl font-semibold tracking-tight text-white md:text-2xl">
                {site.name}
              </h1>
              <p className="mt-1 text-sm text-neutral-300">
                {site.county} County, {site.state} · {site.region}
              </p>
              <p className="mt-3 text-[11px] text-neutral-400">
                Queued generation {site.hasActiveQueue ? `${formatSig(site.queuedMw)} MW` : "—"}.
                Reference only. It is not the IT load.
              </p>
              <div className="mt-3 flex flex-wrap items-end gap-2" role="group" aria-label="IT nameplate">
                {IT_PRESETS.map((mw) => {
                  const selected = energy.itMw.trim() === String(mw);
                  return (
                    <button
                      key={mw}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        setCustomIt("");
                        setEnergy({ ...energy, itMw: String(mw) });
                      }}
                      className={`rounded border px-2.5 py-1 font-tele text-[12px] tabular-nums ${
                        selected
                          ? "border-blue-500/60 text-white"
                          : "border-white/10 text-neutral-400 hover:border-white/25 hover:text-neutral-100"
                      }`}
                    >
                      {mw} MW
                    </button>
                  );
                })}
                <label className="block">
                  <span className="sr-only">Custom IT nameplate, MW</span>
                  <input
                    inputMode="decimal"
                    value={customIt}
                    placeholder="Custom MW"
                    onChange={(event) => {
                      const next = event.target.value;
                      setCustomIt(next);
                      setEnergy({ ...energy, itMw: next });
                    }}
                    className={`${inputClass} w-28`}
                  />
                </label>
              </div>
            </div>

            {band && flows && assumptions && typeof assumptions !== "string" && (
              <EnergyReport
                site={site}
                station={station}
                flows={flows}
                band={band}
                assumptions={assumptions}
                energy={energy}
                onEnergyChange={setEnergy}
                scores={scores}
              />
            )}
            {message && <p className="no-print mt-4 text-sm text-amber-200">{message}</p>}
            {!flows && !message && climateStatus === "ready" && (
              <p className="no-print mt-4 text-sm text-neutral-300">
                Choose 20, 50, 100, or 300 MW, or type a custom IT nameplate.
              </p>
            )}

            <div className="no-print mt-6 grid items-start gap-8 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-10">
              <form className="space-y-4" onSubmit={(event) => event.preventDefault()}>
                <EnergyAssumptions
                  energy={energy}
                  onEnergyChange={(next) => {
                    if (next.architecture === energy.architecture) {
                      setEnergy(next);
                      return;
                    }
                    const kept = { ...(next.assumptions ?? {}) };
                    delete kept.freeCoolingApproachF;
                    delete kept.freeCoolingSetpointF;
                    delete kept.evaporatorF;
                    delete kept.condenserApproachF;
                    setEnergy({ ...next, assumptions: kept });
                  }}
                />
                <p className="text-[11px] leading-relaxed text-neutral-300">
                  {ARCHITECTURES[energy.architecture].detail} Utilization scales the year’s energy.
                  It does not change the peak.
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
                <button
                  type="button"
                  disabled={!flows}
                  onClick={() => {
                    if (!flows) return;
                    setScenario({ ...scenario, targetMw: formatSig(flows.peakFacilityMw) });
                  }}
                  className="rounded border border-white/10 px-2.5 py-1 text-[11px] text-neutral-200 transition-colors hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Use peak as target load
                </button>
              </form>
              <div className="min-w-0 overflow-x-auto">
                {climateStatus === "loading" && (
                  <p className="text-sm text-neutral-300">Loading climate for this site.</p>
                )}
                {climateStatus === "error" && (
                  <p className="text-sm text-amber-200">Climate data did not load.</p>
                )}
                {flows && (
                  <FacilitySchematic key={`${view}-${flows.architecture}`} flows={flows} view={view} />
                )}
              </div>
            </div>

            {station && flows && assumptions && typeof assumptions !== "string" && (
              <div className="no-print">
                <EnergySupplement
                  flows={flows}
                  station={station}
                  queuedMw={site.hasActiveQueue ? site.queuedMw : null}
                  assumptions={assumptions}
                />
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
