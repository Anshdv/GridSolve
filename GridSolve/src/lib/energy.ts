// Screening energy balance for a data-center IT load at a climate station.
// Every term is algebraic: binned outdoor temperature, a Carnot chiller with a
// named second-law efficiency, and fixed loss fractions. There is no trained
// model. Peak facility MW is the nameplate on the warmest bin, not an ASHRAE
// design day and not a metered PUE.

import type { ClimateBin, ClimateStation } from "./climate";
import { MW_MAX, type ScenarioDraft } from "./scenario";

export const HOURS_PER_YEAR = 8760;

/** Bins rarer than this do not set the peak. One hour in the average year. */
export const PEAK_BIN_MIN_HOURS = 1;

/**
 * Non-IT heat in the hall, as a fraction of IT power.
 * Lighting and other room loads that the cooling plant still sees.
 */
export const ROOM_OVERHEAD = 0.02;

/**
 * UPS and distribution losses, as a fraction of IT power.
 * A high-load double-conversion UPS near 96% efficient (ENERGY STAR) leaves
 * about 4% in the UPS; the rest of this 6% is distribution. These losses are
 * not divided by the chiller COP.
 * https://www.energystar.gov/products/data_center_equipment/uninterruptible_power_supplies
 */
export const ELECTRICAL_LOSS = 0.06;

/** Fans and pumps while the compressor is off, as a fraction of IT power. */
export const TRANSPORT_FREE = 0.04;

/** Fans, pumps, and condenser or tower auxiliaries while the compressor runs. */
export const TRANSPORT_MECHANICAL = 0.08;

/**
 * Real COP / Carnot COP. Vapor-compression chillers commonly land between
 * about 0.45 and 0.65 of Carnot at design lift. This screen uses 0.50.
 */
export const SECOND_LAW_EFFICIENCY = 0.5;

/** Catalog machines sit near this band. 1 ton ≈ 3.517 kW, so COP 8 is about 0.44 kW/ton and COP 2 is about 1.76 kW/ton. */
export const COP_MIN = 2;
export const COP_MAX = 8;

export const UTILIZATION_DEFAULT = 0.9;

export const ENERGY_MODEL = {
  temperature:
    "NOAA Integrated Surface Database, ISD-Lite hourly air temperature and dew point. Public domain. Wet-bulb from Stull (2011).",
  carnot:
    "COP = 0.50 × T_cold / (T_hot − T_cold), absolute temperature, clamped to 2–8.",
  boundary:
    "A planning estimate. Not a metered PUE, not a CFD result, not a trained model, and not an interconnection study.",
} as const;

export type CoolingArchitecture = "air" | "water" | "liquid";

type ArchitectureSpec = {
  id: CoolingArchitecture;
  label: string;
  detail: string;
  outdoor: "dry-bulb" | "wet-bulb";
  /** Free cooling when outdoor + this approach is at or below the setpoint. */
  freeCoolingApproachF: number;
  freeCoolingSetpointF: number;
  /** Refrigerant evaporator, °F. */
  evaporatorF: number;
  /** Added to the tracked outdoor temperature to get the condenser, °F. */
  condenserApproachF: number;
};

export const ARCHITECTURES: Record<CoolingArchitecture, ArchitectureSpec> = {
  air: {
    id: "air",
    label: "Air-cooled",
    detail: "Air-cooled chiller. Condenser tracks dry-bulb.",
    outdoor: "dry-bulb",
    freeCoolingApproachF: 5,
    freeCoolingSetpointF: 65,
    evaporatorF: 45,
    condenserApproachF: 15,
  },
  water: {
    id: "water",
    label: "Water-cooled",
    detail: "Water-cooled chiller. Condenser tracks wet-bulb through a tower approach.",
    outdoor: "wet-bulb",
    freeCoolingApproachF: 7,
    freeCoolingSetpointF: 55,
    evaporatorF: 45,
    condenserApproachF: 10,
  },
  liquid: {
    id: "liquid",
    label: "Liquid",
    detail: "Liquid cooling with a dry cooler and a warmer facility-water loop.",
    outdoor: "dry-bulb",
    freeCoolingApproachF: 10,
    freeCoolingSetpointF: 90,
    evaporatorF: 80,
    condenserApproachF: 15,
  },
};

