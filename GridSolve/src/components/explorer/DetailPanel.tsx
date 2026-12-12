"use client";

import { useState } from "react";
import Link from "next/link";
// The substation detail panel — a GridSolve Site Score section up top, then the
// original four sections, each a plain-English fact plus the number(s)
// behind it. Every value handles its null case explicitly (no active queue /
// no cost data / unmapped) rather than rendering NaN or a blank.
import {
  confidenceReason,
  scoreBandLabel,
  scoreColor,
  type ScoredSubstation,
} from "@/lib/siteScore";
import { tierMeta } from "@/lib/data-meta";
import {
  hazardReadings,
  dominantHazardsCaption,
  axisColor,
  bandLabel,
  AXIS_COLOR_LOW,
  type Axis,
} from "@/lib/scores";
import { useExplorerScore } from "./ExplorerScoreContext";
import { AxisBadges } from "./AxisBadges";
import QuadrantChart from "./QuadrantChart";
import { PrintFooter, PrintHeader } from "./PrintChrome";
import { type ClimateStatus } from "./FacilityEnergy";
import LoadScenarioFields from "./LoadScenarioFields";
import StudyFile from "./StudyFile";
import { matchStudy, type CustomerStudy } from "@/lib/customerStudy";
import { EIA_PLANT_COST, EIA_PLANTS, plantCostUsd } from "@/lib/onsiteCost";
import { PROCESS_CLOCK_CHECKED, processClockFor } from "@/lib/processClock";
import {
  monthSpan,
  nearestMonth,
  timingFor,
} from "@/lib/energization";
import type { ClimateStation } from "@/lib/climate";
import { COST_NOTE, gridFit, interconnectionCostUsd } from "@/lib/decision";
import {
  ARCHITECTURES,
  energyPagePath,
  evaluateEnergyDraft,
  formatSig,
  formatUsd as formatEstimateUsd,
  type EnergyDraft,
  type EnergyResult,
} from "@/lib/energy";
import {
  evaluateScenario,
  formatCostPerKw,
  formatUsd,
  type RegionalCostBand,
  type ScenarioDraft,
  type ScenarioResult,
} from "@/lib/scenario";

const mw = (n: number) => `${Math.round(n).toLocaleString()} MW`;
const pct = (n: number) => `${Math.round(n * 100)}%`;

