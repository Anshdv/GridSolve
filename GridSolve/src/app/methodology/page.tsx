// Public overview only. The working model, weights, and screen logic stay in the product.
import type { Metadata } from "next";
import Link from "next/link";
import SiteNav from "@/components/SiteNav";
import { SiteFooter } from "@/components/SiteFooter";
import { datasetStats, model, tierMeta } from "@/lib/data";
import { FEMA_DISCLAIMER } from "@/lib/decision";
import {
  ENERGIZATION_SOURCE,
  NATIONAL_COD_2025,
  REGION_TIMING,
  monthSpan,
  nearestMonth,
} from "@/lib/energization";
import { ENERGY_MODEL } from "@/lib/energy";
import { pageMetadata, seoKeywords } from "@/lib/site";

export const metadata: Metadata = {
  ...pageMetadata.methodology,
  keywords: [...seoKeywords],
  openGraph: {
    title: `${pageMetadata.methodology.title} — GridSolve`,
    description: pageMetadata.methodology.description,
    url: "/methodology",
  },
  twitter: {
    title: `${pageMetadata.methodology.title} — GridSolve`,
    description: pageMetadata.methodology.description,
  },
};

const withdrawalPct = Math.round(datasetStats.nationalWithdrawalRate * 100);
const regionRows = Object.entries(model.region_validation);

