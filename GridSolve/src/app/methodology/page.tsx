// Plain-prose explanation of what the model does and doesn't do. Every number
// here is read from data/gridsolve.json (the model{} block and derived dataset
// aggregates) — nothing hardcoded.
import type { Metadata } from "next";
import Link from "next/link";
import SiteNav from "@/components/SiteNav";
import { SiteFooter } from "@/components/SiteFooter";
import DriversChart from "@/components/DriversChart";
import { model, drivers, datasetStats, tierMeta } from "@/lib/data";
import { HAZARD_WEIGHTS } from "@/lib/scores";
import {
  ENERGIZATION_SOURCE,
  NATIONAL_COD_2025,
  REGION_TIMING,
  monthSpan,
  nearestMonth,
} from "@/lib/energization";
import { EIA_PLANT_COST, EIA_PLANTS } from "@/lib/onsiteCost";
import {
  ARCHITECTURE_LIST,
  COP_MAX,
  COP_MIN,
  ELECTRICAL_LOSS,
  ENERGY_MODEL,
  HOURS_PER_YEAR,
  PEAK_BIN_MIN_HOURS,
  ROOM_OVERHEAD,
  SECOND_LAW_EFFICIENCY,
  TRANSPORT_FREE,
  TRANSPORT_MECHANICAL,
  UTILIZATION_DEFAULT,
} from "@/lib/energy";
import climateMeta from "../../../data/climate-meta.json";
import { PROCESS_CLOCK_CHECKED, PROCESS_CLOCKS } from "@/lib/processClock";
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

function percent(fraction: number): string {
  const value = fraction * 100;
  return `${Number.isInteger(value) ? value : Number(value.toFixed(1))}%`;
}

const TIER_GLOSS =
  "Validated / Usable = safe to weight heavily. Marginal = directional only. Weak = limited signal — rely more on the empirical withdrawal rate than on the model's ranking.";