export default function DetailPanel({
  s,
  terciles,
  axisTerciles,
  collapsed,
  onToggleCollapsed,
  onExport,
  canSeeRisk = true,
  canSeeCombined = false,
  canSeeEnergy = false,
  canExport = true,
  scenario,
  onScenarioChange,
  energy,
  station,
  climateStatus,
  costBand,
  studies = [],
  studyError = null,
  canAddStudy = false,
  onStudyText,
  onStudyClear,
}: {
  s: ScoredSubstation;
  terciles: [number, number];
  axisTerciles: Record<Axis, [number, number]>;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onExport: () => void;
  canSeeRisk?: boolean;
  canSeeCombined?: boolean;
  canSeeEnergy?: boolean;
  canExport?: boolean;
  scenario: ScenarioDraft;
  onScenarioChange: (next: ScenarioDraft) => void;
  energy: EnergyDraft;
  onEnergyChange: (next: EnergyDraft) => void;
  station: ClimateStation | null;
  climateStatus: ClimateStatus;
  costBand?: RegionalCostBand;
  studies?: CustomerStudy[];
  studyError?: string | null;
  canAddStudy?: boolean;
  onStudyText?: (text: string) => void;
  onStudyClear?: () => void;
}) {
  const scoreOf = useExplorerScore();
  const result = s.scoreResult;
  const tier = tierMeta(s.modelTier);
  const two = scoreOf(s);
  const hazards = hazardReadings(s);
  const scenarioEval = evaluateScenario(scenario, s, costBand);
  const scenarioResult = typeof scenarioEval === "string" ? null : scenarioEval;
  const energyEval =
    climateStatus === "ready" ? evaluateEnergyDraft(scenario, energy, station) : null;
  const energyResult = energyEval && typeof energyEval !== "string" ? energyEval : null;
  const study = canAddStudy ? matchStudy(studies, s) : null;
  const clock = processClockFor(s.region);
  return (
    <div className="border-t border-white/5 bg-white/[0.02] px-5 py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold text-white">{s.name}</h2>
          <p className="mt-0.5 text-xs text-neutral-500">
            {s.county} County, {s.state} · {s.region} ·{" "}
            {s.hasActiveQueue ? "active queue" : "no active queue"}
            {collapsed && (
              <>
                {" · "}
                <span className="text-neutral-400">
                  {result != null
                    ? `Score ${result.score}`
                    : s.hasActiveQueue
                    ? "not scored"
                    : "no active queue"}
                  {s.medianNetworkCostPerKw != null &&
                    ` · $${Math.round(s.medianNetworkCostPerKw)}/kW`}
                  {scenarioResult?.covers === false &&
                    ` · short ${mw(scenarioResult.shortfallMw)}`}
                  {scenarioResult?.covers &&
                    scenarioResult.netMw > 0 &&
                    " · covers load"}
                </span>
              </>
            )}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {canSeeEnergy ? (
          <Link
            href={energyPagePath(s.id, scenario, energy)}
            className="rounded border border-white/10 px-2.5 py-1 text-[11px] text-neutral-300 transition-colors hover:border-white/25 hover:text-white"
          >
            Energy
          </Link>
          ) : (
          <a
            href="/pricing"
            className="rounded border border-white/10 px-2.5 py-1 text-[11px] text-neutral-500 transition-colors hover:border-white/25 hover:text-white"
          >
            Energy · diligence
          </a>
          )}
          {canExport ? (
          <button
            onClick={onExport}
            className="rounded border border-white/10 px-2.5 py-1 text-[11px] text-neutral-300 transition-colors hover:border-white/25 hover:text-white"
          >
            Export
          </button>
          ) : (
            <a
              href="/pricing"
              className="rounded border border-white/10 px-2.5 py-1 text-[11px] text-neutral-500 transition-colors hover:border-white/25 hover:text-white"
            >
              Export · diligence
            </a>
          )}
          <button
            onClick={onToggleCollapsed}
            aria-label={collapsed ? "Expand details" : "Minimize details"}
            aria-expanded={!collapsed}
            className="rounded border border-white/10 p-1 text-neutral-400 transition-colors hover:border-white/25 hover:text-white"
          >
            <Chevron up={!collapsed} />
          </button>
        </div>
      </div>

      {/* Everything below the header collapses to a single line when
          minimized, so the map/list can take the space back. */}
      {!collapsed && (
        <>
      {/* Two-axis summary badges up top — the at-a-glance read before the
          separated Power and Risk sections below. */}
      <div className="mt-3 flex items-center gap-2">
        <AxisBadges
          s={s}
          axisTerciles={axisTerciles}
          size="md"
          showRisk={canSeeRisk}
          showCombined={canSeeCombined}
        />
        <span className="text-[10px] text-neutral-600">
          {["Power", canSeeRisk ? "Risk" : null, canSeeCombined ? "Combined" : null]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </div>

      <Section title="Site score">
      <Block title="Interconnection suitability" first>
        {result != null ? (
          <>
            <div className="flex items-baseline gap-3">
              <span
                className="font-tele text-3xl font-semibold"
                style={{ color: scoreColor(result.score, terciles) }}
              >
                {result.score}
              </span>
              <span
                className="text-[11px] font-semibold uppercase tracking-wider"
                style={{ color: scoreColor(result.score, terciles) }}
              >
                {scoreBandLabel(result.score, terciles)}
              </span>
              <span className="ml-auto text-[11px] text-neutral-500">
                relative within the current view
              </span>
            </div>

            <div className="mt-4 space-y-3">
              <ComponentBar
                label="Scale"
                value={result.components.scale}
                caption={`${mw(s.queuedMw)} has queued here`}
              />
              <ComponentBar
                label="Phantom"
                value={result.components.phantom}
                caption={
                  s.avgWithdrawRate != null
                    ? `${pct(s.avgWithdrawRate)} of that queue historically withdraws`
                    : "no withdrawal estimate for this queue"
                }
              />
              <ComponentBar
                label="Cost"
                value={result.components.cost}
                caption={
                  result.imputed.cost
                    ? "estimated from the national median — no study data here"
                    : `$${Math.round(s.medianNetworkCostPerKw as number).toLocaleString()}/kW median to connect`
                }
              />
              <ComponentBar
                label="Viability"
                value={result.components.viability}
                caption={
                  s.histWithdrawRate != null
                    ? `${pct(s.histWithdrawRate)} of past projects withdrew here`
                    : "no historical track record — assumed neutral"
                }
              />
            </div>

            <div className="mt-3 text-[11px] text-neutral-500">
              Confidence: {Math.round(result.confidence * 100)}%
              {confidenceReason(s, result) && (
                <> — {confidenceReason(s, result)}</>
              )}
            </div>
          </>
        ) : (
          <p className="text-[11px] leading-relaxed text-neutral-500">
            No active queue — this substation isn&apos;t scored. There&apos;s
            nothing currently in the queue to rank.
          </p>
        )}
      </Block>

      {/* ── RISK AXIS ───────────────────────────────────────────────────
          Natural-hazard exposure (FEMA National Risk Index), a SEPARATE axis
          from Power above — deliberately not merged. Higher riskScore = safer.
          One horizontal bar per hazard, worst on top; "no risk data" when the
          dataset carries no hazard fields. */}
      {canSeeRisk ? (
      <Block title="Natural-hazard exposure">
        {two.riskScore != null && hazards.length > 0 ? (
          <>
            <div className="flex items-baseline gap-3">
              <span
                className="font-tele text-3xl font-semibold"
                style={{ color: axisColor(two.riskScore, axisTerciles.risk) }}
              >
                {two.riskScore}
              </span>
              <span
                className="text-[11px] font-semibold uppercase tracking-wider"
                style={{ color: axisColor(two.riskScore, axisTerciles.risk) }}
              >
                {bandLabel(two.riskScore, axisTerciles.risk)}
              </span>
              <span className="ml-auto text-[11px] text-neutral-500">
                higher = safer
              </span>
            </div>

            <div className="mt-4 space-y-2.5">
              {[...hazards]
                .sort((a, b) => b.score - a.score)
                .map((h) => (
                  <HazardBar key={h.key} label={h.label} score={h.score} />
                ))}
            </div>

            <p className="mt-3 text-[11px] leading-relaxed text-neutral-500">
              {dominantHazardsCaption(s)} FEMA scores are county-level composite
              risk (0–100, higher = worse) — a first-pass screen, not a
              site-specific assessment.
            </p>
          </>
        ) : (
          <p className="text-[11px] leading-relaxed text-neutral-500">
            No risk data — this substation carries no FEMA hazard scores, so a
            risk score can&apos;t be computed.
          </p>
        )}
      </Block>
      ) : (
        <Block title="Natural-hazard exposure">
          <p className="text-[11px] leading-relaxed text-neutral-500">
            Hazard safety ships with the Screening seat.{" "}
            <a
              href="/pricing"
              className="text-[var(--accent-bright)] underline decoration-dotted"
            >
              See plans
            </a>
            .
          </p>
        </Block>
      )}

      {/* ── COMBINED ────────────────────────────────────────────────────
          The headline visual: where this site sits on Power × Risk. Top-right
          is strong on both. Shows the tradeoff rather than a single verdict. */}
      {canSeeCombined ? (
      <Block title="Power × risk">
        {two.combined != null ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="shrink-0">
              <span
                className="font-tele text-3xl font-semibold"
                style={{ color: axisColor(two.combined, axisTerciles.combined) }}
              >
                {two.combined}
              </span>
              <div className="mt-1 text-[10px] leading-relaxed text-neutral-500">
                {bandLabel(two.combined, axisTerciles.combined)} · penalizes
                sites lopsided on either axis
              </div>
            </div>
            <div className="min-w-0 flex-1">
              <QuadrantChart items={[s]} highlightId={s.id} />
            </div>
          </div>
        ) : (
          <p className="text-[11px] leading-relaxed text-neutral-500">
            No combined score — it needs BOTH a Power and a Risk score, and this
            site is missing one (
            {two.powerScore == null ? "no power score" : "no risk data"}).
          </p>
        )}
      </Block>
      ) : (
        <Block title="Power × risk">
          <p className="text-[11px] leading-relaxed text-neutral-500">
            Combined score and the Power × Risk quadrant ship with the
            Diligence license.{" "}
            <a
              href="/pricing"
              className="text-[var(--accent-bright)] underline decoration-dotted"
            >
              See plans
            </a>
            .
          </p>
        </Block>
      )}

      <Block title="Model reliability">
        <div className="flex items-center gap-2">
          <span
            className="rounded px-2 py-0.5 font-tele text-[10px] font-semibold uppercase tracking-wider"
            style={{ backgroundColor: tier.color + "22", color: tier.color }}
          >
            {tier.label}
          </span>
          <span className="text-[11px] text-neutral-500">
            {s.regionConcordance != null
              ? `${s.region} concordance ${s.regionConcordance.toFixed(3)}`
              : `${s.region} — not validated`}
          </span>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-neutral-500">
          {tier.blurb} Withdrawal rates themselves are empirical (observed
          history), not model output.
        </p>
      </Block>
      </Section>

      <Section title="Queue">
      <Block title="Queue reality" first>
        {s.hasActiveQueue ? (
          <>
            <p className="text-[11px] leading-relaxed text-neutral-500">
              Of {mw(s.queuedMw)} queued here, the withdrawal rate removes about{" "}
              <span className="text-neutral-300">{mw(s.likelyWithdrawMw)}</span>,
              leaving{" "}
              <span className="text-neutral-300">{mw(s.adjustedMw)}</span> in
              the adjusted queue.
            </p>
            <StackedBar
              queued={s.queuedMw}
              likelyWithdraw={s.likelyWithdrawMw}
              adjusted={s.adjustedMw}
            />
            <div className="mt-2 flex items-center justify-between text-[11px] text-neutral-500">
              <span>
                {mw(s.queuedMw)} queued <span className="text-neutral-600">→</span>{" "}
                <span className="text-neutral-300">{mw(s.adjustedMw)} adjusted</span>
              </span>
              {s.avgWithdrawRate != null && (
                <span>{pct(s.avgWithdrawRate)} avg. withdrawal</span>
              )}
            </div>
          </>
        ) : (
          <p className="text-[11px] leading-relaxed text-neutral-500">
            No projects are currently queued here — nothing to show.
          </p>
        )}
      </Block>

      <Block title="Track record">
        {s.histProjects > 0 ? (
          <p className="text-[11px] leading-relaxed text-neutral-500">
            <span className="text-neutral-300">
              {s.histProjects} {s.histProjects === 1 ? "project" : "projects"}
            </span>{" "}
            attempted here historically
            {s.histWithdrawRate != null && (
              <>
                , <span className="text-neutral-300">{pct(s.histWithdrawRate)}</span>{" "}
                withdrew
              </>
            )}
            .
          </p>
        ) : (
          <p className="text-[11px] text-neutral-500">No historical projects on record.</p>
        )}
      </Block>

      <Block title="Request to operation">
        <QueueTiming region={s.region} />
      </Block>

      <Block title="Cluster clock">
        <p className="text-[11px] leading-relaxed text-neutral-400">
          {clock
            ? clock.summary
            : `No cluster calendar is stored for ${s.region}.`}
        </p>
        <p className="mt-2 text-[11px] leading-relaxed text-neutral-600">
          Checked {PROCESS_CLOCK_CHECKED}. This is a generation-queue calendar,
          not a date for a new load.
          {clock?.url ? (
            <>
              {" "}
              <a
                href={clock.url}
                className="text-neutral-400 underline decoration-white/20 underline-offset-2 hover:text-white"
              >
                Source
              </a>
              .
            </>
          ) : null}
        </p>
      </Block>
      </Section>

      <Section title="Your project">
      <Block title="Load against this queue" first>
        <p className="text-[11px] leading-relaxed text-neutral-500">
          Compares a load you type with the adjusted generation queue. On-site
          MW only reduces the grid MW in the arithmetic.
        </p>
        <div className="mt-2">
          <LoadScenarioFields draft={scenario} onChange={onScenarioChange} />
        </div>
        <ScenarioReadout
          evaluation={scenarioEval}
          hasActiveQueue={s.hasActiveQueue}
        />
        <OnsitePlants onsiteMw={scenarioResult?.onsiteMw ?? 0} />
      </Block>
      {canAddStudy && onStudyText && onStudyClear && (
        <Block title="Your study">
          <StudyFile
            count={studies.length}
            error={studyError}
            onText={onStudyText}
            onClear={onStudyClear}
          />
          {studies.length > 0 && (
            <StudyReadout study={study} netMw={scenarioResult?.netMw ?? null} />
          )}
        </Block>
      )}
      </Section>

      <Section title="Energy">
        {canSeeEnergy ? (
        <Block title="Balance for this load" first>
          <p className="text-[11px] leading-relaxed text-neutral-500">
            Where power from this substation would go for the IT nameplate:
            servers, the cooling plant, fans and pumps, and electrical losses.
          </p>
          {climateStatus === "loading" && (
            <p className="mt-2 text-[11px] text-neutral-500">Loading climate for this site.</p>
          )}
          {climateStatus === "error" && (
            <p className="mt-2 text-[11px] text-amber-200">Climate data did not load.</p>
          )}
          {climateStatus === "ready" && typeof energyEval === "string" && (
            <p className="mt-2 text-[11px] text-amber-200">{energyEval}</p>
          )}
          {climateStatus === "ready" && energyEval == null && (
            <p className="mt-2 text-[11px] leading-relaxed text-neutral-500">
              Open the energy model and choose 20, 50, 100, or 300 MW, or a custom IT nameplate. Queued MW is not the load.
            </p>
          )}
          {energyResult && (
            <>
              <div className="mt-3 grid grid-cols-2 gap-4">
                <div>
                  <div className="font-tele text-2xl font-medium text-white tabular-nums">
                    {formatSig(energyResult.peakFacilityMw)}
                    <span className="ml-1 text-xs font-normal text-neutral-400">MW</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-neutral-500">Peak request, estimate</div>
                </div>
                <div>
                  <div className="font-tele text-2xl font-medium text-white tabular-nums">
                    {formatEstimateUsd(
                      interconnectionCostUsd(
                        energyResult.peakFacilityMw,
                        s.medianNetworkCostPerKw
                      )
                    )}
                  </div>
                  <div className="mt-0.5 text-[11px] text-neutral-500">{COST_NOTE}</div>
                </div>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px]">
                <Field
                  label="Grid fit"
                  value={
                    gridFit(energyResult.peakFacilityMw, s.adjustedMw, s.hasActiveQueue) ?? "—"
                  }
                />
                <Field label="Adjusted queue" value={s.hasActiveQueue ? `${formatSig(s.adjustedMw)} MW` : "—"} />
                <Field label="Annual energy" value={`${formatSig(energyResult.annualGwh)} GWh`} />
                <Field label="Annual PUE" value={formatSig(energyResult.annualPue)} />
                <Field label="Peak PUE" value={formatSig(energyResult.peakPue)} />
                <Field label="Plant" value={ARCHITECTURES[energyResult.architecture].label} />
              </dl>
              <p className="mt-2 text-[11px] leading-relaxed text-neutral-500">
                Adjusted queue MW is not hosting capacity and not unused headroom.
              </p>
            </>
          )}
          <Link
            href={energyPagePath(s.id, scenario, energy)}
            className="mt-3 inline-block text-[11px] text-neutral-200 underline decoration-white/20 underline-offset-2 hover:text-white"
          >
            Open the energy model
          </Link>
        </Block>
        ) : (
        <Block title="Balance for this load" first>
          <p className="text-[11px] leading-relaxed text-neutral-500">
            The energy model — IT nameplate, plant, annual energy, and peak
            request — ships with the Diligence license.{" "}
            <a
              href="/pricing"
              className="text-[var(--accent-bright)] underline decoration-dotted"
            >
              See plans
            </a>
            .
          </p>
        </Block>
        )}
      </Section>

      <Section title="Connection">
      <Block title="Cost to connect" first>
        <p className="text-[11px] leading-relaxed text-neutral-500">
          Historical median of network upgrades. It is not a quote for this
          load.
        </p>
        {s.medianNetworkCostPerKw != null ? (
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-tele text-2xl font-medium text-white">
              ${Math.round(s.medianNetworkCostPerKw).toLocaleString()}
            </span>
            <span className="text-xs text-neutral-500">/kW</span>
            <span className="ml-auto text-[11px] text-neutral-500">
              {s.nProjectsWithCost} studied{" "}
              {s.nProjectsWithCost === 1 ? "project" : "projects"}
            </span>
          </div>
        ) : (
          <p className="mt-1 text-[11px] text-neutral-500">
            No study at this substation.
          </p>
        )}
        {costBand && costBand.n > 0 && (
          <p className="mt-2 text-[11px] leading-relaxed text-neutral-500">
            Studied substations in {s.region}:{" "}
            <span className="text-neutral-300">
              {formatCostPerKw(costBand.p25)}–{formatCostPerKw(costBand.p75)}
            </span>{" "}
            (median {formatCostPerKw(costBand.median)}, {costBand.n}{" "}
            substations). That range is other sites in the region
            {s.nProjectsWithCost > 1
              ? `, not the spread of the ${s.nProjectsWithCost} studies here`
              : ""}
            .
          </p>
        )}
      </Block>
      <Block title="Location">
        <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px]">
          <Field label="County" value={s.county} />
          <Field label="State" value={s.state} />
          <Field
            label="Map position"
            value={
              s.hasExactCoords
                ? "verified coordinates"
                : "approx. (by county/state)"
            }
          />
          <Field
            label="Precision"
            value={s.hasExactCoords ? s.coordPrecision ?? "verified" : "approximate"}
          />
        </div>
      </Block>
      </Section>
        </>
      )}

      {/* Printable version — hidden on screen, shown only in @media print.
          Always rendered regardless of collapsed state. */}
      <div className="print-report bg-white p-8 text-black">
        <PrintHeader />
        <h1 className="mt-6 text-2xl font-bold">{s.name}</h1>
        <p className="text-sm text-black/60">
          {s.county} County, {s.state} · {s.region} ·{" "}
          {s.hasActiveQueue ? "active queue" : "no active queue"}
          {result != null && ` · GridSolve Site Score ${result.score} (${scoreBandLabel(result.score, terciles)})`}
        </p>

        <div className="mt-6 grid grid-cols-2 gap-6">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-black/50">
              Queue reality
            </h2>
            {s.hasActiveQueue ? (
              <p className="mt-1 text-sm">
                Of {mw(s.queuedMw)} queued, the withdrawal rate removes about{" "}
                {mw(s.likelyWithdrawMw)}, leaving {mw(s.adjustedMw)} in the
                adjusted queue.
              </p>
            ) : (
              <p className="mt-1 text-sm">No active queue.</p>
            )}
          </div>
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-black/50">
              Your load against this queue
            </h2>
            <p className="mt-1 text-sm">{printScenario(scenarioResult)}</p>
          </div>
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-black/50">
              Completed generators, request to operation
            </h2>
            <p className="mt-1 text-sm">{printTiming(s.region)}</p>
            <p className="mt-2 text-sm">
              Cluster clock: {clock?.summary ?? "No calendar stored."} Checked{" "}
              {PROCESS_CLOCK_CHECKED}. Generation queue, not a load date.
            </p>
          </div>
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-black/50">
              Facility energy
            </h2>
            <p className="mt-1 text-sm">
              {printEnergy(
                climateStatus === "ready"
                  ? evaluateEnergyDraft(scenario, energy, station)
                  : climateStatus === "error"
                    ? "Climate data did not load."
                    : null,
                station,
                s.approxLocation
              )}
            </p>
          </div>
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-black/50">
              On-site plant cost
            </h2>
            <p className="mt-1 text-sm">{printOnsite(scenarioResult?.onsiteMw ?? 0)}</p>
          </div>
          {canAddStudy && (
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wide text-black/50">
                Your study
              </h2>
              <p className="mt-1 text-sm">
                {study
                  ? studySentence(study, scenarioResult?.netMw ?? null)
                  : "No matching row in the study file."}
              </p>
            </div>
          )}
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-black/50">
              Cost to connect
            </h2>
            <p className="mt-1 text-sm">
              {s.medianNetworkCostPerKw != null
                ? `$${Math.round(s.medianNetworkCostPerKw).toLocaleString()}/kW median, based on ${s.nProjectsWithCost} studied projects.`
                : "No study at this substation."}
              {costBand && costBand.n > 0
                ? ` Studied substations in ${s.region}: ${formatCostPerKw(costBand.p25)}–${formatCostPerKw(costBand.p75)}.`
                : ""}
            </p>
          </div>
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-black/50">
              Track record
            </h2>
            <p className="mt-1 text-sm">
              {s.histProjects > 0
                ? `${s.histProjects} projects attempted${
                    s.histWithdrawRate != null
                      ? `, ${pct(s.histWithdrawRate)} withdrew`
                      : ""
                  }.`
                : "No historical projects on record."}
            </p>
          </div>
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-black/50">
              Model reliability
            </h2>
            <p className="mt-1 text-sm">
              {tier.label} —{" "}
              {s.regionConcordance != null
                ? `${s.region} concordance ${s.regionConcordance.toFixed(3)}.`
                : `${s.region} not validated.`}{" "}
              {tier.blurb}
            </p>
          </div>
        </div>

        <PrintFooter />
      </div>
    </div>
  );
}