export const ARCHITECTURE_LIST = [
  ARCHITECTURES.air,
  ARCHITECTURES.water,
  ARCHITECTURES.liquid,
] as const;

export type EnergyDraft = {
  architecture: CoolingArchitecture;
  utilization: string;
  /**
   * When set, IT nameplate stays here after peak facility MW is copied onto
   * the queue target. Blank means the target load is the IT nameplate.
   */
  itMw: string;
};

export const DEFAULT_ENERGY: EnergyDraft = {
  architecture: "air",
  utilization: String(UTILIZATION_DEFAULT),
  itMw: "",
};

export type EnergyResult = {
  itMw: number;
  utilization: number;
  architecture: CoolingArchitecture;
  annualPue: number;
  peakPue: number;
  annualGwh: number;
  peakFacilityMw: number;
  freeCoolingHours: number;
  stationId: string;
  /** Midpoint of the bin that sets the peak, °F. */
  warmestBinF: number;
};

const ARCH_IDS: readonly CoolingArchitecture[] = ["air", "water", "liquid"];

export function energyFromSearch(params: URLSearchParams): EnergyDraft {
  const arch = params.get("arch");
  const architecture = ARCH_IDS.includes(arch as CoolingArchitecture)
    ? (arch as CoolingArchitecture)
    : DEFAULT_ENERGY.architecture;
  const util = params.get("util");
  return {
    architecture,
    utilization: util != null && util.trim() !== "" ? util : DEFAULT_ENERGY.utilization,
    itMw: params.get("it") ?? "",
  };
}

export function writeEnergySearch(url: URL, draft: EnergyDraft) {
  if (draft.architecture !== DEFAULT_ENERGY.architecture) {
    url.searchParams.set("arch", draft.architecture);
  } else {
    url.searchParams.delete("arch");
  }
  const util = draft.utilization.trim();
  if (util && util !== DEFAULT_ENERGY.utilization) url.searchParams.set("util", util);
  else url.searchParams.delete("util");
  const it = draft.itMw.trim();
  if (it) url.searchParams.set("it", it);
  else url.searchParams.delete("it");
}

