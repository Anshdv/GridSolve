// Generation interconnection process clocks, checked December 1, 2026.
// Each line is a generation-queue calendar. None of them is a date for a
// new large load. West and Southeast have no single operator window.
// ERCOT has no cluster window in the notices checked that day.

export const PROCESS_CLOCK_CHECKED = "December 1, 2026";

export type ProcessClock = {
  region: string;
  summary: string;
  source: string;
  url?: string;
};

export const PROCESS_CLOCKS: ProcessClock[] = [
  {
    region: "CAISO",
    summary:
      "Cluster 16 applications closed October 15, 2026. Customer engagement runs October 16, 2026 through January 13, 2027. The cluster study begins January 14, 2027.",
    source: "California ISO notice, Preliminary Cluster 16 Interconnection Queue posted",
    url: "https://www.caiso.com/notices/preliminary-cluster-16-interconnection-queue-posted",
  },
  {
    region: "ERCOT",
    summary:
      "No cluster application window was in the operator notices checked. ERCOT is outside the FERC Order 2023 cluster process.",
    source: "Checked December 1, 2026. No ERCOT cluster-window notice in this set.",
  },
  {
    region: "MISO",
    summary:
      "The 2026 DPP application deadline on MISO's generator interconnection page is January 15, 2027. The Phase 1 start date was listed as TBD.",
    source: "MISO, Generator Interconnection page",
    url: "https://www.misoenergy.org/planning/resource-utilization/generator-interconnection/",
  },
  {
    region: "PJM",
    summary:
      "Cycle 1 applications closed April 27, 2026. The August 24, 2026 schedule said reviews were posted August 3, 2026, and Phase I was anticipated to start September 28, 2026. That schedule did not post a later cycle deadline.",
    source:
      "PJM Inside Lines, August 22, 2025, and Interconnection Process Subcommittee cycle schedule, August 24, 2026",
    url: "https://insidelines.pjm.com/pjm-announces-application-deadline-for-first-cycle-of-new-interconnection-process/",
  },
  {
    region: "SPP",
    summary:
      "The first Consolidated Planning Process window opened April 1, 2026. SPP's October 2026 guide said that window was expected to close in mid-January 2027. Later windows are December 15 to February 15.",
    source: "SPP Generator Interconnection Business Guide and Practice, October 2026",
    url: "https://opsportal.spp.org/documents/studies/GuidelinesAndBusinessPracticesForGCP_V2.pdf",
  },
  {
    region: "Southeast",
    summary:
      "No single cluster calendar. Utilities in the Southeast each run their own generation interconnection process.",
    source: "No regional operator window applies to this whole region.",
  },
  {
    region: "West",
    summary:
      "No single cluster calendar. Utilities in the non-ISO West each run their own generation interconnection process.",
    source: "No regional operator window applies to this whole region.",
  },
  {
    region: "NYISO",
    summary:
      "NYISO's 2026 cluster training set the application window to open July 31, 2026 and run 45 days. That deck marked some tariff text as still pending at FERC.",
    source: "NYISO Standard Interconnection Procedures training, 2026",
    url: "https://www.nyiso.com/documents/20142/58432057/NYISO-Standard-Interconnections-Procedures-FINAL.pdf",
  },
  {
    region: "ISO-NE",
    summary:
      "The 2026 cluster request window was October 5 through November 19, 2026. The calendar shows the cluster study beginning January 20, 2027 and a final report on October 17, 2027. ISO-NE marks the later dates as estimates and says the tariff governs.",
    source: "ISO-NE Cluster Study Calendar and September 8, 2026 window notice",
    url: "https://www.iso-ne.com/static-assets/documents/100038/infographic-2026-cluster-study-calendar.pdf",
  },
];

const BY_REGION = new Map(PROCESS_CLOCKS.map((row) => [row.region, row]));

export function processClockFor(region: string): ProcessClock | undefined {
  return BY_REGION.get(region);
}
