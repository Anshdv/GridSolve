// Historical request-to-operation times for generation projects that reached
// commercial operation. Taken from LBNL's Queued Up 2026 workbook
// (LBNL_Ix_Queue_Data_File_thru2025.xlsx), sheet "38. IR to COD - region".
// Months below are the sheet's exact values; the UI rounds to the nearest month.
//
// Selection rule: the latest in-service year with at least 10 completions.
// NYISO's latest year at or after 2022 has 9 completions (2022) and nothing
// in 2024 or 2025, so that row is kept and flagged. ISO-NE has no row on
// this sheet; the agreement-only figure is from sheet "30. IR to IA - region"
// and is not an energization time.
//
// These are completed generators. They are not a data-center load timeline
// and not a forecast for a request filed today.

export const ENERGIZATION_SOURCE = {
  publisher: "Lawrence Berkeley National Laboratory",
  report: "Queued Up: 2026 Edition",
  file: "LBNL interconnection queue data file through 2025",
  sheet: "38. IR to COD — region",
  population:
    "Generation projects that reached commercial operation, measured from the interconnection request to the commercial operations date.",
} as const;

export type DurationCohort = {
  year: number;
  n: number;
  p25Months: number;
  medianMonths: number;
  p75Months: number;
  /** Why this year was used instead of 2025. */
  caveat?: string;
};

export type RegionTiming = {
  region: string;
  /** Request to commercial operation. Null when LBNL has no usable cohort. */
  cod: DurationCohort | null;
  /** Request to interconnection agreement. Shown only when cod is null. */
  agreementOnly?: DurationCohort & { caveat: string };
};

export const REGION_TIMING: RegionTiming[] = [
  {
    region: "CAISO",
    cod: { year: 2025, n: 14, p25Months: 87.6, medianMonths: 109.6, p75Months: 119.6 },
  },
  {
    region: "ERCOT",
    cod: { year: 2025, n: 74, p25Months: 23.1, medianMonths: 48.0, p75Months: 59.6 },
  },
  {
    region: "MISO",
    cod: {
      year: 2024,
      n: 45,
      p25Months: 60.5,
      medianMonths: 73.2,
      p75Months: 89.8,
      caveat: "The 2025 table has no MISO row.",
    },
  },
  {
    region: "PJM",
    cod: { year: 2025, n: 46, p25Months: 71.2, medianMonths: 82.6, p75Months: 99.4 },
  },
  {
    region: "SPP",
    cod: { year: 2025, n: 138, p25Months: 42.3, medianMonths: 56.1, p75Months: 85.6 },
  },
  {
    region: "Southeast",
    cod: { year: 2025, n: 19, p25Months: 41.9, medianMonths: 54.4, p75Months: 84.6 },
  },
  {
    region: "West",
    cod: {
      year: 2024,
      n: 10,
      p25Months: 38.6,
      medianMonths: 55.6,
      p75Months: 101.2,
      caveat: "2025 has 3 completions, under the 10-project cutoff.",
    },
  },
  {
    region: "NYISO",
    cod: {
      year: 2022,
      n: 9,
      p25Months: 50.0,
      medianMonths: 53.6,
      p75Months: 59.1,
      caveat: "No NYISO completions in the 2024 or 2025 rows. 2022 has 9 projects.",
    },
  },
  {
    region: "ISO-NE",
    cod: null,
    agreementOnly: {
      year: 2025,
      n: 10,
      p25Months: 36.4,
      medianMonths: 44.3,
      p75Months: 50.1,
      caveat:
        "No ISO-NE row on the request-to-operation sheet. This is request-to-agreement time from sheet 30, not time to operation.",
    },
  },
];

/** Projects that reached operation in 2025, all regions on the same sheet. */
export const NATIONAL_COD_2025: DurationCohort = {
  year: 2025,
  n: 294,
  p25Months: 42.3,
  medianMonths: 60.8,
  p75Months: 86.1,
};

const BY_REGION = new Map(REGION_TIMING.map((row) => [row.region, row]));

export function timingFor(region: string): RegionTiming | undefined {
  return BY_REGION.get(region);
}

export function nearestMonth(months: number): number {
  return Math.round(months);
}

export function monthSpan(cohort: DurationCohort): string {
  return `${nearestMonth(cohort.p25Months)}–${nearestMonth(cohort.p75Months)}`;
}