function ScenarioReadout({
  evaluation,
  hasActiveQueue,
}: {
  evaluation: ScenarioResult | string | null;
  hasActiveQueue: boolean;
}) {
  if (evaluation == null) {
    return (
      <p className="mt-2 text-[11px] text-neutral-500">
        Enter a target MW to compare it with the adjusted queue.
      </p>
    );
  }
  if (typeof evaluation === "string") {
    return <p className="mt-2 text-[11px] text-amber-200/90">{evaluation}</p>;
  }
  const r = evaluation;
  return (
    <div className="mt-3 space-y-2">
      <div className="flex items-baseline gap-2">
        <span className="font-tele text-2xl font-medium text-white">
          {mw(r.netMw)}
        </span>
        <span className="text-xs text-neutral-500">net grid load</span>
      </div>
      <p className="text-[11px] leading-relaxed text-neutral-400">
        {coverageSentence(r, hasActiveQueue)}
      </p>
      {r.costPerKw != null && r.hybridUsd != null && r.gridOnlyUsd != null ? (
        <>
          <p className="text-[11px] leading-relaxed text-neutral-300">
            Historical upgrade cost{" "}
            <span className="font-tele text-neutral-100">
              {formatUsd(r.hybridUsd)}
            </span>{" "}
            at {formatCostPerKw(r.costPerKw)} × {mw(r.netMw)}.
          </p>
          <p className="text-[11px] leading-relaxed text-neutral-500">
            {r.costBasis === "site"
              ? `From ${r.costN} studied ${r.costN === 1 ? "project" : "projects"} at this substation.`
              : `No study here. Using the median of ${r.costN} studied substations in this region.`}
          </p>
          <p className="font-tele text-[11px] text-neutral-400">
            Full target {formatUsd(r.gridOnlyUsd)}
            <span className="text-neutral-600"> · </span>
            Net of on-site MW {formatUsd(r.hybridUsd)}
          </p>
        </>
      ) : (
        <p className="text-[11px] text-neutral-500">
          No historical upgrade cost — this substation and its region have no
          study median.
        </p>
      )}
      <p className="text-[11px] leading-relaxed text-neutral-600">
        Arithmetic on withdrawal-adjusted generation MW and historical upgrade
        cost. Not a load study, and not a price for on-site generation.
      </p>
    </div>
  );
}