export function formatMw(n: number): string {
  const rounded = Math.round(n * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function fahrenheitToKelvin(f: number): number {
  return ((f - 32) * 5) / 9 + 273.15;
}

export function isFreeCooling(
  outdoorF: number,
  architecture: CoolingArchitecture
): boolean {
  const spec = ARCHITECTURES[architecture];
  return outdoorF + spec.freeCoolingApproachF <= spec.freeCoolingSetpointF;
}

/** Null when the compressor is off: free cooling, or no positive lift. */
export function chillerCop(
  outdoorF: number,
  architecture: CoolingArchitecture
): number | null {
  if (isFreeCooling(outdoorF, architecture)) return null;
  const spec = ARCHITECTURES[architecture];
  const tCold = fahrenheitToKelvin(spec.evaporatorF);
  const tHot = fahrenheitToKelvin(outdoorF + spec.condenserApproachF);
  const lift = tHot - tCold;
  if (lift <= 0) return null;
  const cop = SECOND_LAW_EFFICIENCY * (tCold / lift);
  return Math.min(COP_MAX, Math.max(COP_MIN, cop));
}

export function binOutdoorF(bin: ClimateBin, architecture: CoolingArchitecture): number {
  return ARCHITECTURES[architecture].outdoor === "wet-bulb" ? bin.wbF : bin.dbF;
}

export function facilityPowerMw(
  itMw: number,
  outdoorF: number,
  architecture: CoolingArchitecture
): { mw: number; cop: number | null; freeCooling: boolean } {
  const cop = chillerCop(outdoorF, architecture);
  const freeCooling = cop == null;
  const chiller = freeCooling ? 0 : (itMw * (1 + ROOM_OVERHEAD)) / cop;
  const transport = itMw * (freeCooling ? TRANSPORT_FREE : TRANSPORT_MECHANICAL);
  const loss = itMw * ELECTRICAL_LOSS;
  return { mw: itMw + chiller + transport + loss, cop, freeCooling };
}

function peakBin(bins: ClimateBin[]): ClimateBin {
  const eligible = bins.filter((bin) => bin.hours >= PEAK_BIN_MIN_HOURS);
  const pool = eligible.length > 0 ? eligible : bins;
  return pool.reduce((best, bin) => (bin.dbF > best.dbF ? bin : best));
}

function parsePositive(raw: string, max: number): number | "empty" | "invalid" {
  const t = raw.trim();
  if (t === "") return "empty";
  if (!/^\d+(\.\d+)?$/.test(t)) return "invalid";
  const n = Number(t);
  if (!Number.isFinite(n) || n <= 0 || n > max) return "invalid";
  return n;
}

export function parseUtilization(raw: string): number | "invalid" {
  const parsed = parsePositive(raw, 1);
  return parsed === "empty" ? "invalid" : parsed;
}

/** IT nameplate: the pinned figure, or the queue target when nothing is pinned. */
export function resolveItMw(
  energy: EnergyDraft,
  scenario: ScenarioDraft
): number | "empty" | "invalid" {
  const raw = energy.itMw.trim() !== "" ? energy.itMw : scenario.targetMw;
  return parsePositive(raw, MW_MAX);
}

/**
 * Null when no IT load is entered.
 * A string when the draft or the station cannot be evaluated.
 */
export function evaluateEnergy(
  itMw: number | null,
  architecture: CoolingArchitecture,
  utilization: number,
  station: ClimateStation | null
): EnergyResult | string | null {
  if (itMw == null) return null;
  if (!Number.isFinite(itMw) || itMw <= 0 || itMw > MW_MAX) {
    return `Enter an IT load between 0 and ${MW_MAX.toLocaleString()} MW.`;
  }
  if (!Number.isFinite(utilization) || utilization <= 0 || utilization > 1) {
    return "Utilization must be greater than 0 and at most 1.";
  }
  if (!station || station.bins.length === 0) {
    return "No climate station for this site.";
  }

  const weight = station.bins.reduce((sum, bin) => sum + bin.hours, 0);
  if (weight <= 0) return "No climate station for this site.";

  const itAnnual = itMw * utilization;
  let facilityMwh = 0;
  let freeCoolingHours = 0;
  for (const bin of station.bins) {
    const hours = (bin.hours / weight) * HOURS_PER_YEAR;
    const part = facilityPowerMw(itAnnual, binOutdoorF(bin, architecture), architecture);
    facilityMwh += part.mw * hours;
    if (part.freeCooling) freeCoolingHours += hours;
  }
  const itMwh = itAnnual * HOURS_PER_YEAR;
  const warm = peakBin(station.bins);
  const peak = facilityPowerMw(itMw, binOutdoorF(warm, architecture), architecture);

  return {
    itMw,
    utilization,
    architecture,
    annualPue: facilityMwh / itMwh,
    peakPue: peak.mw / itMw,
    annualGwh: facilityMwh / 1000,
    peakFacilityMw: peak.mw,
    freeCoolingHours,
    stationId: station.id,
    warmestBinF: warm.dbF,
  };
}

export function evaluateEnergyDraft(
  scenario: ScenarioDraft,
  energy: EnergyDraft,
  station: ClimateStation | null
): EnergyResult | string | null {
  const it = resolveItMw(energy, scenario);
  if (it === "empty") return null;
  if (it === "invalid") {
    return `Enter an IT load between 0 and ${MW_MAX.toLocaleString()} MW.`;
  }
  const utilization = parseUtilization(energy.utilization);
  if (utilization === "invalid") {
    return "Utilization must be greater than 0 and at most 1.";
  }
  return evaluateEnergy(it, energy.architecture, utilization, station);
}
