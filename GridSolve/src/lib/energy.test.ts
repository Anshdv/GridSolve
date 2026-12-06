import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ClimateStation } from "./climate";
import type { TwoAxisScore } from "./scores";
import type { ScoredSubstation } from "./siteScore";
import { buildCatalogCsv } from "./exportCatalogCsv";
import {
  COP_MAX,
  COP_MIN,
  ELECTRICAL_LOSS,
  ROOM_OVERHEAD,
  SECOND_LAW_EFFICIENCY,
  TRANSPORT_FREE,
  TRANSPORT_MECHANICAL,
  chillerCop,
  evaluateEnergy,
  evaluateEnergyDraft,
  evaluateFlows,
  loadProfile,
  powerSplit,
  type EnergyResult,
} from "./energy";
import { EMPTY_SCENARIO } from "./scenario";

function kelvin(f: number): number {
  return ((f - 32) * 5) / 9 + 273.15;
}

function station(
  id: string,
  bins: ClimateStation["bins"]
): ClimateStation {
  return {
    id,
    name: id,
    lat: 0,
    lng: 0,
    yearStart: 2019,
    yearEnd: 2024,
    observations: 50000,
    shortRecord: false,
    bins,
  };
}

function mustResult(value: EnergyResult | string | null): EnergyResult {
  if (value == null || typeof value === "string") {
    throw new Error(typeof value === "string" ? value : "expected a result");
  }
  return value;
}

function close(actual: number, expected: number) {
  assert.ok(
    Math.abs(actual - expected) < 1e-9,
    `${actual} is not within 1e-9 of ${expected}`
  );
}

function pue(cop: number | null, free: boolean): number {
  if (free || cop == null) return 1 + ELECTRICAL_LOSS + TRANSPORT_FREE;
  return 1 + (1 + ROOM_OVERHEAD) / cop + TRANSPORT_MECHANICAL + ELECTRICAL_LOSS;
}

describe("facility energy balance", () => {
  it("is idle without an IT load and is 1 + losses when every hour is free cooling", () => {
    assert.equal(evaluateEnergy(null, "air", 1, station("x", [])), null);
    assert.equal(
      evaluateEnergyDraft(EMPTY_SCENARIO, {
        architecture: "air",
        utilization: "0.9",
        itMw: "",
      }, null),
      null
    );

    const free = station("free", [{ dbF: 32.5, wbF: 28, hours: 8760 }]);
    const full = mustResult(evaluateEnergy(10, "air", 1, free));
    const expected = 1 + ELECTRICAL_LOSS + TRANSPORT_FREE;
    assert.equal(full.annualPue, expected);
    assert.equal(full.peakPue, expected);
    assert.equal(full.freeCoolingHours, 8760);
    assert.equal(full.peakFacilityMw, 10 * expected);
    close(full.annualGwh, (10 * 8760 * expected) / 1000);

    const half = mustResult(evaluateEnergy(10, "air", 0.5, free));
    close(half.annualGwh, full.annualGwh / 2);
    assert.equal(half.peakFacilityMw, full.peakFacilityMw);

    const spiked = station("spiked", [
      { dbF: 32.5, wbF: 28, hours: 8759 },
      { dbF: 112.5, wbF: 72, hours: 0.2 },
    ]);
    const peak = mustResult(evaluateEnergy(10, "air", 1, spiked));
    assert.equal(peak.warmestBinF, 32.5);
    assert.equal(peak.peakPue, expected);
  });

  it("uses the clamped Carnot COP at a known lift", () => {
    const outdoorF = 95;
    const tCold = kelvin(45);
    const tHot = kelvin(outdoorF + 15);
    const carnot = tCold / (tHot - tCold);
    const expectedCop = Math.min(
      COP_MAX,
      Math.max(COP_MIN, SECOND_LAW_EFFICIENCY * carnot)
    );
    assert.ok(expectedCop > COP_MIN && expectedCop < COP_MAX);
    assert.equal(chillerCop(outdoorF, "air"), expectedCop);

    const hot = station("hot-bin", [{ dbF: outdoorF, wbF: 70, hours: 8760 }]);
    const result = evaluateEnergy(20, "air", 1, hot);
    assert.ok(result && typeof result !== "string");
    close(result.annualPue, pue(expectedCop, false));
    assert.equal(result.peakPue, result.annualPue);
    assert.equal(result.freeCoolingHours, 0);

    const clampedOutdoor = 170;
    const clampedCarnot =
      kelvin(45) / (kelvin(clampedOutdoor + 15) - kelvin(45));
    assert.ok(SECOND_LAW_EFFICIENCY * clampedCarnot < COP_MIN);
    assert.equal(chillerCop(clampedOutdoor, "air"), COP_MIN);
  });

  it("gives a hot station a higher air-cooled peak, with a smaller gap for liquid", () => {
    const cold = station("cold", [{ dbF: 85, wbF: 60, hours: 8760 }]);
    const hot = station("hot", [{ dbF: 110, wbF: 75, hours: 8760 }]);
    const airCold = evaluateEnergy(10, "air", 1, cold);
    const airHot = evaluateEnergy(10, "air", 1, hot);
    const liquidCold = evaluateEnergy(10, "liquid", 1, cold);
    const liquidHot = evaluateEnergy(10, "liquid", 1, hot);
    for (const result of [airCold, airHot, liquidCold, liquidHot]) {
      assert.ok(result && typeof result !== "string");
    }
    assert.ok(airCold && airHot && liquidCold && liquidHot);
    assert.equal(typeof airCold, "object");
    assert.equal(typeof airHot, "object");
    assert.equal(typeof liquidCold, "object");
    assert.equal(typeof liquidHot, "object");
    if (
      typeof airCold === "string" ||
      typeof airHot === "string" ||
      typeof liquidCold === "string" ||
      typeof liquidHot === "string" ||
      !airCold ||
      !airHot ||
      !liquidCold ||
      !liquidHot
    ) {
      return;
    }
    const airGap = airHot.peakPue - airCold.peakPue;
    const liquidGap = liquidHot.peakPue - liquidCold.peakPue;
    assert.ok(airGap > 0);
    assert.ok(liquidGap < airGap);
  });
});