function coverageSentence(r: ScenarioResult, hasActiveQueue: boolean): string {
  if (!hasActiveQueue) {
    return "No active generation queue, so adjusted MW is 0. An empty queue is not unused capacity.";
  }
  if (r.netMw === 0) {
    return "On-site MW covers the target. This screen assigns no grid load.";
  }
  if (r.covers) {
    return `Adjusted queue is ${mw(r.adjustedMw)}, which is ${mw(r.surplusMw)} above this net load. That remainder is generation still in the queue, not capacity reserved for this load.`;
  }
  return `Adjusted queue is ${mw(r.adjustedMw)}, which is ${mw(r.shortfallMw)} under this ${mw(r.netMw)} net load.`;
}

function QueueTiming({ region }: { region: string }) {
  const timing = timingFor(region);
  const cod = timing?.cod;
  if (cod) {
    return (
      <>
        <div className="flex items-baseline gap-2">
          <span className="font-tele text-2xl font-medium text-white">
            {monthSpan(cod)}
          </span>
          <span className="text-xs text-neutral-500">months</span>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-neutral-400">
          Median {nearestMonth(cod.medianMonths)} months · {cod.n} generation
          projects that reached operation in {cod.year}.
          {cod.caveat ? ` ${cod.caveat}` : ""}
        </p>
        <p className="mt-2 text-[11px] leading-relaxed text-neutral-600">
          Completed generators in {region}. A data-center load is a different
          process, and a request filed now is not this cohort.
        </p>
      </>
    );
  }
  const agreement = timing?.agreementOnly;
  if (agreement) {
    return (
      <p className="text-[11px] leading-relaxed text-neutral-400">
        No request-to-operation cohort for {region}. Agreements signed in{" "}
        {agreement.year} took a median of {nearestMonth(agreement.medianMonths)}{" "}
        months from the request (n={agreement.n}). That is time to an
        agreement, not to operation.
      </p>
    );
  }
  return (
    <p className="text-[11px] text-neutral-500">
      No published request-to-operation cohort for {region}.
    </p>
  );
}

