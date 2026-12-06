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
} from "@/lib/energy";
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
  const pinned = energy.itMw.trim() !== "";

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
            <div className="mt-4 grid items-center gap-8 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-10">
              <div>
              <h1 className="text-xl font-semibold tracking-tight text-white md:text-2xl">
                {site.name}
              </h1>
              <p className="mt-1 text-sm text-neutral-300">
                {site.county} County, {site.state} · {site.region}
              </p>
              <form
                className="mt-5 space-y-4"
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
              </div>

              <div className="min-w-0">
                {climateStatus === "loading" && (
                  <p className="text-sm text-neutral-300">Loading climate for this site.</p>
                )}
                {climateStatus === "error" && (
                  <p className="text-sm text-amber-200">Climate data did not load.</p>
                )}
                {climateStatus === "ready" && !flows && !message && (
                  <p className="max-w-md text-sm leading-relaxed text-neutral-300">
                    Enter an IT nameplate. The drawing shows the substation feed,
                    the server hall, and the cooling plant, with the power and
                    the heat on each one.
                  </p>
                )}
                {message && <p className="text-sm text-amber-200">{message}</p>}
                {flows && (
                  <FacilitySchematic key={`${view}-${flows.architecture}`} flows={flows} view={view} />
                )}
              </div>
            </div>

            {station && flows && <EnergySupplement flows={flows} station={station} />}

            {station && flows && (
              <p className="mt-6 max-w-2xl text-[11px] leading-relaxed text-neutral-400">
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
