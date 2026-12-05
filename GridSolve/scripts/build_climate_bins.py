#!/usr/bin/env python3
"""Build NOAA climate bins and assign each substation a station.

ISD-Lite hourly air temperature and dew point, public domain:
  https://www.ncei.noaa.gov/pub/data/noaa/isd-lite/

Station set: US ISD history rows with a four-letter ICAO id whose record
covers the sample years, one station per 2.5° cell, the candidate nearest
the cell center. The chosen ids are written to data/climate-station-ids.json
and reused on later runs so the set stays fixed.

Each station stores average annual hours in 5°F dry-bulb bins with the mean
wet-bulb of those hours. Wet-bulb is the Stull (2011) approximation.
Substations are assigned by great-circle distance to the plotted coordinates,
including the county/state fallback the map uses for unverified sites.

Outputs:
  data/climate-stations.json
  data/climate-index.json
  data/climate-meta.json
  public/data copies of the stations file and the index

Hourly files are cached under data/climate-cache/ and are not required at runtime.
"""

from __future__ import annotations

import csv
import gzip
import json
import math
import shutil
import subprocess
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
PUBLIC = ROOT / "public" / "data"
CACHE = DATA / "climate-cache"
GRID_PATH = DATA / "gridsolve.json"
HISTORY_PATH = CACHE / "isd-history.csv"
IDS_PATH = DATA / "climate-station-ids.json"
STATIONS_PATH = DATA / "climate-stations.json"
INDEX_PATH = DATA / "climate-index.json"
META_PATH = DATA / "climate-meta.json"

HISTORY_URL = "https://www.ncei.noaa.gov/pub/data/noaa/isd-history.csv"
LITE_URL = "https://noaa-isd-pds.s3.amazonaws.com/isd-lite/data/{year}/{usaf}-{wban}-{year}.gz"
UA = "GridSolveClimate/1.0 (screening energy balance; public-domain ISD-Lite)"

YEAR_START = 2019
YEAR_END = 2024
CELL_DEGREES = 2.5
BIN_WIDTH_F = 5
SHORT_YEARS = 3
SHORT_HOURS = 20_000
MIN_ANNUAL_HOURS = 7_000
WORKERS = 12

# Same fallback points as src/lib/data-load.ts. Keep them identical.
STATE_CENTROIDS = {
    "AL": (32.8, -86.8), "AR": (34.8, -92.4), "AZ": (34.2, -111.6), "CA": (37.2, -119.4),
    "CO": (39.0, -105.5), "CT": (41.6, -72.7), "DC": (38.9, -77.0), "DE": (39.0, -75.5),
    "FL": (28.6, -82.4), "GA": (32.6, -83.4), "IA": (42.0, -93.5), "ID": (44.4, -114.6),
    "IL": (40.0, -89.2), "IN": (39.9, -86.3), "KS": (38.5, -98.4), "KY": (37.5, -85.3),
    "LA": (31.0, -92.0), "MA": (42.3, -71.8), "MD": (39.0, -76.8), "ME": (45.4, -69.2),
    "MI": (44.3, -85.4), "MN": (46.3, -94.3), "MO": (38.4, -92.5), "MS": (32.7, -89.7),
    "MT": (47.0, -109.6), "NC": (35.6, -79.4), "ND": (47.4, -100.5), "NE": (41.5, -99.8),
    "NH": (43.7, -71.6), "NJ": (40.2, -74.7), "NM": (34.4, -106.1), "NV": (39.3, -116.6),
    "NY": (42.9, -75.5), "OH": (40.3, -82.8), "OK": (35.6, -97.5), "OR": (44.0, -120.6),
    "PA": (40.9, -77.8), "RI": (41.7, -71.5), "SC": (33.9, -80.9), "SD": (44.4, -100.2),
    "TN": (35.9, -86.4), "TX": (31.5, -99.3), "UT": (39.3, -111.7), "VA": (37.5, -78.9),
    "VT": (44.1, -72.7), "WA": (47.4, -120.5), "WI": (44.6, -89.9), "WV": (38.6, -80.6),
    "WY": (43.0, -107.5), "MX": (23.6, -102.5),
}
US_CENTER = (39.5, -98.35)