function printScenario(r: ScenarioResult | null): string {
  if (r == null) return "No load entered.";
  const coverage = !r.covers
    ? `Short ${mw(r.shortfallMw)} of ${mw(r.netMw)} net grid load.`
    : r.netMw === 0
      ? "On-site MW covers the target."
      : `Adjusted ${mw(r.adjustedMw)} covers ${mw(r.netMw)} net grid load.`;
  if (r.hybridUsd == null || r.costPerKw == null) {
    return `${coverage} No historical upgrade cost.`;
  }
  const basis =
    r.costBasis === "regional" ? "regional median" : "substation median";
  return `${coverage} Historical upgrade cost ${formatUsd(r.hybridUsd)} (${formatCostPerKw(r.costPerKw)}, ${basis}) for the net MW. Same rate on the full target: ${formatUsd(r.gridOnlyUsd ?? 0)}.`;
}

function printTiming(region: string): string {
  const timing = timingFor(region);
  const cod = timing?.cod;
  if (cod) {
    return `${monthSpan(cod)} months (median ${nearestMonth(cod.medianMonths)}) for ${cod.n} generators that reached operation in ${cod.year}. Not a load timeline.`;
  }
  const agreement = timing?.agreementOnly;
  if (agreement) {
    return `No request-to-operation cohort. 2025 request-to-agreement median ${nearestMonth(agreement.medianMonths)} months (n=${agreement.n}).`;
  }
  return "No published cohort.";
}