describe("catalog csv", () => {
  it("writes the peak facility MW for the open load", () => {
    const climate = station("station-1", [{ dbF: 95, wbF: 70, hours: 8760 }]);
    const energy = evaluateEnergy(10, "air", 1, climate);
    assert.ok(energy && typeof energy !== "string");
    const row = {
      id: "7",
      name: "Example",
      state: "AZ",
      region: "West",
      county: "Maricopa",
      status: "has_active_queue",
      hasActiveQueue: true,
      queuedMw: 100,
      likelyWithdrawMw: 40,
      adjustedMw: 60,
      avgWithdrawRate: 0.4,
      nProjects: 2,
      lat: 33.4,
      lng: -112,
      mapped: true,
      hasExactCoords: true,
      approxLocation: false,
      coordPrecision: "verified",
      histProjects: 1,
      histWithdrawRate: 0.5,
      medianNetworkCostPerKw: 100,
      nProjectsWithCost: 1,
      modelTier: "usable",
      regionConcordance: 0.7,
      hazards: {},
      scoreResult: {
        score: 50,
        raw: 0.5,
        confidence: 1,
        components: { scale: 1, phantom: 1, cost: 1, viability: 1 },
        imputed: { cost: false },
      },
    } as ScoredSubstation;
    const score: TwoAxisScore = {
      powerScore: 40,
      riskScore: null,
      combined: null,
      exposure: null,
      powerImputed: false,
      components: { scale: 1, phantom: 1, cost: 1, viability: 1 },
    };
    const csv = buildCatalogCsv(
      [row],
      () => score,
      false,
      { targetMw: "10", onsiteMw: "" },
      {},
      { architecture: "air", utilization: "1", itMw: "" },
      () => climate
    );
    const [header, line] = csv.split("\n");
    const headers = header.split(",");
    const cells = line.split(",");
    const at = (name: string) => cells[headers.indexOf(name)];
    assert.equal(at("annual_pue"), energy.annualPue.toFixed(3));
    assert.equal(at("peak_facility_mw"), energy.peakFacilityMw.toFixed(1));
    assert.equal(at("climate_station"), "station-1");
    assert.equal(at("free_cooling_hours"), String(Math.round(energy.freeCoolingHours)));
    assert.equal(at("scenario_target_mw"), "10");
  });

  it("splits substation power into IT, cooling, transport, and loss", () => {
    const hot = powerSplit(10, 100, "air");
    close(hot.it + hot.cooling + hot.transport + hot.loss, hot.total);
    close(hot.loss, 10 * ELECTRICAL_LOSS);
    assert.ok(hot.cooling > 0);

    const free = station("free", [{ dbF: 32.5, wbF: 28, hours: 8760 }]);
    const flows = evaluateFlows(10, "air", 1, free);
    if (flows == null || typeof flows === "string") {
      throw new Error(typeof flows === "string" ? flows : "expected flows");
    }
    close(flows.annual.cooling, 0);
    close(flows.annual.it, 87.6);
    close(flows.annual.loss, 87.6 * ELECTRICAL_LOSS);
    close(flows.annual.transport, 87.6 * TRANSPORT_FREE);
    close(flows.annual.total, flows.annualGwh);
    close(flows.peak.total, flows.peakFacilityMw);
    close(flows.peak.it + flows.peak.cooling + flows.peak.transport + flows.peak.loss, flows.peak.total);
  });

  it("rescales each outdoor bin to a full year and raises facility power as it gets hotter", () => {
    const climate = station("bins", [
      { dbF: 32.5, wbF: 28, hours: 6000 },
      { dbF: 92.5, wbF: 70, hours: 2760 },
    ]);
    const profile = loadProfile(10, "air", climate);
    close(profile.reduce((sum, bin) => sum + bin.hours, 0), 8760);
    assert.equal(profile[0].freeCooling, true);
    assert.equal(profile[1].freeCooling, false);
    assert.ok(profile[1].facilityMw > profile[0].facilityMw);
    assert.ok(profile[1].coolingMw > 0);
  });
});
