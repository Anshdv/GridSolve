// A diligence user's own interconnection study, parsed from a CSV they choose.
// Kept in sessionStorage. Nothing is uploaded to a server.

export type CustomerStudy = {
  name: string;
  id: string | null;
  costPerKw: number | null;
  costUsd: number | null;
  inService: string | null;
  note: string | null;
};

const STORAGE_KEY = "gridsolve.customerStudy.v1";
const MAX_ROWS = 500;

export function loadStudies(): CustomerStudy[] {
  if (typeof sessionStorage === "undefined") return [];
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CustomerStudy[];
    return Array.isArray(parsed) ? parsed.slice(0, MAX_ROWS) : [];
  } catch {
    return [];
  }
}

export function saveStudies(rows: CustomerStudy[]) {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(rows.slice(0, MAX_ROWS)));
  } catch {
    /* private mode or a full store — the in-memory copy still works */
  }
}

export function clearStudies() {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (c !== "\r") cell += c;
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((value) => value.trim() !== ""));
}

function headerKey(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function numberCell(value: string): number | null {
  const cleaned = value.trim().replace(/[$,]/g, "");
  if (!cleaned) return null;
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function serviceCell(value: string): string | null {
  const t = value.trim();
  if (!t) return null;
  return /^\d{4}(-\d{2}(-\d{2})?)?$/.test(t) ? t : null;
}

function indexOf(headers: string[], names: string[]): number {
  const wanted = new Set(names.map(headerKey));
  return headers.findIndex((h) => wanted.has(headerKey(h)));
}

export function parseStudyCsv(text: string): {
  rows: CustomerStudy[];
  error: string | null;
} {
  const table = parseCsv(text);
  if (table.length < 2) {
    return { rows: [], error: "The file needs a header row and one study row." };
  }
  const headers = table[0];
  const nameCol = indexOf(headers, ["name", "substation", "substationname"]);
  const idCol = indexOf(headers, ["id"]);
  const perKwCol = indexOf(headers, ["costperkw", "usdperkw", "studyperkw"]);
  const usdCol = indexOf(headers, ["costusd", "studycostusd", "cost"]);
  const dateCol = indexOf(headers, ["inservice", "inservicedate", "isd", "date"]);
  const noteCol = indexOf(headers, ["note", "notes"]);
  if (nameCol < 0 && idCol < 0) {
    return { rows: [], error: "Add a name column (or id) so a row can match a substation." };
  }
  if (perKwCol < 0 && usdCol < 0) {
    return {
      rows: [],
      error: "Add cost_per_kw or cost_usd. A row needs one of those.",
    };
  }

  const rows: CustomerStudy[] = [];
  for (const cells of table.slice(1, MAX_ROWS + 1)) {
    const name = nameCol >= 0 ? (cells[nameCol] ?? "").trim() : "";
    const id = idCol >= 0 ? (cells[idCol] ?? "").trim() : "";
    if (!name && !id) continue;
    const costPerKw = perKwCol >= 0 ? numberCell(cells[perKwCol] ?? "") : null;
    const costUsd = usdCol >= 0 ? numberCell(cells[usdCol] ?? "") : null;
    if (costPerKw == null && costUsd == null) continue;
    const rawDate = dateCol >= 0 ? (cells[dateCol] ?? "").trim() : "";
    rows.push({
      name: name || id,
      id: id || null,
      costPerKw,
      costUsd,
      inService: rawDate ? serviceCell(rawDate) : null,
      note: noteCol >= 0 ? (cells[noteCol] ?? "").trim() || null : null,
    });
  }
  if (rows.length === 0) {
    return {
      rows: [],
      error: "No usable rows. Each row needs a name and a numeric cost.",
    };
  }
  return { rows, error: null };
}

function norm(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function matchStudy(
  rows: CustomerStudy[],
  site: { id: string; name: string }
): CustomerStudy | null {
  const name = norm(site.name);
  let found: CustomerStudy | null = null;
  for (const row of rows) {
    const byId = row.id != null && row.id === site.id;
    const byName = norm(row.name) === name && name.length > 0;
    if (byId || byName) found = row;
  }
  return found;
}
