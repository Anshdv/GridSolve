// Screening energy balance for a data-center IT load at a climate station.
// Every term is algebraic: binned outdoor temperature, a Carnot chiller with a
// named second-law efficiency, and fixed loss fractions. There is no trained
// model. Peak facility MW is the nameplate on the warmest bin, not an ASHRAE
// design day and not a metered PUE.

import type { ClimateBin, ClimateStation } from "./climate";
import { MW_MAX, writeScenarioSearch, type ScenarioDraft } from "./scenario";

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

/** IT nameplate choices on the energy screen. Queued MW is never one of them. */
export const IT_PRESETS = [20, 50, 100, 300] as const;

/** Used only when the energy page is opened with no `it` param. */
export const ENERGY_PAGE_IT_DEFAULT = "100";

export type AssumptionDraft = {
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
};

export type EnergyDraft = {
  architecture: CoolingArchitecture;
  utilization: string;
  /** IT nameplate. Blank means no load yet — not the queue target. */
  itMw: string;
  /** IT megawatts added each year after the nameplate. Blank draws no ramp. */
  rampMw?: string;
  assumptions?: AssumptionDraft;
};

export const DEFAULT_ENERGY: EnergyDraft = {
  architecture: "air",
  utilization: String(UTILIZATION_DEFAULT),
  itMw: "",
  rampMw: "",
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

const ASSUMPTION_PARAMS: readonly [keyof AssumptionDraft, string][] = [
  ["roomOverhead", "oh"],
  ["electricalLoss", "loss"],
  ["transportFree", "tfree"],
  ["transportMechanical", "tmech"],
  ["secondLawEfficiency", "eta"],
  ["copMin", "cmin"],
  ["copMax", "cmax"],
  ["freeCoolingApproachF", "fca"],
  ["freeCoolingSetpointF", "fcs"],
  ["evaporatorF", "evap"],
  ["condenserApproachF", "capp"],
];

export function defaultAssumptionDraft(architecture: CoolingArchitecture): Required<AssumptionDraft> {
  const plant = ARCHITECTURES[architecture];
  return {
    roomOverhead: String(ROOM_OVERHEAD),
    electricalLoss: String(ELECTRICAL_LOSS),
    transportFree: String(TRANSPORT_FREE),
    transportMechanical: String(TRANSPORT_MECHANICAL),
    secondLawEfficiency: String(SECOND_LAW_EFFICIENCY),
    copMin: String(COP_MIN),
    copMax: String(COP_MAX),
    freeCoolingApproachF: String(plant.freeCoolingApproachF),
    freeCoolingSetpointF: String(plant.freeCoolingSetpointF),
    evaporatorF: String(plant.evaporatorF),
    condenserApproachF: String(plant.condenserApproachF),
  };
}

export function energyFromSearch(params: URLSearchParams): EnergyDraft {
  const arch = params.get("arch");
  const architecture = ARCH_IDS.includes(arch as CoolingArchitecture)
    ? (arch as CoolingArchitecture)
    : DEFAULT_ENERGY.architecture;
  const util = params.get("util");
  const assumptions: AssumptionDraft = {};
  for (const [key, param] of ASSUMPTION_PARAMS) {
    const value = params.get(param);
    if (value != null && value.trim() !== "") assumptions[key] = value;
  }
  return {
    architecture,
    utilization: util != null && util.trim() !== "" ? util : DEFAULT_ENERGY.utilization,
    itMw: params.get("it") ?? "",
    rampMw: params.get("ramp") ?? "",
    assumptions,
  };
}

function draftsPath(
  path: string,
  siteId: string,
  scenario: ScenarioDraft,
  energy: EnergyDraft
): string {
  const url = new URL(path, "http://local");
  url.searchParams.set("site", siteId);
  writeScenarioSearch(url, scenario);
  writeEnergySearch(url, energy);
  return `${url.pathname}${url.search}`;
}

/** Explorer, reopened on this substation with the current load and energy drafts. */
export function explorerSitePath(
  siteId: string,
  scenario: ScenarioDraft,
  energy: EnergyDraft
): string {
  return draftsPath("/explorer", siteId, scenario, energy);
}

/** Facility energy page for one substation. */
export function energyPagePath(
  siteId: string,
  scenario: ScenarioDraft,
  energy: EnergyDraft
): string {
  return draftsPath("/explorer/energy", siteId, scenario, energy);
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
  const ramp = draft.rampMw?.trim() ?? "";
  if (ramp) url.searchParams.set("ramp", ramp);
  else url.searchParams.delete("ramp");
  const defaults = defaultAssumptionDraft(draft.architecture);
  for (const [key, param] of ASSUMPTION_PARAMS) {
    const value = draft.assumptions?.[key]?.trim() ?? "";
    if (value && value !== defaults[key]) url.searchParams.set(param, value);
    else url.searchParams.delete(param);
  }
}

/** Three significant figures. Null, NaN, and non-finite values are an em dash. */
export function formatSig(value: number | null | undefined, figures = 3): string {
  if (value == null || !Number.isFinite(value)) return "—";
  if (value === 0) return "0";
  const precise = value.toPrecision(figures);
  if (/e/i.test(precise)) {
    return Number(precise).toLocaleString("en-US", { maximumSignificantDigits: figures });
  }
  const negative = precise.startsWith("-");
  const body = negative ? precise.slice(1) : precise;
  const [intPart, frac] = body.split(".");
  const grouped = Number(intPart).toLocaleString("en-US");
  const text = frac != null ? `${grouped}.${frac}` : grouped;
  return negative ? `-${text}` : text;
}

export function formatUsd(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const n = Number(value.toPrecision(3));
  return n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: Math.abs(n) >= 1000 ? 0 : 2,
  });
}