SELECTION = (
    "US stations in the NOAA ISD history with a four-letter ICAO id whose "
    f"record covers {YEAR_START}–{YEAR_END}. One station per {CELL_DEGREES}° cell, "
    "the candidate nearest the cell center."
)
ASSIGNMENT = (
    "Nearest station by great-circle distance to the plotted coordinates. "
    "Approximate sites use the county or state point the map uses."
)
SHORT_RULE = (
    f"Fewer than {SHORT_YEARS} years, fewer than {SHORT_HOURS:,} valid hours, "
    f"or fewer than {MIN_ANNUAL_HOURS:,} hours in the average year."
)
WET_BULB = "Stull (2011) wet-bulb approximation from hourly air temperature and dew point."


def to_int32(n: int) -> int:
    n &= 0xFFFFFFFF
    if n >= 0x80000000:
        n -= 0x100000000
    return n


def imul(a: int, b: int) -> int:
    return to_int32(to_int32(a) * to_int32(b))


def jitter(seed: str, salt: int) -> float:
    """Match data-load.ts jitter, including Math.imul's 32-bit multiply."""
    h = to_int32(2166136261 ^ salt)
    for ch in seed:
        h = imul(h ^ ord(ch), 16777619)
    return ((h & 0xFFFFFFFF) % 10000) / 10000 - 0.5


def assert_jitter_matches_node() -> None:
    js = r"""
function jitter(seed, salt) {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  }
  return ((h >>> 0) % 10000) / 10000 - 0.5;
}
const cases = [["0", 1], ["0", 7], ["61", 1], ["1000", 7], ["4686", 1]];
console.log(cases.map(([s, salt]) => jitter(s, salt)).join(","));
"""
    out = subprocess.check_output(["node", "-e", js], text=True).strip()
    expected = ",".join(
        f"{jitter(seed, salt):.12f}"
        for seed, salt in (("0", 1), ("0", 7), ("61", 1), ("1000", 7), ("4686", 1))
    )
    got = ",".join(f"{float(part):.12f}" for part in out.split(","))
    if got != expected:
        raise SystemExit(f"jitter does not match data-load.ts\nnode {got}\npython {expected}")


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlmb = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dlmb / 2) ** 2
    return 2 * r * math.asin(math.sqrt(min(1.0, a)))


def rh_percent(t_c: float, td_c: float) -> float:
    if td_c > t_c:
        td_c = t_c
    a, b = 17.625, 243.04
    return 100.0 * math.exp(a * td_c / (b + td_c)) / math.exp(a * t_c / (b + t_c))


def wet_bulb_c(t_c: float, rh: float) -> float:
    # Stull (2011), Journal of Applied Meteorology and Climatology.
    rh = min(100.0, max(1.0, rh))
    return (
        t_c * math.atan(0.151977 * math.sqrt(rh + 8.313659))
        + math.atan(t_c + rh)
        - math.atan(rh - 1.676331)
        + 0.00391838 * (rh ** 1.5) * math.atan(0.023101 * rh)
        - 4.686035
    )


def c_to_f(t_c: float) -> float:
    return t_c * 9.0 / 5.0 + 32.0


def bin_midpoint_f(temp_f: float) -> float:
    edge = math.floor(temp_f / BIN_WIDTH_F) * BIN_WIDTH_F
    return edge + BIN_WIDTH_F / 2.0


def title_station(name: str) -> str:
    small = {"of", "and", "the", "at"}
    parts = []
    for i, word in enumerate(" ".join(name.split()).split(" ")):
        lower = word.lower()
        if i > 0 and lower in small:
            parts.append(lower)
        else:
            parts.append(lower.capitalize())
    return " ".join(parts)


def download(url: str, dest: Path) -> bool:
    if dest.exists() and dest.stat().st_size > 0:
        if not dest.name.endswith(".gz"):
            return True
        with dest.open("rb") as handle:
            if handle.read(2) == b"\x1f\x8b":
                return True
        dest.unlink()
    dest.parent.mkdir(parents=True, exist_ok=True)
    partial = dest.with_suffix(dest.suffix + ".part")
    result = subprocess.run(
        [
            "curl",
            "-fsSL",
            "--retry",
            "3",
            "--retry-delay",
            "1",
            "-A",
            UA,
            "-o",
            str(partial),
            url,
        ],
        capture_output=True,
        text=True,
    )
    if result.returncode != 0 or not partial.exists() or partial.stat().st_size == 0:
        partial.unlink(missing_ok=True)
        if result.returncode not in (0, 22):
            print(f"  failed {url}: {result.stderr.strip()}")
        return False
    if dest.suffix == ".gz":
        with partial.open("rb") as handle:
            if handle.read(2) != b"\x1f\x8b":
                partial.unlink(missing_ok=True)
                return False
    partial.replace(dest)
    return True