export default function Methodology() {
  return (
    <main className="min-h-screen bg-[#07080a] text-neutral-200">
      <SiteNav />

      <div className="mx-auto max-w-3xl px-6 py-16 md:py-24">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-white [text-wrap:balance] md:text-4xl">
          Methodology
        </h1>
        <p className="mt-4 max-w-[65ch] text-[15.5px] leading-relaxed text-neutral-300 [text-wrap:pretty]">
          What the figures on GridSolve mean, and what they are not. The working
          model stays in the product.
        </p>

        <div className="mt-10 grid grid-cols-1 gap-8 border-y border-white/10 py-8 sm:grid-cols-3 sm:gap-0">
          <div className="sm:pr-6">
            <div className="font-tele text-[1.75rem] font-medium leading-none tracking-normal text-white tabular-nums">
              {datasetStats.total.toLocaleString("en-US")}
            </div>
            <div className="mt-3 text-sm font-medium text-neutral-200">Substations</div>
            <div className="mt-1 text-xs text-neutral-500">
              across {datasetStats.regions} ISO/RTO regions
            </div>
          </div>
          <div className="sm:border-l sm:border-white/10 sm:px-6">
            <div className="font-tele text-[1.75rem] font-medium leading-none tracking-normal text-white tabular-nums">
              {datasetStats.activeProjects.toLocaleString("en-US")}
            </div>
            <div className="mt-3 text-sm font-medium text-neutral-200">Active projects</div>
            <div className="mt-1 text-xs text-neutral-500">
              in the national interconnection queue
            </div>
          </div>
          <div className="sm:border-l sm:border-white/10 sm:pl-6">
            <div className="font-tele text-[1.75rem] font-medium leading-none tracking-normal text-white tabular-nums">
              {withdrawalPct}%
            </div>
            <div className="mt-3 text-sm font-medium text-neutral-200">Withdrawal rate</div>
            <div className="mt-1 text-xs text-neutral-500">
              capacity-weighted, national
            </div>
          </div>
        </div>

        <Section title="The record">
          <p>
            Queue positions and withdrawal history come from the interconnection
            queues the ISOs and RTOs publish, as compiled by Lawrence Berkeley
            National Laboratory in Queued Up. Connection costs come from that
            laboratory’s public studies of interconnection upgrades. Hazard
            context is FEMA’s National Risk Index. Weather is the public hourly
            record for a station near the site, and the energy page names that
            station.
          </p>
          <p className="mt-3">
            GridSolve does not run its own survey of the queue. When a public
            figure is missing, the screen says so or names the stand-in. A gap
            is not shown as a measurement.
          </p>
        </Section>

        <Section title="The queue">
          <p>
            GridSolve screens substations against the U.S. generation
            interconnection queue. Withdrawal rates come from each region’s own
            history of projects that already resolved, in or out. Adjusted
            megawatts apply that history to the generation still in queue.
          </p>
          <p className="mt-3">
            A survival model ranks which of those projects are more likely to
            withdraw. The ranking is checked separately in each region against
            projects that were not used to build it. Where that check is weak,
            the site says so.
          </p>
          <DataTable>
            <thead>
              <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-neutral-500">
                <th className="px-3 py-2.5 font-medium sm:px-4">Region</th>
                <th className="px-3 py-2.5 font-medium sm:px-4">Concordance</th>
                <th className="px-3 py-2.5 font-medium sm:px-4">Tier</th>
              </tr>
            </thead>
            <tbody>
              {regionRows.map(([region, validation]) => {
                const tier = tierMeta(validation.tier);
                return (
                  <tr key={region} className="border-b border-white/5 last:border-0">
                    <td className="whitespace-nowrap px-3 py-2.5 text-neutral-200 sm:px-4">{region}</td>
                    <td className="px-3 py-2.5 font-mono text-neutral-300 sm:px-4">
                      {validation.concordance != null ? validation.concordance.toFixed(3) : "—"}
                    </td>
                    <td className="px-3 py-2.5 sm:px-4">
                      <span
                        className="inline-block whitespace-nowrap rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-normal sm:px-2"
                        style={{ backgroundColor: tier.color + "22", color: tier.color }}
                      >
                        {tier.label}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </DataTable>
          <p className="mt-3 text-[13px] leading-relaxed text-neutral-400">
            Concordance is how often the higher-risk project is the one that
            withdraws first. 0.5 is a coin flip. Validated and usable can carry
            weight. Marginal is directional. Weak means rely on the observed
            withdrawal rate. PacifiCorp sites in Oregon, Washington, Idaho,
            Utah, and Wyoming are {model.pacificorp_concordance.toFixed(3)},
            stronger than the rest of the West.
          </p>
        </Section>

        <Section title="Time to operation">
          <p>
            For generation projects that reached commercial operation,{" "}
            {ENERGIZATION_SOURCE.publisher} reports how long the request took.
            The band is the middle half of those projects, in months, from{" "}
            {ENERGIZATION_SOURCE.report}. A data-center load is a different
            process, and a request filed now is not this cohort.
          </p>
          <DataTable>
            <thead>
              <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-neutral-500">
                <th className="px-3 py-2.5 font-medium sm:px-4">Region</th>
                <th className="px-3 py-2.5 font-medium sm:px-4">Year</th>
                <th className="px-3 py-2.5 font-medium sm:px-4">Projects</th>
                <th className="px-3 py-2.5 font-medium sm:px-4">Months</th>
                <th className="px-3 py-2.5 font-medium sm:px-4">Median</th>
              </tr>
            </thead>
            <tbody>
              {REGION_TIMING.map((row) => {
                const cohort = row.cod ?? row.agreementOnly;
                return (
                  <tr key={row.region} className="border-b border-white/5 last:border-0">
                    <td className="whitespace-nowrap px-3 py-2.5 text-neutral-200 sm:px-4">{row.region}</td>
                    <td className="px-3 py-2.5 font-mono text-neutral-300 sm:px-4">{cohort ? cohort.year : "—"}</td>
                    <td className="px-3 py-2.5 font-mono text-neutral-300 sm:px-4">{cohort ? cohort.n : "—"}</td>
                    <td className="px-3 py-2.5 font-mono text-neutral-300 sm:px-4">
                      {cohort ? monthSpan(cohort) : "—"}
                      {!row.cod && row.agreementOnly ? " to agreement" : ""}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-neutral-300 sm:px-4">
                      {cohort ? nearestMonth(cohort.medianMonths) : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </DataTable>
          <p className="mt-3 text-[13px] leading-relaxed text-neutral-400">
            Across regions, projects that reached operation in {NATIONAL_COD_2025.year} took{" "}
            {monthSpan(NATIONAL_COD_2025)} months, median {nearestMonth(NATIONAL_COD_2025.medianMonths)}.
          </p>
        </Section>

        <Section title="What the figures are not">
          <p>
            Adjusted megawatts are not hosting capacity, not unused headroom,
            and not a study of a new large load. Generation and load follow
            different processes.
          </p>
          <p className="mt-3">
            A connection cost is a historical median from past studies at that
            substation, or a regional stand-in when the site has none. It is
            not a quote.
          </p>
          <p className="mt-3">
            Some locations are surveyed points. Others are approximate county
            or state positions, and the map marks them that way.
          </p>
        </Section>

        <Section title="Scores">
          <p>
            A site with an active queue gets a Power score for interconnection
            screening. Where hazard data exists, it also gets a Risk score.
            Risk uses FEMA’s National Risk Index as a county-level screen, so
            sites in the same county share it. A combined view does not treat a
            site that is strong on only one of those axes as strong overall.
          </p>
          <p className="mt-3">
            The same score is what you see in the list, on the map, and in a
            comparison. Colors are relative to the sites in view. They are not
            a fixed passing grade, and the score is not the probability that a
            project will be approved.
          </p>
          <p className="mt-4 text-[13px] leading-relaxed text-neutral-500">{FEMA_DISCLAIMER}</p>
        </Section>

        <Section title="Facility power" last>
          <p>
            The energy view estimates the facility power a load would request
            at a substation, from the climate near that site. {ENERGY_MODEL.boundary}
          </p>
        </Section>

        <p className="mt-12 text-[14px] text-neutral-500">
          <Link
            href="/explorer"
            className="text-neutral-300 underline decoration-white/20 underline-offset-4 transition-colors hover:text-white hover:decoration-white/50"
          >
            See these numbers applied to real substations →
          </Link>
        </p>

        <p className="mt-16 border-t border-white/10 pt-6 text-[11px] leading-relaxed text-neutral-400">
          Public sources only: ISO/RTO interconnection queues and LBNL Queued
          Up, LBNL interconnection cost studies, FEMA’s National Risk Index,
          and the public weather record. GridSolve is not a utility and is not
          endorsed by those sources.
        </p>
      </div>
      <SiteFooter />
    </main>
  );
}

function DataTable({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-4 overflow-x-auto rounded-xl border border-white/10 bg-white/[0.02]">
      <table className="w-full text-left text-sm">{children}</table>
    </div>
  );
}

function Section({
  title,
  children,
  last,
}: {
  title: string;
  children: React.ReactNode;
  last?: boolean;
}) {
  return (
    <section className={`mt-12 ${last ? "" : "border-b border-white/5 pb-12"}`}>
      <h2 className="font-display text-lg font-medium text-white [text-wrap:balance]">{title}</h2>
      <div className="mt-3 text-[15px] leading-relaxed text-neutral-400 [text-wrap:pretty] [&_p]:max-w-[65ch]">
        {children}
      </div>
    </section>
  );
}
