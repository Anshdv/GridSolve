// Interconnection screen on top of the energy balance. Every figure is an
// estimate. Adjusted queue MW is not hosting capacity.

import type { ClimateStation } from "./climate";
import type { Substation } from "./data-meta";
import factors from "../data/grid-factors.json";
import {
  type AssumptionValues,
  type CoolingArchitecture,
  type EnergyFlows,
} from "./energy";

export const FIT_TIGHT = 0.85;
export const STATION_WARN_MILES = 50;
export const RAMP_YEARS = 10;

export const FEMA_DISCLAIMER =
  "This product uses FEMA’s National Risk Index but is not endorsed by FEMA. FEMA cannot vouch for the data or analyses derived from these data.";

export const QUEUE_FIT_NOTE =
  "Compared with withdrawal-adjusted generation MW. Not hosting capacity and not unused headroom.";

export const COST_NOTE = "Historical median, not a quote.";

export const WATER_SOURCE =
  "Water-cooled towers are estimated at 1.8 gallons per hour per ton of heat rejected (about 3 gpm per ton of circulation, of which about 1% evaporates — the cooling-tower fundamentals rule). Air-cooled and dry-cooler plants in this model reject heat to air, so on-site evaporative use is 0. This excludes water used to generate the electricity. 1 ton = 3.517 kW.";

export const ELECTRICITY_SOURCE = `${factors.electricity.source} ${factors.electricity.url}`;
export const EMISSIONS_SOURCE = `${factors.emissions.source} ${factors.emissions.url}`;

const LB_PER_TONNE = 2204.622621848776;
const KW_PER_TON = 3.517;
const GAL_PER_HOUR_PER_TON = 1.8;

export type GridFit = "fits" | "tight" | "exceeds";

export function gridFit(
  peakMw: number,
  adjustedMw: number | null,
  hasQueue: boolean
): GridFit | null {
  if (!hasQueue || adjustedMw == null || !Number.isFinite(adjustedMw) || !Number.isFinite(peakMw)) {
    return null;
  }
  if (peakMw > adjustedMw) return "exceeds";
  if (adjustedMw > 0 && peakMw >= adjustedMw * FIT_TIGHT) return "tight";
  return "fits";
}

export function interconnectionCostUsd(
  peakMw: number,
  costPerKw: number | null
): number | null {
  if (costPerKw == null || !Number.isFinite(costPerKw) || !Number.isFinite(peakMw)) return null;
  return peakMw * 1000 * costPerKw;
}

export type RampPoint = {
  year: number;
  inServiceMw: number;
  availableMw: number | null;
};

/** Year 0 is the current IT nameplate. Later years add IT MW and scale the peak request. */
export function rampSeries(
  itMw: number,
  addPerYear: number,
  peakMw: number,
  availableMw: number | null,
  years = RAMP_YEARS
): RampPoint[] {
  const perIt = itMw > 0 && Number.isFinite(peakMw) ? peakMw / itMw : 0;
  const available = availableMw != null && Number.isFinite(availableMw) ? availableMw : null;
  return Array.from({ length: years + 1 }, (_, year) => {
    const it = itMw + year * addPerYear;
    return {
      year,
      inServiceMw: it * perIt,
      availableMw: available,
    };
  });
}

export function coolingWaterGallons(
  architecture: CoolingArchitecture,
  annualItGwh: number,
  roomOverhead: number
): number | null {
  if (!Number.isFinite(annualItGwh) || !Number.isFinite(roomOverhead)) return null;
  if (architecture !== "water") return 0;
  const heatKwh = annualItGwh * 1e6 * (1 + roomOverhead);
  return (heatKwh / KW_PER_TON) * GAL_PER_HOUR_PER_TON;
}

export function industrialRate(state: string): number | null {
  const rate = factors.electricity.industrialUsdPerKwh[state as keyof typeof factors.electricity.industrialUsdPerKwh];
  return typeof rate === "number" && Number.isFinite(rate) ? rate : null;
}

export function emissionFactor(state: string): number | null {
  const rate = factors.emissions.lbCo2PerMwh[state as keyof typeof factors.emissions.lbCo2PerMwh];
  return typeof rate === "number" && Number.isFinite(rate) ? rate : null;
}

export function annualEnergyCostUsd(annualGwh: number, state: string): number | null {
  const rate = industrialRate(state);
  if (rate == null || !Number.isFinite(annualGwh)) return null;
  return annualGwh * 1e6 * rate;
}

export function annualCo2Tonnes(annualGwh: number, state: string): number | null {
  const factor = emissionFactor(state);
  if (factor == null || !Number.isFinite(annualGwh)) return null;
  return (annualGwh * 1000 * factor) / LB_PER_TONNE;
}

export function distanceMiles(
  lat1: number | null,
  lng1: number | null,
  lat2: number | null,
  lng2: number | null
): number | null {
  if (
    lat1 == null ||
    lng1 == null ||
    lat2 == null ||
    lng2 == null ||
    ![lat1, lng1, lat2, lng2].every((n) => Number.isFinite(n))
  ) {
    return null;
  }
  const r = 6371;
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dphi = ((lat2 - lat1) * Math.PI) / 180;
  const dlmb = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dphi / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dlmb / 2) ** 2;
  const km = 2 * r * Math.asin(Math.sqrt(Math.min(1, a)));
  return km * 0.621371192;
}