function OnsitePlants({ onsiteMw }: { onsiteMw: number }) {
  return (
    <div className="mt-3 border-t border-white/5 pt-3">
      <p className="text-[11px] leading-relaxed text-neutral-500">
        Plant construction cost, national average for generators installed in{" "}
        {EIA_PLANT_COST.year}. Applied to the on-site MW. Not firm capacity and
        not the cost of interconnecting the plant.
      </p>
      <ul className="mt-2 space-y-1">
        {EIA_PLANTS.map((plant) => (
          <li
            key={plant.id}
            className="flex items-baseline justify-between gap-3 font-tele text-[11px] text-neutral-300"
          >
            <span>{plant.label}</span>
            <span>
              {formatCostPerKw(plant.usdPerKw)}
              {onsiteMw > 0
                ? ` · ${formatUsd(plantCostUsd(plant.usdPerKw, onsiteMw))}`
                : ""}
            </span>
          </li>
        ))}
      </ul>
      {onsiteMw <= 0 && (
        <p className="mt-2 text-[11px] text-neutral-600">
          Enter on-site MW to apply these rates.
        </p>
      )}
    </div>
  );
}

function StudyReadout({
  study,
  netMw,
}: {
  study: CustomerStudy | null;
  netMw: number | null;
}) {
  if (!study) {
    return (
      <p className="mt-2 text-[11px] text-neutral-500">
        No row in the file matches this substation.
      </p>
    );
  }
  return (
    <p className="mt-2 text-[11px] leading-relaxed text-neutral-300">
      {studySentence(study, netMw)}
    </p>
  );
}

