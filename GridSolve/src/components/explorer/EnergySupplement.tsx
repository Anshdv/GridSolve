"use client";

import type { ClimateStation } from "@/lib/climate";
import {
  ARCHITECTURE_LIST,
  HOURS_PER_YEAR,
  ROOM_OVERHEAD,
  evaluateFlows,
  formatMw,
  loadProfile,
  type EnergyFlows,
  type LoadBin,
} from "@/lib/energy";

const MONO = "var(--font-mono), ui-monospace, monospace";
const INK = "#e7e9ee";
const MUTED = "#b7bcc8";
const POWER = "#3d7bff";
const HEAT = "#f0a63a";

function formatGwh(n: number): string {
  const rounded = n >= 100 ? Math.round(n) : Math.round(n * 10) / 10;
  return Number.isInteger(rounded) ? rounded.toLocaleString() : rounded.toFixed(1);
}

function LoadProfile({
  bins,
  itMw,
  peakDb,
}: {
  bins: LoadBin[];
  itMw: number;
  peakDb: number;
}) {
  if (bins.length === 0) return null;
  const width = 720;
  const height = 210;
  const padL = 44;
  const padR = 12;
  const padT = 16;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const maxMw = Math.max(...bins.map((bin) => bin.facilityMw), itMw, 1);
  const barW = plotW / bins.length;
  const yOf = (mw: number) => padT + plotH - (mw / maxMw) * plotH;
  const itY = yOf(itMw);
  const peakIndex = bins.reduce(
    (best, bin, index) => (Math.abs(bin.dbF - peakDb) < Math.abs(bins[best].dbF - peakDb) ? index : best),
    0
  );
  const mechanicalIndex = bins.findIndex((bin) => !bin.freeCooling);
  const showMax = itY - (padT + 8) > 16;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="Facility power across outdoor temperature bins">
      <line x1={padL} y1={itY} x2={width - padR} y2={itY} stroke={MUTED} strokeDasharray="3 4" />
      <text x={padL - 6} y={itY + 4} fill={MUTED} fontFamily={MONO} fontSize="11" textAnchor="end">
        IT
      </text>
      {showMax && (
        <text x={padL - 6} y={padT + 8} fill={MUTED} fontFamily={MONO} fontSize="11" textAnchor="end">
          {formatMw(maxMw)}
        </text>
      )}
      {bins.map((bin, index) => {
        const x = padL + index * barW;
        const y = yOf(bin.facilityMw);
        const h = padT + plotH - y;
        const peak = index === peakIndex;
        const compressorStart =
          index === mechanicalIndex && mechanicalIndex > 1 && index < bins.length - 2 && !peak;
        return (
          <g key={bin.dbF}>
            <rect
              x={x + 1}
              y={y}
              width={Math.max(barW - 2, 1)}
              height={Math.max(h, 0)}
              fill={bin.freeCooling ? POWER : HEAT}
              opacity={peak ? 1 : 0.55}
              stroke={peak ? INK : "none"}
              strokeWidth={peak ? 1 : 0}
            />
            {(index === 0 || index === bins.length - 1 || peak || compressorStart) && (
              <text
                x={x + barW / 2}
                y={height - 8}
                fill={compressorStart ? HEAT : peak ? INK : MUTED}
                fontFamily={MONO}
                fontSize="11"
                textAnchor="middle"
              >
                {Math.round(bin.dbF)}°
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

export default function EnergySupplement({
  flows,
  station,
}: {
  flows: EnergyFlows;
  station: ClimateStation;
}) {
  const profile = loadProfile(flows.itMw, flows.architecture, station);
  const spec = ARCHITECTURE_LIST.find((item) => item.id === flows.architecture);
  const threshold = spec ? spec.freeCoolingSetpointF - spec.freeCoolingApproachF : null;
  const adder = flows.peak.total - flows.peak.it;
  const compressorHours = Math.max(0, HOURS_PER_YEAR - flows.freeCoolingHours);
  const heatPeak = flows.peak.it * (1 + ROOM_OVERHEAD);
  const compared = ARCHITECTURE_LIST.map((architecture) => {
    const result = evaluateFlows(flows.itMw, architecture.id, flows.utilization, station);
    if (result == null || typeof result === "string") return null;
    return { architecture, result };
  }).filter((row) => row != null);

  return (
    <section className="mt-8 border-t border-white/10 pt-6">
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <h2 className="text-sm font-medium text-white">Facility power by outdoor temperature</h2>
          <p className="mt-1 text-[11px] leading-relaxed text-neutral-300">
            Each bar is nameplate facility power in a 5°F bin
            {spec ? `, against ${spec.outdoor}` : ""}. Blue is the economizer. Amber is the compressor.
            The dashed line is the IT nameplate. The bright bar sets the peak.
            {threshold != null ? ` The compressor starts above ${threshold}°F.` : ""}
          </p>
          <div className="mt-3">
            <LoadProfile bins={profile} itMw={flows.itMw} peakDb={flows.warmestBinF} />
          </div>
        </div>

        <div className="min-w-0">
          <h2 className="text-sm font-medium text-white">Same load, three plants</h2>
          <p className="mt-1 text-[11px] leading-relaxed text-neutral-300">
            The IT nameplate and utilization stay put. Only the cooling plant changes.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="text-[11px] text-neutral-400">
                  <th className="py-1 pr-3 font-normal">Plant</th>
                  <th className="py-1 pr-3 font-normal">Peak</th>
                  <th className="py-1 pr-3 font-normal">Peak PUE</th>
                  <th className="py-1 pr-3 font-normal">Annual PUE</th>
                  <th className="py-1 font-normal">Economizer</th>
                </tr>
              </thead>
              <tbody>
                {compared.map((row) => {
                  const selected = row.architecture.id === flows.architecture;
                  return (
                    <tr
                      key={row.architecture.id}
                      className={
                        selected
                          ? "border-b border-[var(--accent)] text-white"
                          : "text-neutral-400"
                      }
                    >
                      <th className="py-1.5 pr-3 text-left text-[13px] font-medium">
                        {row.architecture.label}
                        {selected ? <span className="sr-only">, selected</span> : null}
                      </th>
                      <td className="py-1.5 pr-3 font-tele text-[13px] tabular-nums">
                        {formatMw(row.result.peakFacilityMw)} MW
                      </td>
                      <td className="py-1.5 pr-3 font-tele text-[13px] tabular-nums">
                        {row.result.peakPue.toFixed(2)}
                      </td>
                      <td className="py-1.5 pr-3 font-tele text-[13px] tabular-nums">
                        {row.result.annualPue.toFixed(2)}
                      </td>
                      <td className="py-1.5 font-tele text-[13px] tabular-nums">
                        {Math.round(row.result.freeCoolingHours).toLocaleString()} h
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-white/10 pt-4 sm:grid-cols-4">
        <Metric
          label="Interconnection adder"
          value={`${formatMw(adder)} MW`}
          detail="Peak facility minus the IT nameplate."
        />
        <Metric
          label="Compressor hours"
          value={`${Math.round(compressorHours).toLocaleString()} h`}
          detail={`${Math.round((compressorHours / HOURS_PER_YEAR) * 100)}% of the year.`}
        />
        <Metric
          label="Annual IT energy"
          value={`${formatGwh(flows.annual.it)} GWh`}
          detail={`Facility total ${formatGwh(flows.annual.total)} GWh.`}
        />
        <Metric
          label="Heat at the peak"
          value={`${formatMw(heatPeak)} MW`}
          detail="Thermal. IT plus the room overhead."
        />
      </dl>
    </section>
  );
}

function Metric({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div>
      <dt className="text-[11px] text-neutral-300">{label}</dt>
      <dd className="mt-1 font-tele text-sm text-white tabular-nums">{value}</dd>
      <dd className="mt-1 text-[11px] leading-relaxed text-neutral-400">{detail}</dd>
    </div>
  );
}