def header_key(name: str | None) -> str:
    if name is None:
        return ""
    return " ".join(name.strip().strip('"').upper().split())


def load_history() -> list[dict]:
    CACHE.mkdir(parents=True, exist_ok=True)
    if not download(HISTORY_URL, HISTORY_PATH):
        raise SystemExit(f"Could not download {HISTORY_URL}")
    with HISTORY_PATH.open(newline="", encoding="utf-8", errors="replace") as handle:
        reader = csv.DictReader(handle)
        if not reader.fieldnames:
            raise SystemExit("ISD history has no header")
        fields = {header_key(name): name for name in reader.fieldnames}
        required = ["USAF", "WBAN", "STATION NAME", "CTRY", "ICAO", "LAT", "LON", "BEGIN", "END"]
        missing = [name for name in required if name not in fields]
        if missing:
            raise SystemExit(f"ISD history is missing {missing}; saw {list(fields)}")
        rows = []
        for raw in reader:
            def col(label: str) -> str:
                return (raw.get(fields[label]) or "").strip().strip('"')
            rows.append({
                "usaf": col("USAF").zfill(6),
                "wban": col("WBAN").zfill(5),
                "name": col("STATION NAME"),
                "ctry": col("CTRY"),
                "icao": col("ICAO").upper(),
                "lat": col("LAT"),
                "lon": col("LON"),
                "begin": col("BEGIN"),
                "end": col("END"),
            })
    return rows


def parse_coord(raw: str) -> float | None:
    if raw == "":
        return None
    try:
        value = float(raw)
    except ValueError:
        return None
    if not math.isfinite(value):
        return None
    return value


def select_stations(history: list[dict]) -> list[dict]:
    if IDS_PATH.exists():
        chosen_ids = set(json.loads(IDS_PATH.read_text()))
        by_id = {}
        for row in history:
            station_id = f"{row['usaf']}-{row['wban']}"
            if station_id in chosen_ids:
                station = station_from_history(row)
                if station:
                    by_id[station_id] = station
        missing = sorted(chosen_ids - set(by_id))
        if missing:
            print(f"Fixed list has {len(missing)} ids missing from the current history")
        stations = [by_id[station_id] for station_id in sorted(by_id)]
        print(f"Reusing {len(stations)} stations from {IDS_PATH.name}")
        return stations

    candidates = []
    for row in history:
        if row["ctry"] != "US":
            continue
        if len(row["icao"]) != 4 or not row["icao"].isalpha():
            continue
        if len(row["begin"]) != 8 or len(row["end"]) != 8:
            continue
        if row["begin"] > f"{YEAR_START}0101" or row["end"] < f"{YEAR_END}1231":
            continue
        station = station_from_history(row)
        if station:
            candidates.append(station)

    cells: dict[tuple[int, int], list[dict]] = {}
    for station in candidates:
        key = (
            math.floor(station["lat"] / CELL_DEGREES),
            math.floor(station["lng"] / CELL_DEGREES),
        )
        cells.setdefault(key, []).append(station)

    chosen = []
    for key in sorted(cells):
        center_lat = (key[0] + 0.5) * CELL_DEGREES
        center_lng = (key[1] + 0.5) * CELL_DEGREES
        best = min(
            cells[key],
            key=lambda station: (
                haversine_km(station["lat"], station["lng"], center_lat, center_lng),
                -(int(station["end"]) - int(station["begin"])),
                station["id"],
            ),
        )
        chosen.append(best)
    chosen.sort(key=lambda station: station["id"])
    IDS_PATH.write_text(json.dumps([station["id"] for station in chosen], indent=2) + "\n")
    print(f"Selected {len(chosen)} stations from {len(candidates)} candidates")
    return chosen