export function formatMw(n: number): string {
  const rounded = Math.round(n * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function fahrenheitToKelvin(f: number): number {
  return ((f - 32) * 5) / 9 + 273.15;
}

export type AssumptionValues = {
  roomOverhead: number;
  electricalLoss: number;
  transportFree: number;
  transportMechanical: number;
  secondLawEfficiency: number;
  copMin: number;
  copMax: number;
  freeCoolingApproachF: number;
  freeCoolingSetpointF: number;
  evaporatorF: number;
  condenserApproachF: number;
};

/** Shifts around the edited base. Low uses less facility power; high uses more. IT does not move. */
export const RANGE_SHIFT = {
  low: {
    roomOverhead: -0.01,
    electricalLoss: -0.02,
    transportFree: -0.015,
    transportMechanical: -0.03,
    secondLawEfficiency: 0.15,
  },
  high: {
    roomOverhead: 0.02,
    electricalLoss: 0.03,
    transportFree: 0.02,
    transportMechanical: 0.04,
    secondLawEfficiency: -0.15,
  },
} as const;

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function readNumber(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number
): number | string {
  if (raw == null || raw.trim() === "") return fallback;
  if (!/^-?\d+(\.\d+)?$/.test(raw.trim())) return "invalid";
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max) return "invalid";
  return n;
}

export function resolveAssumptions(
  architecture: CoolingArchitecture,
  draft?: AssumptionDraft
): AssumptionValues | string {
  const defaults = defaultAssumptionDraft(architecture);
  const roomOverhead = readNumber(draft?.roomOverhead, Number(defaults.roomOverhead), 0, 0.3);
  const electricalLoss = readNumber(draft?.electricalLoss, Number(defaults.electricalLoss), 0, 0.25);
  const transportFree = readNumber(draft?.transportFree, Number(defaults.transportFree), 0, 0.3);
  const transportMechanical = readNumber(
    draft?.transportMechanical,
    Number(defaults.transportMechanical),
    0,
    0.3
  );
  const secondLawEfficiency = readNumber(
    draft?.secondLawEfficiency,
    Number(defaults.secondLawEfficiency),
    0.2,
    0.8
  );
  const copMin = readNumber(draft?.copMin, Number(defaults.copMin), 1, 20);
  const copMax = readNumber(draft?.copMax, Number(defaults.copMax), 1, 20);
  const freeCoolingApproachF = readNumber(
    draft?.freeCoolingApproachF,
    Number(defaults.freeCoolingApproachF),
    0,
    40
  );
  const freeCoolingSetpointF = readNumber(
    draft?.freeCoolingSetpointF,
    Number(defaults.freeCoolingSetpointF),
    0,
    120
  );
  const evaporatorF = readNumber(draft?.evaporatorF, Number(defaults.evaporatorF), 0, 120);
  const condenserApproachF = readNumber(
    draft?.condenserApproachF,
    Number(defaults.condenserApproachF),
    0,
    40
  );
  const values = [
    roomOverhead,
    electricalLoss,
    transportFree,
    transportMechanical,
    secondLawEfficiency,
    copMin,
    copMax,
    freeCoolingApproachF,
    freeCoolingSetpointF,
    evaporatorF,
    condenserApproachF,
  ];
  if (values.some((value) => value === "invalid")) {
    return "One assumption is outside the range listed beside it.";
  }
  if (typeof copMin === "number" && typeof copMax === "number" && copMin > copMax) {
    return "COP minimum cannot be above COP maximum.";
  }
  return {
    roomOverhead: roomOverhead as number,
    electricalLoss: electricalLoss as number,
    transportFree: transportFree as number,
    transportMechanical: transportMechanical as number,
    secondLawEfficiency: secondLawEfficiency as number,
    copMin: copMin as number,
    copMax: copMax as number,
    freeCoolingApproachF: freeCoolingApproachF as number,
    freeCoolingSetpointF: freeCoolingSetpointF as number,
    evaporatorF: evaporatorF as number,
    condenserApproachF: condenserApproachF as number,
  };
}

/** Shared losses stay. Plant setpoints stay with the architecture they belong to. */
export function assumptionsForArchitecture(
  selected: CoolingArchitecture,
  target: CoolingArchitecture,
  values: AssumptionValues
): AssumptionValues {
  if (selected === target) return values;
  const plant = ARCHITECTURES[target];
  return {
    ...values,
    freeCoolingApproachF: plant.freeCoolingApproachF,
    freeCoolingSetpointF: plant.freeCoolingSetpointF,
    evaporatorF: plant.evaporatorF,
    condenserApproachF: plant.condenserApproachF,
  };
}

export function shiftAssumptions(
  base: AssumptionValues,
  direction: "low" | "high"
): AssumptionValues {
  const shift = RANGE_SHIFT[direction];
  return {
    ...base,
    roomOverhead: clamp(base.roomOverhead + shift.roomOverhead, 0, 0.3),
    electricalLoss: clamp(base.electricalLoss + shift.electricalLoss, 0, 0.25),
    transportFree: clamp(base.transportFree + shift.transportFree, 0, 0.3),
    transportMechanical: clamp(base.transportMechanical + shift.transportMechanical, 0, 0.3),
    secondLawEfficiency: clamp(base.secondLawEfficiency + shift.secondLawEfficiency, 0.2, 0.8),
  };
}

export function isFreeCooling(
  outdoorF: number,
  architecture: CoolingArchitecture,
  assumptions?: AssumptionValues
): boolean {
  const spec = assumptions ?? resolveAssumptions(architecture);
  if (typeof spec === "string") return false;
  return outdoorF + spec.freeCoolingApproachF <= spec.freeCoolingSetpointF;
}

/** Null when the compressor is off: free cooling, or no positive lift. */
export function chillerCop(
  outdoorF: number,
  architecture: CoolingArchitecture,
  assumptions?: AssumptionValues
): number | null {
  const spec = assumptions ?? (resolveAssumptions(architecture) as AssumptionValues);
  if (isFreeCooling(outdoorF, architecture, spec)) return null;
  const tCold = fahrenheitToKelvin(spec.evaporatorF);
  const tHot = fahrenheitToKelvin(outdoorF + spec.condenserApproachF);
  const lift = tHot - tCold;
  if (lift <= 0) return null;
  const cop = spec.secondLawEfficiency * (tCold / lift);
  return Math.min(spec.copMax, Math.max(spec.copMin, cop));
}

export function binOutdoorF(bin: ClimateBin, architecture: CoolingArchitecture): number {
  return ARCHITECTURES[architecture].outdoor === "wet-bulb" ? bin.wbF : bin.dbF;
}

/** Power drawn from the substation, split by what it serves. Same unit as `it`. */
export type FlowShares = {
  it: number;
  cooling: number;
  transport: number;
  loss: number;
  total: number;
};

export type EnergyFlows = EnergyResult & {
  /** Average-year energy by use, GWh. Utilization scales every share. */
  annual: FlowShares;
  /** Nameplate power by use on the peak bin, MW. Utilization does not enter. */
  peak: FlowShares;
  peakCop: number | null;
  peakFreeCooling: boolean;
};

export function powerSplit(
  itMw: number,
  outdoorF: number,
  architecture: CoolingArchitecture,
  assumptions?: AssumptionValues
): FlowShares & { cop: number | null; freeCooling: boolean } {
  const spec = assumptions ?? (resolveAssumptions(architecture) as AssumptionValues);
  const cop = chillerCop(outdoorF, architecture, spec);
  const freeCooling = cop == null;
  const it = itMw;
  const cooling = freeCooling ? 0 : (itMw * (1 + spec.roomOverhead)) / cop;
  const transport = itMw * (freeCooling ? spec.transportFree : spec.transportMechanical);
  const loss = itMw * spec.electricalLoss;
  return {
    it,
    cooling,
    transport,
    loss,
    total: it + cooling + transport + loss,
    cop,
    freeCooling,
  };
}

export type LoadBin = {
  dbF: number;
  /** Temperature the architecture tracks, °F. */
  outdoorF: number;
  /** Hours in the average year, rescaled to 8,760. */
  hours: number;
  facilityMw: number;
  coolingMw: number;
  freeCooling: boolean;
};

/** Nameplate facility power in each outdoor bin. Utilization does not enter. */
export function loadProfile(
  itMw: number,
  architecture: CoolingArchitecture,
  station: ClimateStation,
  assumptions?: AssumptionValues
): LoadBin[] {
  const weight = station.bins.reduce((sum, bin) => sum + bin.hours, 0);
  return [...station.bins]
    .filter((bin) => bin.hours > 0)
    .sort((a, b) => a.dbF - b.dbF)
    .map((bin) => {
      const outdoorF = binOutdoorF(bin, architecture);
      const split = powerSplit(itMw, outdoorF, architecture, assumptions);
      return {
        dbF: bin.dbF,
        outdoorF,
        hours: weight > 0 ? (bin.hours / weight) * HOURS_PER_YEAR : 0,
        facilityMw: split.total,
        coolingMw: split.cooling,
        freeCooling: split.freeCooling,
      };
    });
}

export function facilityPowerMw(
  itMw: number,
  outdoorF: number,
  architecture: CoolingArchitecture,
  assumptions?: AssumptionValues
): { mw: number; cop: number | null; freeCooling: boolean } {
  const split = powerSplit(itMw, outdoorF, architecture, assumptions);
  return { mw: split.total, cop: split.cop, freeCooling: split.freeCooling };
}

function emptyShares(): FlowShares {
  return { it: 0, cooling: 0, transport: 0, loss: 0, total: 0 };
}

function addShares(into: FlowShares, part: FlowShares, hours: number) {
  into.it += (part.it * hours) / 1000;
  into.cooling += (part.cooling * hours) / 1000;
  into.transport += (part.transport * hours) / 1000;
  into.loss += (part.loss * hours) / 1000;
  into.total += (part.total * hours) / 1000;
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

/** IT nameplate from the energy draft only. The queue target is not a fallback. */
export function resolveItMw(
  energy: EnergyDraft,
  _scenario?: ScenarioDraft
): number | "empty" | "invalid" {
  return parsePositive(energy.itMw, MW_MAX);
}

/**
 * Null when no IT load is entered.
 * A string when the draft or the station cannot be evaluated.
 */
export function evaluateFlows(
  itMw: number | null,
  architecture: CoolingArchitecture,
  utilization: number,
  station: ClimateStation | null,
  assumptions?: AssumptionValues
): EnergyFlows | string | null {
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
  const annual = emptyShares();
  let freeCoolingHours = 0;
  for (const bin of station.bins) {
    const hours = (bin.hours / weight) * HOURS_PER_YEAR;
    const part = powerSplit(itAnnual, binOutdoorF(bin, architecture), architecture, assumptions);
    addShares(annual, part, hours);
    if (part.freeCooling) freeCoolingHours += hours;
  }
  const itMwh = itAnnual * HOURS_PER_YEAR;
  const warm = peakBin(station.bins);
  const peakSplit = powerSplit(itMw, binOutdoorF(warm, architecture), architecture, assumptions);
  const peak: FlowShares = {
    it: peakSplit.it,
    cooling: peakSplit.cooling,
    transport: peakSplit.transport,
    loss: peakSplit.loss,
    total: peakSplit.total,
  };

  return {
    itMw,
    utilization,
    architecture,
    annualPue: (annual.total * 1000) / itMwh,
    peakPue: peak.total / itMw,
    annualGwh: annual.total,
    peakFacilityMw: peak.total,
    freeCoolingHours,
    stationId: station.id,
    warmestBinF: warm.dbF,
    annual,
    peak,
    peakCop: peakSplit.cop,
    peakFreeCooling: peakSplit.freeCooling,
  };
}

export function evaluateEnergy(
  itMw: number | null,
  architecture: CoolingArchitecture,
  utilization: number,
  station: ClimateStation | null
): EnergyResult | string | null {
  return evaluateFlows(itMw, architecture, utilization, station);
}

export function evaluateFlowsDraft(
  scenario: ScenarioDraft,
  energy: EnergyDraft,
  station: ClimateStation | null
): EnergyFlows | string | null {
  const it = resolveItMw(energy, scenario);
  if (it === "empty") return null;
  if (it === "invalid") {
    return `Enter an IT load between 0 and ${MW_MAX.toLocaleString()} MW.`;
  }
  const utilization = parseUtilization(energy.utilization);
  if (utilization === "invalid") {
    return "Utilization must be greater than 0 and at most 1.";
  }
  const assumptions = resolveAssumptions(energy.architecture, energy.assumptions);
  if (typeof assumptions === "string") return assumptions;
  return evaluateFlows(it, energy.architecture, utilization, station, assumptions);
}

export type EnergyBand = {
  low: EnergyFlows;
  base: EnergyFlows;
  high: EnergyFlows;
};

/** Base case plus the low and high facility-power cases. Null or a string matches evaluateFlows. */
export function evaluateBand(
  itMw: number | null,
  architecture: CoolingArchitecture,
  utilization: number,
  station: ClimateStation | null,
  assumptions?: AssumptionValues
): EnergyBand | string | null {
  const spec = assumptions ?? (resolveAssumptions(architecture) as AssumptionValues);
  const base = evaluateFlows(itMw, architecture, utilization, station, spec);
  if (base == null || typeof base === "string") return base;
  const low = evaluateFlows(itMw, architecture, utilization, station, shiftAssumptions(spec, "low"));
  const high = evaluateFlows(itMw, architecture, utilization, station, shiftAssumptions(spec, "high"));
  if (low == null || typeof low === "string" || high == null || typeof high === "string") {
    return { low: base, base, high: base };
  }
  return { low, base, high };
}

/** The printed range always brackets the base case. */
export function envelope(base: number, low: number, high: number): { low: number; base: number; high: number } {
  const finite = [low, base, high].filter((n) => Number.isFinite(n));
  if (finite.length === 0 || !Number.isFinite(base)) {
    return { low: Number.NaN, base: Number.NaN, high: Number.NaN };
  }
  return { low: Math.min(...finite), base, high: Math.max(...finite) };
}

export function evaluateEnergyDraft(
  scenario: ScenarioDraft,
  energy: EnergyDraft,
  station: ClimateStation | null
): EnergyResult | string | null {
  return evaluateFlowsDraft(scenario, energy, station);
}
