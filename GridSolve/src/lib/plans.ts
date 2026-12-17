export type PlanId = "free" | "monthly" | "yearly";

export type PlanCapabilities = {
  id: PlanId;
  name: string;
  canSeeFullCatalog: boolean;
  canSeeRisk: boolean;
  canSeeCombined: boolean;
  canSeeEnergy: boolean;
  canCompare: boolean;
  canExport: boolean;
};

export const COMPARE_LIMIT = 5;

export const PLAN_LABEL: Record<PlanId, string> = {
  free: "Sample",
  monthly: "Screening",
  yearly: "Diligence",
};

export const PLAN_CAPABILITIES: Record<PlanId, PlanCapabilities> = {
  free: {
    id: "free",
    name: "Sample",
    canSeeFullCatalog: false,
    canSeeRisk: false,
    canSeeCombined: false,
    canSeeEnergy: false,
    canCompare: false,
    canExport: false,
  },
  monthly: {
    id: "monthly",
    name: "Screening",
    canSeeFullCatalog: true,
    canSeeRisk: true,
    canSeeCombined: true,
    canSeeEnergy: true,
    canCompare: false,
    canExport: false,
  },
  yearly: {
    id: "yearly",
    name: "Diligence",
    canSeeFullCatalog: true,
    canSeeRisk: true,
    canSeeCombined: true,
    canSeeEnergy: true,
    canCompare: true,
    canExport: true,
  },
};

export const PLAN_PRICING = {
  free: { amount: "$0", cadence: "forever", note: "See the instrument" },
  monthly: {
    amount: "$3,000",
    cadence: "/ month",
    note: "Month-to-month while a site is in play",
  },
  yearly: {
    amount: "$30,000",
    cadence: "/ year",
    note: "Two months included vs Screening",
    billedAs: "Annual license",
  },
} as const;

export const PLAN_FEATURES: Record<PlanId, string[]> = {
  free: [
    "Six substations in different regions",
    "Power score, queue, timing, historical $/kW, and the region caveat",
    "A load check against the adjusted queue",
    "No Risk, Combined, energy model, compare, or export",
  ],
  monthly: [
    "Full national catalog and filters",
    "Power, Risk, and Combined",
    "Energy model on screen: peak request, fit, plant, annual energy",
    "No compare, print, CSV, or study file",
  ],
  yearly: [
    "Everything in Screening",
    "Compare up to five sites",
    "Print the site brief and export the filtered CSV",
    "Your study cost and in-service date, for this browser session",
    "Named contact; extra seats by request",
  ],
};

export const PLAN_COMPARISON: {
  label: string;
  values: Record<PlanId, string>;
}[] = [
  {
    label: "What it’s for",
    values: {
      free: "Taste the instrument",
      monthly: "A live siting sprint",
      yearly: "Write sites down",
    },
  },
  {
    label: "Catalog",
    values: { free: "6 substations", monthly: "Full catalog", yearly: "Full catalog" },
  },
  {
    label: "Power axis",
    values: { free: "Yes", monthly: "Yes", yearly: "Yes" },
  },
  {
    label: "Risk",
    values: { free: "—", monthly: "Yes", yearly: "Yes" },
  },
  {
    label: "Combined",
    values: { free: "—", monthly: "Yes", yearly: "Yes" },
  },
  {
    label: "Load vs queue",
    values: { free: "On the six sites", monthly: "Yes", yearly: "Yes" },
  },
  {
    label: "Energy model",
    values: {
      free: "—",
      monthly: "On screen: peak MW, fit, plant, GWh",
      yearly: "Same, plus a printable brief",
    },
  },
  {
    label: "Compare sites",
    values: { free: "—", monthly: "—", yearly: "Up to 5" },
  },
  {
    label: "Print / CSV",
    values: { free: "—", monthly: "—", yearly: "Reports + filtered CSV" },
  },
  {
    label: "Your study file",
    values: { free: "—", monthly: "—", yearly: "CSV, this session only" },
  },
  {
    label: "License",
    values: {
      free: "Signed-in sample",
      monthly: "Month-to-month seat",
      yearly: "Annual org · extra seats on request",
    },
  },
];

const YEARLY_EMAILS = new Set(["ansh28.dev@gmail.com"]);
const MONTHLY_EMAILS = new Set(["dev4ansh123@gmail.com"]);

export function planIdForEmail(email: string | null | undefined): PlanId {
  const normalized = email?.trim().toLowerCase() ?? "";
  if (YEARLY_EMAILS.has(normalized)) return "yearly";
  if (MONTHLY_EMAILS.has(normalized)) return "monthly";
  return "free";
}

export function planForEmail(email: string | null | undefined): PlanCapabilities {
  return PLAN_CAPABILITIES[planIdForEmail(email)];
}