def station_from_history(row: dict) -> dict | None:
    lat = parse_coord(row["lat"])
    lng = parse_coord(row["lon"])
    if lat is None or lng is None:
        return None
    if not (-90 <= lat <= 90 and -180 <= lng <= 180):
        return None
    if lat == 0 and lng == 0:
        return None
    return {
        "id": f"{row['usaf']}-{row['wban']}",
        "usaf": row["usaf"],
        "wban": row["wban"],
        "name": title_station(row["name"]) or f"{row['usaf']}-{row['wban']}",
        "lat": round(lat, 4),
        "lng": round(lng, 4),
        "begin": row["begin"],
        "end": row["end"],
    }


def fetch_one(station: dict, year: int) -> tuple[str, int, bool]:
    dest = CACHE / f"{station['usaf']}-{station['wban']}-{year}.gz"
    url = LITE_URL.format(year=year, usaf=station["usaf"], wban=station["wban"])
    return station["id"], year, download(url, dest)


def aggregate_station(station: dict) -> dict | None:
    counts: dict[float, list[float]] = {}
    years: set[int] = set()
    observations = 0
    for year in range(YEAR_START, YEAR_END + 1):
        path = CACHE / f"{station['usaf']}-{station['wban']}-{year}.gz"
        if not path.exists() or path.stat().st_size == 0:
            continue
        try:
            handle = gzip.open(path, "rt", encoding="ascii", errors="replace")
        except (OSError, gzip.BadGzipFile):
            continue
        with handle:
            for line in handle:
                parts = line.split()
                if len(parts) < 6:
                    continue
                try:
                    obs_year = int(parts[0])
                    temp_x10 = int(parts[4])
                    dew_x10 = int(parts[5])
                except ValueError:
                    continue
                if temp_x10 == -9999 or dew_x10 == -9999:
                    continue
                t_c = temp_x10 / 10.0
                td_c = dew_x10 / 10.0
                if not (-80 <= t_c <= 60 and -80 <= td_c <= 60):
                    continue
                wb_c = min(wet_bulb_c(t_c, rh_percent(t_c, td_c)), t_c)
                mid = bin_midpoint_f(c_to_f(t_c))
                slot = counts.setdefault(mid, [0.0, 0.0])
                slot[0] += 1
                slot[1] += c_to_f(wb_c)
                years.add(obs_year)
                observations += 1
    if observations < 1000 or not years:
        return None
    n_years = len(years)
    bins = []
    for mid in sorted(counts):
        count, wb_sum = counts[mid]
        hours = round(count / n_years, 1)
        if hours <= 0:
            continue
        bins.append({
            "db_f": round(mid, 1),
            "wb_f": round(wb_sum / count, 1),
            "hours": hours,
        })
    if not bins:
        return None
    return {
        "id": station["id"],
        "name": station["name"] or station["id"],
        "lat": station["lat"],
        "lng": station["lng"],
        "year_start": min(years),
        "year_end": max(years),
        "observations": observations,
        "short_record": (
            n_years < SHORT_YEARS
            or observations < SHORT_HOURS
            or observations / n_years < MIN_ANNUAL_HOURS
        ),
        "bins": bins,
    }


def valid_coord(lat: object, lng: object) -> bool:
    return (
        isinstance(lat, (int, float))
        and isinstance(lng, (int, float))
        and not isinstance(lat, bool)
        and not isinstance(lng, bool)
        and -90 <= lat <= 90
        and -180 <= lng <= 180
    )


def plotted_sites(raw_substations: list[dict]) -> list[dict]:
    """Match normalizeSubstations in src/lib/data-load.ts, including jitter."""
    rows = []
    centroids: dict[str, list[float]] = {}
    for index, raw in enumerate(raw_substations):
        lat, lng = raw.get("lat"), raw.get("lng")
        exact = valid_coord(lat, lng) and raw.get("coord_precision") == "verified"
        site = {
            "id": str(index),
            "state": raw.get("state") or "",
            "county": raw.get("county") or "",
            "lat": lat if exact else None,
            "lng": lng if exact else None,
            "exact": exact,
        }
        rows.append(site)
        if exact:
            key = f"{site['state']}|{site['county']}"
            acc = centroids.setdefault(key, [0.0, 0.0, 0.0])
            acc[0] += float(lat)
            acc[1] += float(lng)
            acc[2] += 1
    centers = {
        key: (acc[0] / acc[2], acc[1] / acc[2]) for key, acc in centroids.items()
    }
    for site in rows:
        if site["exact"]:
            site["approximate"] = False
            continue
        key = f"{site['state']}|{site['county']}"
        county = centers.get(key)
        base = county or STATE_CENTROIDS.get(site["state"]) or US_CENTER
        spread = 0.3 if county else 1.4
        site["lat"] = base[0] + jitter(site["id"], 1) * spread
        site["lng"] = base[1] + jitter(site["id"], 7) * spread
        site["approximate"] = True
    return rows