export function stationMiles(site: Substation, station: ClimateStation | null): number | null {
  if (!station) return null;
  return distanceMiles(site.lat, site.lng, station.lat, station.lng);
}

export function droughtScore(site: Substation): number | null {
  const value = site.hazards?.drought;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function finiteOrNull(n: number | null | undefined): number | null {
  return n != null && Number.isFinite(n) ? n : null;
}

export function peakMatchesChart(flows: EnergyFlows, chartPeakMw: number): boolean {
  return Number.isFinite(flows.peakFacilityMw) && Math.abs(flows.peakFacilityMw - chartPeakMw) < 1e-9;
}

export type AssumptionRow = {
  key: string;
  label: string;
  unit: string;
  value: string;
  source: string;
  editable: boolean;
  min: number;
  max: number;
};

export function assumptionRows(
  values: AssumptionValues,
  draft: {
    roomOverhead?: string;
    electricalLoss?: string;
    transportFree?: string;
    transportMechanical?: string;
    secondLawEfficiency?: string;
    copMin?: string;
    copMax?: string;
    freeCoolingApproachF?: string;
    freeCoolingSetpointF?: string;
    evaporatorF?: string;
    condenserApproachF?: string;
  }
): AssumptionRow[] {
  const shown = (key: keyof typeof draft, fallback: number) =>
    draft[key] != null && draft[key] !== "" ? (draft[key] as string) : String(fallback);
  return [
    {
      key: "roomOverhead",
      label: "Room overhead",
      unit: "fraction of IT",
      value: shown("roomOverhead", values.roomOverhead),
      source: "Lighting and other hall loads the cooling plant still sees. Planning assumption, 0.02.",
      editable: true,
      min: 0,
      max: 0.3,
    },
    {
      key: "electricalLoss",
      label: "UPS and distribution loss",
      unit: "fraction of IT",
      value: shown("electricalLoss", values.electricalLoss),
      source:
        "ENERGY STAR high-load double-conversion UPS is about 96% efficient. This 0.06 also includes distribution. Not divided by COP. https://www.energystar.gov/products/data_center_equipment/uninterruptible_power_supplies",
      editable: true,
      min: 0,
      max: 0.25,
    },
    {
      key: "transportFree",
      label: "Fans and pumps, economizer",
      unit: "fraction of IT",
      value: shown("transportFree", values.transportFree),
      source: "Planning assumption while the compressor is off, 0.04.",
      editable: true,
      min: 0,
      max: 0.3,
    },
    {
      key: "transportMechanical",
      label: "Fans, pumps, and tower or condenser fans",
      unit: "fraction of IT",
      value: shown("transportMechanical", values.transportMechanical),
      source: "Planning assumption while the compressor runs, 0.08.",
      editable: true,
      min: 0,
      max: 0.3,
    },
    {
      key: "secondLawEfficiency",
      label: "Second-law efficiency",
      unit: "fraction of Carnot",
      value: shown("secondLawEfficiency", values.secondLawEfficiency),
      source: "Vapor-compression machines commonly land between about 0.45 and 0.65 of Carnot. This screen uses 0.50.",
      editable: true,
      min: 0.2,
      max: 0.8,
    },
    {
      key: "copMin",
      label: "COP minimum",
      unit: "—",
      value: shown("copMin", values.copMin),
      source: "Catalog machines. COP 2 is about 1.76 kW/ton.",
      editable: true,
      min: 1,
      max: 20,
    },
    {
      key: "copMax",
      label: "COP maximum",
      unit: "—",
      value: shown("copMax", values.copMax),
      source: "Catalog machines. COP 8 is about 0.44 kW/ton.",
      editable: true,
      min: 1,
      max: 20,
    },
    {
      key: "freeCoolingApproachF",
      label: "Economizer approach",
      unit: "°F",
      value: shown("freeCoolingApproachF", values.freeCoolingApproachF),
      source: "Planning approach for the selected plant. Free cooling when outdoor plus this is at or below the setpoint.",
      editable: true,
      min: 0,
      max: 40,
    },
    {
      key: "freeCoolingSetpointF",
      label: "Economizer setpoint",
      unit: "°F",
      value: shown("freeCoolingSetpointF", values.freeCoolingSetpointF),
      source: "Planning setpoint for the selected plant.",
      editable: true,
      min: 0,
      max: 120,
    },
    {
      key: "evaporatorF",
      label: "Evaporator",
      unit: "°F",
      value: shown("evaporatorF", values.evaporatorF),
      source: "Refrigerant evaporator temperature for the selected plant.",
      editable: true,
      min: 0,
      max: 120,
    },
    {
      key: "condenserApproachF",
      label: "Condenser approach",
      unit: "°F",
      value: shown("condenserApproachF", values.condenserApproachF),
      source: "Added to the tracked outdoor temperature to get the condenser.",
      editable: true,
      min: 0,
      max: 40,
    },
  ];
}
