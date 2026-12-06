import type { ClimateStation } from "@/lib/climate";
import type { ScoredSubstation } from "@/lib/siteScore";
import type { TwoAxisScore } from "@/lib/scores";
import { nearestMonth, timingFor } from "@/lib/energization";
import { gridFit, interconnectionCostUsd } from "@/lib/decision";
import {
  DEFAULT_ENERGY,
  evaluateEnergyDraft,
  formatSig,
  type EnergyDraft,
} from "@/lib/energy";
import {
  evaluateScenario,
  type RegionalCostBand,
  type ScenarioDraft,
} from "@/lib/scenario";

function cell(value: string | number | null | undefined): string {
  if (value == null || value === "") return "";
  const s = String(value);
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function buildCatalogCsv(
  rows: ScoredSubstation[],
  scoreOf: (s: ScoredSubstation) => TwoAxisScore,
  includeRisk: boolean,
  scenario: ScenarioDraft,
  costBands: Record<string, RegionalCostBand>,
  energy: EnergyDraft = DEFAULT_ENERGY,
  stationFor: (id: string) => ClimateStation | null = () => null
) {
  const headers = [
    "id",
    "name",
    "county",
    "state",
    "region",
    "queued_mw",
    "adjusted_mw",
    "median_network_cost_per_kw",
    "regional_cost_p25_per_kw",
    "regional_cost_median_per_kw",
    "regional_cost_p75_per_kw",
    "regional_cost_n",
    "request_to_operation_year",
    "request_to_operation_p25_months",
    "request_to_operation_median_months",
    "request_to_operation_p75_months",
    "request_to_operation_n",
    "scenario_target_mw",
    "scenario_onsite_mw",
    "scenario_net_mw",
    "scenario_shortfall_mw",
    "scenario_screening_cost_usd",
    "scenario_cost_basis",
    "it_mw",
    "cooling_architecture",
    "utilization",
    "annual_pue",
    "peak_pue",
    "annual_gwh",
    "peak_facility_mw",
    "free_cooling_hours",
    "climate_station",
    "power",
    ...(includeRisk ? ["risk", "combined"] : []),
    "model_tier",
    "region_concordance",
    "exact_coords",
    "lat",
    "lng",
  ];

  return [
    headers.join(","),
    ...rows.map((s) => {
      const two = scoreOf(s);
      const band = costBands[s.region];
      const cod = timingFor(s.region)?.cod;
      const screened = evaluateScenario(scenario, s, band);
      const screen = screened && typeof screened !== "string" ? screened : null;
      const facility = evaluateEnergyDraft(scenario, energy, stationFor(s.id));
      const energyResult = facility && typeof facility !== "string" ? facility : null;
      const cols = [
        s.id,
        s.name,
        s.county,
        s.state,
        s.region,
        s.queuedMw,
        s.adjustedMw,
        s.medianNetworkCostPerKw,
        band ? Math.round(band.p25) : "",
        band ? Math.round(band.median) : "",
        band ? Math.round(band.p75) : "",
        band?.n ?? "",
        cod?.year ?? "",
        cod ? nearestMonth(cod.p25Months) : "",
        cod ? nearestMonth(cod.medianMonths) : "",
        cod ? nearestMonth(cod.p75Months) : "",
        cod?.n ?? "",
        screen?.targetMw ?? "",
        screen?.onsiteMw ?? "",
        screen?.netMw ?? "",
        screen?.shortfallMw ?? "",
        screen?.hybridUsd != null ? Math.round(screen.hybridUsd) : "",
        screen?.costBasis ?? "",
        energyResult ? energyResult.itMw : "",
        energyResult ? energyResult.architecture : "",
        energyResult ? energyResult.utilization : "",
        energyResult ? energyResult.annualPue.toFixed(3) : "",
        energyResult ? energyResult.peakPue.toFixed(3) : "",
        energyResult ? energyResult.annualGwh.toFixed(1) : "",
        energyResult ? energyResult.peakFacilityMw.toFixed(1) : "",
        energyResult ? Math.round(energyResult.freeCoolingHours) : "",
        energyResult ? energyResult.stationId : "",
        two.powerScore,
        ...(includeRisk ? [two.riskScore, two.combined] : []),
        s.modelTier,
        s.regionConcordance,
        s.hasExactCoords ? "yes" : "no",
        s.lat,
        s.lng,
      ];
      return cols.map(cell).join(",");
    }),
  ].join("\n");
}

export function buildCompareCsv(
  rows: ScoredSubstation[],
  energy: EnergyDraft = DEFAULT_ENERGY,
  stationFor: (id: string) => ClimateStation | null = () => null
) {
  const headers = [
    "name",
    "county",
    "state",
    "region",
    "it_mw",
    "peak_request_mw",
    "annual_gwh",
    "annual_pue",
    "peak_pue",
    "grid_fit",
    "adjusted_mw",
    "interconnection_cost_usd",
    "model_tier",
    "region_concordance",
    "climate_station",
    "disclaimer",
  ];
  const limited = rows.slice(0, 5);
  return [
    headers.join(","),
    ...limited.map((s) => {
      const facility = evaluateEnergyDraft({ targetMw: "", onsiteMw: "" }, energy, stationFor(s.id));
      const result = facility && typeof facility !== "string" ? facility : null;
      const fit = result ? gridFit(result.peakFacilityMw, s.adjustedMw, s.hasActiveQueue) : null;
      const cost = result ? interconnectionCostUsd(result.peakFacilityMw, s.medianNetworkCostPerKw) : null;
      const cols = [
        s.name,
        s.county,
        s.state,
        s.region,
        result ? result.itMw : "—",
        result ? formatSig(result.peakFacilityMw) : "—",
        result ? formatSig(result.annualGwh) : "—",
        result ? formatSig(result.annualPue) : "—",
        result ? formatSig(result.peakPue) : "—",
        fit ?? "—",
        s.hasActiveQueue ? formatSig(s.adjustedMw) : "—",
        cost == null ? "—" : String(Math.round(cost)),
        s.modelTier,
        formatSig(s.regionConcordance),
        result ? result.stationId : "—",
        "Planning estimate. Historical median, not a quote. Adjusted MW is not hosting capacity.",
      ];
      return cols.map(cell).join(",");
    }),
  ].join("\n");
}

export function downloadCompareCsv(
  rows: ScoredSubstation[],
  _scoreOf: (s: ScoredSubstation) => TwoAxisScore,
  energy: EnergyDraft,
  stationFor: (id: string) => ClimateStation | null
) {
  const csv = buildCompareCsv(rows, energy, stationFor);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `gridsolve-compare-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadCatalogCsv(
  rows: ScoredSubstation[],
  scoreOf: (s: ScoredSubstation) => TwoAxisScore,
  includeRisk: boolean,
  scenario: ScenarioDraft,
  costBands: Record<string, RegionalCostBand>,
  energy: EnergyDraft = DEFAULT_ENERGY,
  stationFor: (id: string) => ClimateStation | null = () => null
) {
  const csv = buildCatalogCsv(
    rows,
    scoreOf,
    includeRisk,
    scenario,
    costBands,
    energy,
    stationFor
  );
  const blob = new Blob([csv], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `gridsolve-substations-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