function studySentence(study: CustomerStudy, netMw: number | null): string {
  const parts: string[] = [];
  if (study.costPerKw != null) parts.push(formatCostPerKw(study.costPerKw));
  if (study.costUsd != null) parts.push(formatUsd(study.costUsd));
  if (study.costPerKw != null && netMw != null && netMw > 0) {
    parts.push(
      `${formatUsd(plantCostUsd(study.costPerKw, netMw))} on the net load`
    );
  }
  const cost = parts.length > 0 ? parts.join(" · ") : "no cost on the row";
  const date = study.inService
    ? ` In service ${study.inService}.`
    : " No in-service date on the row.";
  const note = study.note ? ` ${study.note}` : "";
  return `${cost}.${date}${note}`;
}

function printEnergy(
  evaluation: EnergyResult | string | null,
  station: ClimateStation | null,
  approximate: boolean
): string {
  if (evaluation == null) return "No IT load entered.";
  if (typeof evaluation === "string") return evaluation;
  const place = station
    ? `${station.name}, ${station.yearStart}–${station.yearEnd}.`
    : "";
  const approx = approximate ? " Coordinates are approximate." : "";
  return `Annual PUE ${formatSig(evaluation.annualPue)}. Peak request ${formatSig(evaluation.peakFacilityMw)} MW, estimate, on the warmest bin. ${place}${approx} Planning estimate, not a metered PUE.`;
}

