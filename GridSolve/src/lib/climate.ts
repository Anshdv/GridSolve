// Climate stations are built offline by scripts/build_climate_bins.py and
// fetched with the catalog. This module only parses that JSON.

export type ClimateBin = {
  /** Dry-bulb bin midpoint, °F. The bin is the 5°F span centered on this value. */
  dbF: number;
  /** Mean wet-bulb of the hours in the bin, °F. */
  wbF: number;
  /** Average hours per year in the sample, before the balance rescales them to 8,760. */
  hours: number;
};

export type ClimateStation = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  yearStart: number;
  yearEnd: number;
  observations: number;
  shortRecord: boolean;
  bins: ClimateBin[];
};

export type ClimateCatalog = {
  stations: Record<string, ClimateStation>;
  bySubstation: Record<string, string>;
};

type RawBin = { db_f?: unknown; wb_f?: unknown; hours?: unknown };

type RawStation = {
  id?: unknown;
  name?: unknown;
  lat?: unknown;
  lng?: unknown;
  year_start?: unknown;
  year_end?: unknown;
  observations?: unknown;
  short_record?: unknown;
  bins?: unknown;
};

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function parseStation(raw: RawStation): ClimateStation | null {
  const id = typeof raw.id === "string" ? raw.id : null;
  const name = typeof raw.name === "string" ? raw.name : null;
  const lat = num(raw.lat);
  const lng = num(raw.lng);
  const yearStart = num(raw.year_start);
  const yearEnd = num(raw.year_end);
  const observations = num(raw.observations);
  if (
    !id ||
    !name ||
    lat == null ||
    lng == null ||
    yearStart == null ||
    yearEnd == null ||
    observations == null ||
    !Array.isArray(raw.bins)
  ) {
    return null;
  }
  const bins: ClimateBin[] = [];
  for (const bin of raw.bins as RawBin[]) {
    const dbF = num(bin.db_f);
    const wbF = num(bin.wb_f);
    const hours = num(bin.hours);
    if (dbF == null || wbF == null || hours == null || hours <= 0) continue;
    bins.push({ dbF, wbF, hours });
  }
  return {
    id,
    name,
    lat,
    lng,
    yearStart,
    yearEnd,
    observations,
    shortRecord: raw.short_record === true,
    bins,
  };
}

export function parseClimate(stationsJson: unknown, indexJson: unknown): ClimateCatalog {
  const stations: Record<string, ClimateStation> = {};
  const list =
    stationsJson &&
    typeof stationsJson === "object" &&
    Array.isArray((stationsJson as { stations?: unknown }).stations)
      ? (stationsJson as { stations: RawStation[] }).stations
      : [];
  for (const raw of list) {
    const station = parseStation(raw);
    if (station) stations[station.id] = station;
  }

  const assignments =
    indexJson &&
    typeof indexJson === "object" &&
    (indexJson as { assignments?: unknown }).assignments &&
    typeof (indexJson as { assignments?: unknown }).assignments === "object"
      ? (indexJson as { assignments: Record<string, unknown> }).assignments
      : {};
  const bySubstation: Record<string, string> = {};
  for (const [substationId, stationId] of Object.entries(assignments)) {
    if (typeof stationId === "string" && stations[stationId]) {
      bySubstation[substationId] = stationId;
    }
  }
  return { stations, bySubstation };
}

export function stationForSubstation(
  catalog: ClimateCatalog,
  substationId: string
): ClimateStation | null {
  const stationId = catalog.bySubstation[substationId];
  if (!stationId) return null;
  return catalog.stations[stationId] ?? null;
}

let loadPromise: Promise<ClimateCatalog> | null = null;

export function loadClimate(): Promise<ClimateCatalog> {
  if (!loadPromise) {
    loadPromise = Promise.all([
      fetch("/data/climate-stations.json"),
      fetch("/data/climate-index.json"),
    ])
      .then(async ([stationsRes, indexRes]) => {
        if (!stationsRes.ok || !indexRes.ok) {
          throw new Error(
            `Failed to load climate data (${stationsRes.status}, ${indexRes.status})`
          );
        }
        return parseClimate(await stationsRes.json(), await indexRes.json());
      })
      .catch((err) => {
        loadPromise = null;
        throw err;
      });
  }
  return loadPromise;
}
