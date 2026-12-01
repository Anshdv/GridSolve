// Load screen: arithmetic on a substation's withdrawal-adjusted MW and its
// historical network-upgrade cost. A user-entered on-site MW is an offset,
// not a plant design. Missing site costs fall back to the regional median of
// substations that have a study, and that fallback is labeled.

import type { Substation } from "./data-meta";

export const MW_MAX = 20000;

export type ScenarioDraft = {
  targetMw: string;
  onsiteMw: string;
};

export const EMPTY_SCENARIO: ScenarioDraft = { targetMw: "", onsiteMw: "" };

export type RegionalCostBand = {
  p25: number;
  median: number;
  p75: number;
  /** Substations in the region with a study median. */
  n: number;
};

export type ScenarioResult = {
  targetMw: number;
  onsiteMw: number;
  netMw: number;
  onsiteExceedsTarget: boolean;
  adjustedMw: number;
  shortfallMw: number;
  surplusMw: number;
  /** True when adjusted MW is at least the net grid load. */
  covers: boolean;
  costPerKw: number | null;
  costBasis: "site" | "regional" | "none";
  /** Studies at this substation, or substations in the regional fallback. */
  costN: number;
  /** Historical $/kW × target MW. Null when there is no cost basis. */
  gridOnlyUsd: number | null;
  /** Historical $/kW × net MW. Null when there is no cost basis. */
  hybridUsd: number | null;
};

export function scenarioFromSearch(params: URLSearchParams): ScenarioDraft {
  return {
    targetMw: params.get("mw") ?? "",
    onsiteMw: params.get("onsite") ?? "",
  };
}

export function writeScenarioSearch(url: URL, draft: ScenarioDraft) {
  const target = draft.targetMw.trim();
  const onsite = draft.onsiteMw.trim();
  if (target) url.searchParams.set("mw", target);
  else url.searchParams.delete("mw");
  if (onsite) url.searchParams.set("onsite", onsite);
  else url.searchParams.delete("onsite");
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1)));
  return sorted[idx];
}

function median(sorted: number[]): number {
  if (sorted.length === 0) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Spread of substation-level study medians inside each region. */
export function regionalCostBands(
  subs: Pick<Substation, "region" | "medianNetworkCostPerKw">[]
): Record<string, RegionalCostBand> {
  const grouped: Record<string, number[]> = {};
  for (const s of subs) {
    if (s.medianNetworkCostPerKw == null) continue;
    (grouped[s.region] ??= []).push(s.medianNetworkCostPerKw);
  }
  const out: Record<string, RegionalCostBand> = {};
  for (const [region, values] of Object.entries(grouped)) {
    const sorted = [...values].sort((a, b) => a - b);
    out[region] = {
      p25: percentile(sorted, 0.25),
      median: median(sorted),
      p75: percentile(sorted, 0.75),
      n: sorted.length,
    };
  }
  return out;
}

function parseMw(raw: string): number | "empty" | "invalid" {
  const t = raw.trim();
  if (t === "") return "empty";
  if (!/^\d+(\.\d+)?$/.test(t)) return "invalid";
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0 || n > MW_MAX) return "invalid";
  return n;
}

/**
 * Null when the target is blank (the screen is idle).
 * A string when the draft cannot be computed.
 */
export function evaluateScenario(
  draft: ScenarioDraft,
  s: Pick<
    Substation,
    "adjustedMw" | "medianNetworkCostPerKw" | "nProjectsWithCost"
  >,
  band: RegionalCostBand | undefined
): ScenarioResult | string | null {
  const target = parseMw(draft.targetMw);
  if (target === "empty") return null;
  if (target === "invalid" || target <= 0) {
    return `Enter a target between 0 and ${MW_MAX.toLocaleString()} MW.`;
  }
  const onsiteParsed = parseMw(draft.onsiteMw);
  if (onsiteParsed === "invalid") {
    return `On-site MW must be a number from 0 to ${MW_MAX.toLocaleString()}.`;
  }
  const onsiteMw = onsiteParsed === "empty" ? 0 : onsiteParsed;
  const onsiteExceedsTarget = onsiteMw > target;
  const netMw = Math.max(0, target - onsiteMw);
  const adjustedMw = s.adjustedMw;
  const shortfallMw = Math.max(0, netMw - adjustedMw);
  const surplusMw = Math.max(0, adjustedMw - netMw);

  let costPerKw: number | null = null;
  let costBasis: ScenarioResult["costBasis"] = "none";
  let costN = 0;
  if (s.medianNetworkCostPerKw != null) {
    costPerKw = s.medianNetworkCostPerKw;
    costBasis = "site";
    costN = s.nProjectsWithCost;
  } else if (band && band.n > 0) {
    costPerKw = band.median;
    costBasis = "regional";
    costN = band.n;
  }

  const dollars = (mw: number) =>
    costPerKw == null ? null : costPerKw * mw * 1000;

  return {
    targetMw: target,
    onsiteMw,
    netMw,
    onsiteExceedsTarget,
    adjustedMw,
    shortfallMw,
    surplusMw,
    covers: shortfallMw === 0,
    costPerKw,
    costBasis,
    costN,
    gridOnlyUsd: dollars(target),
      hybridUsd: dollars(netMw),
  };
}

export function formatUsd(n: number): string {
  const sign = n < 0 ? "-" : "";
  const v = Math.abs(n);
  if (v >= 1e9) return `${sign}$${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) {
    const m = v / 1e6;
    const digits = m >= 100 ? 0 : m >= 10 ? 1 : 2;
    return `${sign}$${m.toFixed(digits)}M`;
  }
  if (v >= 1e3) return `${sign}$${Math.round(v).toLocaleString()}`;
  return `${sign}$${Math.round(v).toLocaleString()}`;
}

export function formatCostPerKw(n: number): string {
  return `$${Math.round(n).toLocaleString()}/kW`;
}