export default function Methodology() {
  // Regional validation table, straight from the model block.
  const regionRows = Object.entries(model.region_validation);

  return (
    <main className="min-h-screen bg-[#07080a] text-neutral-200">
      <SiteNav />

      <div className="mx-auto max-w-3xl px-6 py-16 md:py-24">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-white [text-wrap:balance] md:text-4xl">
          Interconnection queue model methodology
        </h1>
        <p className="mt-4 max-w-[70ch] text-[15.5px] leading-relaxed text-neutral-400 [text-wrap:pretty]">
          How GridSolve applies observed withdrawal rates, checks the survival
          model by region, and computes withdrawal-adjusted queue megawatts.
        </p>
        <p className="mt-5 max-w-[70ch] text-[15.5px] leading-relaxed text-neutral-300 [text-wrap:pretty]">
          This page shows exactly where the model is strong, where it&apos;s
          weak, and how every score is calculated — so you can weigh our
          numbers against your own judgment.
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

        <Section title="What the model predicts">
          <p>
            GridSolve models the survival of{" "}
            <span className="text-neutral-200">generation-interconnection</span>{" "}
            queue projects — the odds that a proposed generator (solar, wind,
            storage, and similar) withdraws from the interconnection queue
            before reaching commercial operation, based on the project&apos;s
            attributes and queue position.
          </p>
          <p className="mt-3">
            It does <span className="text-neutral-200">not</span> model data
            center or other large-load interconnection requests. Large loads
            typically interconnect through a separate process at PacifiCorp
            and most utilities, governed by different tariffs and study
            procedures than the generation queue this model is trained on.
            Adjusted megawatts are the generation queue after the observed
            withdrawal rate. They are not spare capacity for a new load, and
            this page does not describe a load interconnection study.
          </p>
        </Section>

        <Section title="Coverage">
          <p>
            This dataset is national:{" "}
            <span className="text-neutral-200">{model.coverage}</span> — about{" "}
            <span className="text-neutral-200">
              {datasetStats.total.toLocaleString("en-US")} substations
            </span>{" "}
            across {datasetStats.regions} ISO/RTO regions and{" "}
            {datasetStats.states} states. Withdrawal rates are computed{" "}
            <span className="text-neutral-200">empirically within each
            region</span>, from that region&apos;s own resolved projects — they
            are observed history, not model extrapolation. The national,
            capacity-weighted withdrawal share is{" "}
            <span className="text-neutral-200">{withdrawalPct}%</span>, but
            regional base rates range from ~25% (ERCOT) to ~92% (NYISO).
          </p>
        </Section>

        <Section title="Model reliability varies by region">
          <p>
            The survival model&apos;s <span className="text-neutral-200">predictive</span>{" "}
            quality is not uniform. It was validated separately in each region,
            and concordance — the probability it ranks the project that
            withdraws first as the higher-risk one (0.5 is a coin flip, 1.0 is
            perfect) — differs widely. Every region now has a held-out score;
            strength still varies.
          </p>
          <div className="mt-4 overflow-x-auto rounded-xl border border-white/10 bg-white/[0.02]">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-neutral-500">
                  <th className="px-3 py-2.5 font-medium sm:px-4">Region</th>
                  <th className="px-3 py-2.5 font-medium sm:px-4">Concordance</th>
                  <th className="px-3 py-2.5 font-medium sm:px-4">Tier</th>
                </tr>
              </thead>
              <tbody>
                {regionRows.map(([region, v]) => {
                  const t = tierMeta(v.tier);
                  return (
                    <tr key={region} className="border-b border-white/5 last:border-0">
                      <td className="whitespace-nowrap px-3 py-2.5 text-neutral-200 sm:px-4">
                        {region}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-neutral-300 sm:px-4">
                        {v.concordance != null ? v.concordance.toFixed(3) : "—"}
                      </td>
                      <td className="px-3 py-2.5 sm:px-4">
                        <span
                          className="inline-block whitespace-nowrap rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-normal sm:px-2"
                          style={{ backgroundColor: t.color + "22", color: t.color }}
                          title={t.blurb}
                        >
                          {t.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[13px] leading-relaxed text-neutral-400">
            {TIER_GLOSS} PacifiCorp substations in OR, WA, ID, UT, and WY carry
            concordance {model.pacificorp_concordance.toFixed(3)} (validated),
            which is stronger than the rest of the West row.
          </p>
          <p className="mt-4">
            Because the withdrawal rates are empirical, the capacity numbers
            stay meaningful even where the survival model is weak — the tier is
            a caveat about the model&apos;s <span className="text-neutral-200">forward
            prediction</span>, not the observed history. Every substation&apos;s
            panel shows its region&apos;s tier so you can weight the score
            accordingly.
          </p>
        </Section>

        <Section title="What predicts withdrawal">
          <p>
            Hazard ratios above 1 raise the chance a project withdraws;
            below 1 lowers it. These are the features the survival model
            weighs most heavily.
          </p>
          <div className="mt-2 rounded-xl border border-white/10 bg-white/[0.02] p-5 md:p-6">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="font-display text-sm font-medium text-white">
                What predicts withdrawal
              </h3>
              <span className="font-tele shrink-0 text-[11px] text-neutral-500">
                hazard ratio
              </span>
            </div>
            <DriversChart drivers={drivers} />
            <p className="mt-1 text-[11px] text-neutral-500">
              &gt;1 = more likely to withdraw.
            </p>
          </div>
        </Section>

        <Section title="How the GridSolve Site Score works" breakBefore>
          <p>
            Every substation with an active queue gets a single 0–100{" "}
            <span className="text-neutral-200">GridSolve Site Score</span>{" "}
            — our attempt to combine four separate facts into one holistic
            read on how suitable a site looks for a data center
            interconnection. It is a weighted blend of four components:
          </p>
          <ul className="mt-3 list-disc space-y-2 pl-5">
            <li>
              <span className="text-neutral-200">Scale (30%)</span> — how much
              MW has queued at this substation, log-scaled against the
              nation&apos;s busiest sites. Heavy queue activity is the proxy
              this dataset has for a busy transmission point. It is not a
              hosting-capacity measurement.
            </li>
            <li>
              <span className="text-neutral-200">Phantom (20%)</span> — the
              share of that queue expected to withdraw. Counterintuitively,
              high is <span className="text-neutral-200">good</span>: a
              queue full of speculative projects means capacity will free up
              once they drop out.
            </li>
            <li>
              <span className="text-neutral-200">Cost (35%)</span> — the
              median historical cost to connect, log-scaled (the heaviest
              weight, since network upgrade cost is often the deciding
              factor in whether a site pencils out).
            </li>
            <li>
              <span className="text-neutral-200">Viability (15%)</span> — the
              inverse of this specific site&apos;s own historical withdrawal
              rate. High historical withdrawal is{" "}
              <span className="text-neutral-200">bad</span> here: it means
              the site itself tends to kill projects, not just that its
              current queue is inflated.
            </li>
          </ul>
          <p className="mt-3">
            <span className="text-neutral-200">Phantom versus viability</span>{" "}
            is the score&apos;s subtlest distinction: a high phantom rate
            says this generation of the queue is speculative and will clear
            out; a high historical withdrawal rate says projects that try to
            build here tend to fail regardless. Cost is what separates a
            site that&apos;s cheap once the phantom projects clear (genuinely
            promising) from one that&apos;s just expensive everywhere
            (genuinely weak) — which is why cost carries the heaviest weight.
          </p>
          <p className="mt-3">
            These four weights (30/20/35/15) are{" "}
            <span className="text-neutral-200">our editorial judgment</span>,
            not something derived from the data or fit to an outcome — no
            outcome for &quot;good data center site&quot; exists in this
            dataset to fit against. Missing cost data is filled in with the
            national median and the score&apos;s confidence is reduced accordingly
            (shown on each substation&apos;s detail panel), and a score with
            few historical projects behind it is pulled back toward a
            neutral 50 rather than trusted at face value.
          </p>
          <p className="mt-3">
            The score is also strictly{" "}
            <span className="text-neutral-200">relative</span>: colors on the
            map and in the list are the top/middle/bottom third of{" "}
            <span className="text-neutral-200">the current view</span>,
            recomputed live from whatever&apos;s filtered in — so filtering to
            one region re-bands the colors to that region. They are not fixed
            cutoffs and not an absolute standard.
          </p>
          <p className="mt-3 rounded-lg border border-amber-500/20 bg-amber-500/[0.06] p-4 text-amber-200/90">
            <span className="font-medium text-amber-200">Key limitation:</span>{" "}
            this dataset has no published hosting-capacity figure, so
            &quot;scale&quot; is inferred entirely from queue activity. A
            substation with no current queue may be genuinely uncontested
            headroom, or it may simply be too small to ever serve a
            large load — this score cannot tell those two apart, which is
            also why substations with no active queue aren&apos;t scored at
            all rather than being guessed at.
          </p>
        </Section>

        <Section title="Two axes: Power and Risk" breakBefore>
          <p>
            GridSolve now scores every site on{" "}
            <span className="text-neutral-200">two separate axes</span> rather
            than folding everything into one number. The{" "}
            <span className="text-neutral-200">Power</span> score is the
            interconnection-suitability read described above (higher is better).
            The <span className="text-neutral-200">Risk</span> score is a natural-hazard
            safety read from FEMA data (higher is safer). A{" "}
            <span className="text-neutral-200">Combined</span> score blends them
            but deliberately penalizes lopsided sites — a site has to be decent
            on <span className="text-neutral-200">both</span> axes to score high.
          </p>
          <p className="mt-3">
            They are kept separate on purpose. A high-hazard site may be a hard
            no for one developer and a priced-in cost for another — the tool
            shows the tradeoff rather than deciding it for you. Merging them into
            a single verdict would hide exactly the judgment call that belongs to
            the person siting the project. That&apos;s why the explorer offers a
            Power × Risk quadrant as the headline visual: it plots where a site
            sits on both, instead of collapsing it to one rank.
          </p>
        </Section>

        <Section title="How the Risk score works">
          <p>
            The Risk score is a weighted average of a site&apos;s FEMA National
            Risk Index hazard scores (each 0–100, higher = worse), subtracted
            from 100 so that a higher Risk score means a{" "}
            <span className="text-neutral-200">safer</span> site. Only the
            hazards present for a site are averaged, and the weights are
            renormalized over those present. The weights are:
          </p>
          <div className="mt-4 overflow-x-auto rounded-xl border border-white/10 bg-white/[0.02]">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-neutral-500">
                  <th className="px-4 py-2.5 font-medium">Hazard</th>
                  <th className="px-4 py-2.5 font-medium">Weight</th>
                </tr>
              </thead>
              <tbody>
                {HAZARD_WEIGHTS.map((h) => (
                  <tr key={h.key} className="border-b border-white/5 last:border-0">
                    <td className="px-4 py-2.5 text-neutral-200">{h.label}</td>
                    <td className="px-4 py-2.5 font-mono text-neutral-300">
                      {h.weight.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-4">
            These weights are{" "}
            <span className="text-neutral-200">our editorial judgment</span> of
            relative concern for siting a data center — they are not derived from
            the data or fit to any outcome. A different developer might weight
            them differently, and reasonably so.
          </p>
          <p className="mt-3">
            The FEMA scores are{" "}
            <span className="text-neutral-200">county-level composite risk</span>{" "}
            — a loss-weighted index combining a hazard&apos;s frequency and its
            expected consequences. They are a{" "}
            <span className="text-neutral-200">first-pass screen</span>, not a
            site-specific engineering assessment: two substations in the same
            county carry the same hazard scores regardless of their exact siting,
            elevation, or local mitigation.
          </p>
          <p className="mt-4 rounded-lg border border-white/10 bg-white/[0.03] p-4 text-[13px] leading-relaxed text-neutral-400">
            This product uses the Federal Emergency Management Agency&apos;s
            National Risk Index but is not endorsed by FEMA. FEMA cannot vouch
            for the data or analyses derived from these data.
          </p>
        </Section>

        <Section title="Your load against this queue">
          <p>
            The explorer can hold a load against a substation. You enter a
            target in MW and, optionally, on-site generation in MW. Net grid
            load is the target minus that on-site figure, floored at zero.
            Coverage compares that net load with the substation&apos;s
            withdrawal-adjusted MW.
          </p>
          <p className="mt-3">
            The historical upgrade cost multiplies the $/kW figure by the
            net MW, and again by the full target. When the substation has its
            own study median, that median is used. When it does not, the
            screen uses the median of studied substations in the same region
            and says so. On-site MW reduces the grid MW that historical cost
            is applied to.
          </p>
          <p className="mt-3">
            The same on-site MW is also priced at EIA&apos;s{" "}
            {EIA_PLANT_COST.year} national average construction cost for plants
            that were installed that year:{" "}
            {EIA_PLANTS.map(
              (plant) =>
                `${plant.label} $${plant.usdPerKw.toLocaleString()}/kW`
            ).join(", ")}
            . {EIA_PLANT_COST.source} Those averages are not a design for the
            site, and they do not include the cost of interconnecting the
            plant.
          </p>
          <p className="mt-3">
            The same two inputs apply to every column in compare, and they
            are written into the page URL as <span className="font-mono text-neutral-300">mw</span> and{" "}
            <span className="font-mono text-neutral-300">onsite</span> so a
            link reopens the screen. Diligence CSV exports include the
            resulting net MW, shortfall, and historical upgrade cost.
          </p>
          <p className="mt-3 rounded-lg border border-amber-500/20 bg-amber-500/[0.06] p-4 text-amber-200/90">
            This is arithmetic on generation-queue MW and historical upgrade
            cost. It is not a load interconnection study, and adjusted MW is
            not unused headroom at a substation with an empty queue.
          </p>
        </Section>

        <Section title="Facility energy">
          <p>
            The energy screen does not copy the queued MW into the IT load.
            It starts from a 20, 50, 100, or 300 MW preset, or a custom
            nameplate, and shows queued MW only as a reference. The substation
            detail has its own Energy section. Energy opens that balance on
            its own page and draws where the
            substation power goes: IT equipment, the cooling plant, fans and
            pumps, and UPS and distribution losses. The IT nameplate, cooling
            architecture, and utilization on that page change the drawing.
            The drawing is a one-line of the facility: the substation feed, the
            server hall, the cooling plant for the architecture you pick, and
            the heat rejected outdoors. Below that drawing, facility power is
            plotted across the station’s temperature bins, the same IT load is
            scored on air, water, and liquid plants, and the page lists the
            interconnection adder, compressor hours, annual IT energy, and
            heat rejected at the peak.
            The page also reports annual PUE, annual energy, peak PUE, and
            peak facility MW. Annual PUE is annual facility energy
            divided by annual IT energy. Annual IT energy is the nameplate
            times utilization times {HOURS_PER_YEAR.toLocaleString()} hours.
            The default utilization is {UTILIZATION_DEFAULT}. Peak facility MW
            is the nameplate, not the utilized load, times PUE on the warmest
            dry-bulb bin that averages at least {PEAK_BIN_MIN_HOURS}{" "}hour a
            year. A rarer spike does not set the peak. That bin is the
            station&apos;s own sample. It is not an ASHRAE design day.
          </p>
          <p className="mt-3">
            <span className="text-neutral-200">Use peak as target load</span>{" "}
            writes the peak request into the queue target and leaves the IT
            nameplate where it is. Peak MW and annual energy are shown as a
            low, base, and high estimate. The base case is the assumptions on
            the page. Each substation uses the nearest NOAA station by
            great-circle distance to the plotted point; the page names that
            station, gives the distance, and warns past 50 miles. Grid fit
            compares the peak request with withdrawal-adjusted generation MW.
            That figure is not hosting capacity. The interconnection cost is
            the peak request times 1,000 times the historical median $/kW, and
            it is not a quote.
          </p>
          <p className="mt-3">
            Hours come from {climateMeta.source} ({climateMeta.years[0]}–
            {climateMeta.years[1]}).{" "}
            <a
              href={climateMeta.url}
              className="text-neutral-300 underline decoration-white/20 underline-offset-2 hover:text-white"
            >
              ISD-Lite
            </a>{" "}
            is public domain. Each station stores average hours in{" "}
            {climateMeta.bin_width_f}°F dry-bulb bins, with the mean wet-bulb
            of the hours in the bin. {climateMeta.wet_bulb} The balance
            rescales those hours to {HOURS_PER_YEAR.toLocaleString()} so a
            missing observation does not shrink the annual total.
          </p>
          <p className="mt-3">
            {climateMeta.selection} This build uses {climateMeta.station_count}{" "}
            stations. {climateMeta.assignment} The median distance is{" "}
            {climateMeta.median_distance_km} km, and the farthest is{" "}
            {climateMeta.max_distance_km} km. {climateMeta.approximate_count}{" "}
            sites are plotted from a county or state point. They still receive
            a station, and the panel says the climate is tied to that point.{" "}
            {climateMeta.short_record_rule} {climateMeta.short_record_count} stations
            in this build are flagged for that.
          </p>
          <p className="mt-3">
            Heat rejected is IT power plus {percent(ROOM_OVERHEAD)}. When the
            outdoor temperature plus the approach is at or below the setpoint,
            compressor power is zero and transport power is{" "}
            {percent(TRANSPORT_FREE)} of IT. Otherwise COP is{" "}
            {SECOND_LAW_EFFICIENCY.toFixed(2)} × T
            <sub>cold</sub> / (T<sub>hot</sub> − T<sub>cold</sub>), with
            temperatures in kelvin. {ENERGY_MODEL.carnot} T<sub>cold</sub> is
            the evaporator temperature below. T<sub>hot</sub> is the outdoor
            temperature that architecture tracks, plus its condenser approach.
            Transport power is then {percent(TRANSPORT_MECHANICAL)} of IT.
            Electrical losses are {percent(ELECTRICAL_LOSS)} of IT and are not
            divided by the COP. {ENERGY_MODEL.boundary}
          </p>
          <div className="mt-4 overflow-x-auto rounded-xl border border-white/10 bg-white/[0.02]">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-neutral-500">
                  <th className="px-3 py-2.5 font-medium sm:px-4">Architecture</th>
                  <th className="px-3 py-2.5 font-medium sm:px-4">Tracks</th>
                  <th className="px-3 py-2.5 font-medium sm:px-4">Free cooling</th>
                  <th className="px-3 py-2.5 font-medium sm:px-4">Evaporator</th>
                  <th className="px-3 py-2.5 font-medium sm:px-4">Condenser approach</th>
                </tr>
              </thead>
              <tbody>
                {ARCHITECTURE_LIST.map((architecture) => (
                  <tr key={architecture.id} className="border-b border-white/5 last:border-0">
                    <td className="px-3 py-2.5 text-neutral-200 sm:px-4">
                      {architecture.detail}
                    </td>
                    <td className="px-3 py-2.5 text-neutral-400 sm:px-4">
                      {architecture.outdoor}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-neutral-300 sm:px-4">
                      outdoor + {architecture.freeCoolingApproachF}°F ≤{" "}
                      {architecture.freeCoolingSetpointF}°F
                    </td>
                    <td className="px-3 py-2.5 font-mono text-neutral-300 sm:px-4">
                      {architecture.evaporatorF}°F
                    </td>
                    <td className="px-3 py-2.5 font-mono text-neutral-300 sm:px-4">
                      {architecture.condenserApproachF}°F
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 overflow-x-auto rounded-xl border border-white/10 bg-white/[0.02]">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-neutral-500">
                  <th className="px-3 py-2.5 font-medium sm:px-4">Term</th>
                  <th className="px-3 py-2.5 font-medium sm:px-4">Value</th>
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    ["Room overhead", percent(ROOM_OVERHEAD) + " of IT"],
                    ["Electrical loss", percent(ELECTRICAL_LOSS) + " of IT"],
                    ["Transport, free cooling", percent(TRANSPORT_FREE) + " of IT"],
                    ["Transport, mechanical", percent(TRANSPORT_MECHANICAL) + " of IT"],
                    ["Second-law efficiency", SECOND_LAW_EFFICIENCY.toFixed(2)],
                    ["COP clamp", `${COP_MIN}–${COP_MAX}`],
                    ["Default utilization", String(UTILIZATION_DEFAULT)],
                    [
                      "Peak bin",
                      `Warmest dry-bulb bin with at least ${PEAK_BIN_MIN_HOURS} hour in the average year`,
                    ],
                  ] as const
                ).map(([term, value]) => (
                  <tr key={term} className="border-b border-white/5 last:border-0">
                    <td className="px-3 py-2.5 text-neutral-200 sm:px-4">{term}</td>
                    <td className="px-3 py-2.5 font-mono text-neutral-300 sm:px-4">{value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3">
            Architecture and utilization are shared by compare and are written
            into the page URL as <span className="font-mono text-neutral-300">arch</span> and{" "}
            <span className="font-mono text-neutral-300">util</span>. A pinned
            IT nameplate is <span className="font-mono text-neutral-300">it</span>.
            Diligence CSV exports include the IT MW, architecture, utilization,
            annual PUE, peak PUE, annual energy, peak facility MW, free-cooling
            hours, and the station id.
          </p>
          <p className="mt-3 rounded-lg border border-amber-500/20 bg-amber-500/[0.06] p-4 text-amber-200/90">
            {ENERGY_MODEL.boundary} The screen does not recolor the map. There
            is no default IT load that should rank the catalog.
          </p>
        </Section>

        <Section title="Your study file">
          <p>
            The Diligence plan can read a CSV of your own study results. A row
            needs a substation name and either cost per kW or a total cost in
            dollars. An in-service date is optional, written as a year, a
            year and month, or a full date. The file stays in the browser
            session. It is not sent to GridSolve. A row appears on the
            substation whose name matches.
          </p>
        </Section>

        <Section title="Generation cluster clock">
          <p>
            Next to the completed-generator band, each region shows the
            generation interconnection calendar that was posted when this page
            was checked ({PROCESS_CLOCK_CHECKED}). It is the operator&apos;s
            process clock for new generation requests. It is not a date for a
            large load.
          </p>
          <div className="mt-4 overflow-x-auto rounded-xl border border-white/10 bg-white/[0.02]">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-neutral-500">
                  <th className="px-3 py-2.5 font-medium sm:px-4">Region</th>
                  <th className="px-3 py-2.5 font-medium sm:px-4">Calendar</th>
                </tr>
              </thead>
              <tbody>
                {PROCESS_CLOCKS.map((row) => (
                  <tr key={row.region} className="border-b border-white/5 last:border-0">
                    <td className="whitespace-nowrap px-3 py-2.5 align-top text-neutral-200 sm:px-4">
                      {row.region}
                    </td>
                    <td className="px-3 py-2.5 text-neutral-400 sm:px-4">
                      {row.summary}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        <Section title="Time from request to operation">
          <p>
            Each region shows how long generation projects that{" "}
            <span className="text-neutral-200">reached commercial operation</span>{" "}
            took from the interconnection request. The band is the 25th to
            75th percentile, in months, from {ENERGIZATION_SOURCE.publisher},{" "}
            {ENERGIZATION_SOURCE.report} ({ENERGIZATION_SOURCE.file}, sheet
            &quot;{ENERGIZATION_SOURCE.sheet}&quot;). Months in the table are
            rounded to the nearest month.
          </p>
          <p className="mt-3">
            The year shown is the latest in-service year with at least 10
            completions. NYISO&apos;s latest year at or after 2022 has 9
            completions and is kept with that note. ISO-NE has no row on this
            sheet, so the panel shows 2025 request-to-agreement time instead
            and labels it as such.
          </p>
          <div className="mt-4 overflow-x-auto rounded-xl border border-white/10 bg-white/[0.02]">
            <table className="w-full text-left text-sm">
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
                      <td className="whitespace-nowrap px-3 py-2.5 text-neutral-200 sm:px-4">
                        {row.region}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-neutral-300 sm:px-4">
                        {cohort ? cohort.year : "—"}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-neutral-300 sm:px-4">
                        {cohort ? cohort.n : "—"}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-neutral-300 sm:px-4">
                        {cohort ? monthSpan(cohort) : "—"}
                        {!row.cod && row.agreementOnly ? " to IA" : ""}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-neutral-300 sm:px-4">
                        {cohort ? nearestMonth(cohort.medianMonths) : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-3">
            Across regions, projects that reached operation in{" "}
            {NATIONAL_COD_2025.year} took{" "}
            <span className="text-neutral-200">
              {monthSpan(NATIONAL_COD_2025)} months
            </span>{" "}
            (median {nearestMonth(NATIONAL_COD_2025.medianMonths)}, n={NATIONAL_COD_2025.n}).{" "}
            {ENERGIZATION_SOURCE.population} A data-center load uses a different
            tariff, and a request filed now is not this cohort.
          </p>
        </Section>

        <Section title="Cost figures">
          <p>
            Every $/kW figure on a substation is a{" "}
            <span className="text-neutral-200">historical median</span> network
            upgrade cost, drawn from prior interconnection studies at that
            substation. It is not a quote, not an estimate for any specific
            project, and can vary substantially by project size, technology,
            and when it enters the queue. The published file stores one median
            per substation, so a site with several studies still shows a single
            number, along with how many studies went into it.
          </p>
          <p className="mt-3">
            The range next to it is the 25th-to-75th percentile of those
            medians among <span className="text-neutral-200">other studied
            substations in the same region</span>. It describes the region,
            not the spread of the studies at the site you are looking at.
          </p>
        </Section>

        <Section title="Queued MW">
          <p>
            <span className="text-neutral-200">queued_mw</span> is the MW
            currently sitting in the interconnection queue at a substation —
            it is not the utility&apos;s published hosting-capacity limit, and
            it is not fixed: projects enter and leave the queue continuously.
          </p>
        </Section>

        <Section title="Coordinates" last>
          <p>
            Verified substation coordinates are sourced from:{" "}
            <span className="text-neutral-200">{model.coord_source}</span> —
            only about{" "}
            {Math.round((datasetStats.exactCoords / datasetStats.total) * 100)}%
            of substations carry them. The rest are plotted at an{" "}
            <span className="text-neutral-200">approximate</span> position from
            their county (or, failing that, state) and drawn faded on the map,
            so they read as a rough area rather than a precise point.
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
          Source: ISO/RTO interconnection queues (LBNL Queued Up) and LBNL
          interconnection cost studies. Withdrawal rates are empirical, per
          region; survival-model validation varies by region.
        </p>
      </div>
      <SiteFooter />
    </main>
  );
}

function Section({
  title,
  children,
  last,
  breakBefore,
}: {
  title: string;
  children: React.ReactNode;
  last?: boolean;
  breakBefore?: boolean;
}) {
  return (
    <section
      className={`${breakBefore ? "mt-20 pt-4" : "mt-12"} ${
        last ? "" : "border-b border-white/5 pb-12"
      }`}
    >
      <h2 className="font-display text-lg font-medium text-white [text-wrap:balance]">
        {title}
      </h2>
      <div className="mt-3 text-[15px] leading-relaxed text-neutral-400 [text-wrap:pretty] [&_p]:max-w-[70ch] [&_ul]:max-w-[70ch]">
        {children}
      </div>
    </section>
  );
}
