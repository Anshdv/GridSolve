// National construction costs for plants that were installed in 2024.
// U.S. Energy Information Administration, "Construction cost data for electric
// generators," capacity-weighted average of generators installed in 2024,
// from Form EIA-860. https://www.eia.gov/electricity/generatorcosts/
//
// These are plant construction costs. They are not firm capacity, not a
// design for a site, and not the cost of interconnecting the plant.

export const EIA_PLANT_COST = {
  source:
    "EIA, Construction cost data for electric generators. Capacity-weighted average for generators installed in 2024, Form EIA-860.",
  url: "https://www.eia.gov/electricity/generatorcosts/",
  year: 2024,
} as const;

export const EIA_PLANTS = [
  { id: "gas", label: "Natural gas", usdPerKw: 1004 },
  { id: "solar", label: "Solar", usdPerKw: 1865 },
  { id: "battery", label: "Battery storage", usdPerKw: 1469 },
] as const;

export function plantCostUsd(usdPerKw: number, mw: number): number {
  return usdPerKw * mw * 1000;
}