function printOnsite(onsiteMw: number): string {
  const rates = EIA_PLANTS.map((plant) => {
    const dollars =
      onsiteMw > 0 ? ` (${formatUsd(plantCostUsd(plant.usdPerKw, onsiteMw))})` : "";
    return `${plant.label} ${formatCostPerKw(plant.usdPerKw)}${dollars}`;
  }).join("; ");
  return `EIA ${EIA_PLANT_COST.year} installed-plant averages: ${rates}. National construction cost, not a site design.`;
}

function Block({
  title,
  first = false,
  children,
}: {
  title: string;
  first?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={first ? "" : "mt-5 border-t border-white/5 pt-4"}>
      <h4 className="text-[11px] font-medium text-neutral-300">{title}</h4>
      <div className="mt-2">{children}</div>
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-t border-white/5">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 py-3 text-left"
      >
        <h3 className="text-xs font-medium text-neutral-200">{title}</h3>
        <Chevron up={open} />
      </button>
      {open && <div className="pb-4">{children}</div>}
    </div>
  );
}

function Chevron({ up }: { up: boolean }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`transition-transform ${up ? "" : "rotate-180"}`}
    >
      <path d="M6 15l6-6 6 6" />
    </svg>
  );
}

// One labeled 0-1 bar for a score component, with the real number that
// backs it printed underneath — the score is never just an opaque bar.
function ComponentBar({
  label,
  value,
  caption,
}: {
  label: string;
  value: number;
  caption: string;
}) {
  const widthPct = Math.round(Math.min(Math.max(value, 0), 1) * 100);
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-[11px]">
        <span className="text-neutral-300">{label}</span>
        <span className="font-tele text-neutral-500">{widthPct}%</span>
      </div>
      <div className="h-1.5 rounded bg-white/5">
        <div
          className="h-1.5 rounded bg-[var(--accent)]"
          style={{ width: `${widthPct}%` }}
        />
      </div>
      <div className="mt-1 text-[10px] text-neutral-600">{caption}</div>
    </div>
  );
}

// One horizontal bar for a single FEMA hazard (0–100, higher = worse). Bars
// are colored on a red gradient by severity so the worst exposures read hot.
function HazardBar({ label, score }: { label: string; score: number }) {
  const clamped = Math.min(Math.max(score, 0), 100);
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-[11px]">
        <span className="text-neutral-300">{label}</span>
        <span className="font-tele text-neutral-500">{Math.round(score)}</span>
      </div>
      <div className="h-1.5 rounded bg-white/5">
        <div
          className="h-1.5 rounded"
          style={{
            width: `${clamped}%`,
            backgroundColor: AXIS_COLOR_LOW,
            opacity: 0.4 + (clamped / 100) * 0.6,
          }}
        />
      </div>
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-neutral-600">{label}</dt>
      <dd className="mt-0.5 text-neutral-300">{value}</dd>
    </div>
  );
}

// A single bar split into "delivered" (adjusted) vs "likely withdraws"
// segments, scaled against total queued MW.
function StackedBar({
  queued,
  likelyWithdraw,
  adjusted,
}: {
  queued: number;
  likelyWithdraw: number;
  adjusted: number;
}) {
  const total = queued > 0 ? queued : 1;
  const adjustedPct = (adjusted / total) * 100;
  const withdrawPct = (likelyWithdraw / total) * 100;

  return (
    <div className="mt-3 flex h-3 w-full overflow-hidden rounded bg-white/5">
      <div
        className="h-full bg-[var(--accent)]"
        style={{ width: `${adjustedPct}%` }}
        title={`${mw(adjusted)} adjusted`}
      />
      <div
        className="h-full bg-white/15"
        style={{ width: `${withdrawPct}%` }}
        title={`${mw(likelyWithdraw)} likely withdraws`}
      />
    </div>
  );
}