def assign(sites: list[dict], stations: list[dict]) -> tuple[dict[str, str], list[float], int]:
    assignments: dict[str, str] = {}
    distances: list[float] = []
    approximate = 0
    for site in sites:
        best_id = None
        best_km = None
        for station in stations:
            km = haversine_km(site["lat"], site["lng"], station["lat"], station["lng"])
            if best_km is None or km < best_km:
                best_km = km
                best_id = station["id"]
        if best_id is None or best_km is None:
            continue
        assignments[site["id"]] = best_id
        distances.append(best_km)
        if site["approximate"]:
            approximate += 1
    return assignments, distances, approximate


def median(values: list[float]) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    mid = len(ordered) // 2
    if len(ordered) % 2:
        return ordered[mid]
    return (ordered[mid - 1] + ordered[mid]) / 2


def write_json(path: Path, payload: object) -> None:
    path.write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False) + "\n")


def main() -> None:
    assert_jitter_matches_node()
    history = load_history()
    selected = select_stations(history)
    if not selected:
        raise SystemExit("No climate stations selected")

    jobs = [(station, year) for station in selected for year in range(YEAR_START, YEAR_END + 1)]
    print(f"Fetching {len(jobs)} station-years with {WORKERS} workers")
    done = 0
    ok = 0
    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        futures = [pool.submit(fetch_one, station, year) for station, year in jobs]
        for future in as_completed(futures):
            _station_id, _year, found = future.result()
            done += 1
            ok += int(found)
            if done % 100 == 0 or done == len(jobs):
                print(f"  {done}/{len(jobs)} files, {ok} present")

    stations = []
    for station in selected:
        aggregated = aggregate_station(station)
        if aggregated:
            stations.append(aggregated)
        else:
            print(f"  dropped {station['id']} ({station['name']}): not enough hours")
    stations.sort(key=lambda station: station["id"])
    if not stations:
        raise SystemExit("No stations produced bins")

    grid = json.loads(GRID_PATH.read_text())
    sites = plotted_sites(grid["substations"])
    assignments, distances, approximate = assign(sites, stations)
    short = sum(1 for station in stations if station["short_record"])

    stations_payload = {
        "source": "NOAA Integrated Surface Database, ISD-Lite",
        "url": "https://noaa-isd-pds.s3.amazonaws.com/isd-lite/",
        "years": [YEAR_START, YEAR_END],
        "bin_width_f": BIN_WIDTH_F,
        "stations": stations,
    }
    index_payload = {
        "rule": ASSIGNMENT,
        "assignments": assignments,
    }
    meta = {
        "source": stations_payload["source"],
        "url": stations_payload["url"],
        "history_url": HISTORY_URL,
        "years": [YEAR_START, YEAR_END],
        "bin_width_f": BIN_WIDTH_F,
        "cell_degrees": CELL_DEGREES,
        "station_count": len(stations),
        "short_record_count": short,
        "substation_count": len(assignments),
        "approximate_count": approximate,
        "max_distance_km": round(max(distances), 1) if distances else None,
        "median_distance_km": round(median(distances), 1) if distances else None,
        "selection": SELECTION,
        "assignment": ASSIGNMENT,
        "short_record_rule": SHORT_RULE,
        "wet_bulb": WET_BULB,
    }

    write_json(STATIONS_PATH, stations_payload)
    write_json(INDEX_PATH, index_payload)
    META_PATH.write_text(json.dumps(meta, indent=2) + "\n")
    PUBLIC.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(STATIONS_PATH, PUBLIC / STATIONS_PATH.name)
    shutil.copyfile(INDEX_PATH, PUBLIC / INDEX_PATH.name)
    print(
        f"Wrote {len(stations)} stations, {len(assignments)} assignments, "
        f"median {meta['median_distance_km']} km, max {meta['max_distance_km']} km, "
        f"{short} short records, {approximate} approximate sites"
    )


if __name__ == "__main__":
    main()
