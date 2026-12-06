"use client";

import {
  ARCHITECTURES,
  HOURS_PER_YEAR,
  ROOM_OVERHEAD,
  formatMw,
  type CoolingArchitecture,
  type EnergyFlows,
} from "@/lib/energy";

const SANS = "var(--font-sans), system-ui, sans-serif";
const MONO = "var(--font-mono), ui-monospace, monospace";
const INK = "#e7e9ee";
const MUTED = "#b7bcc8";
const POWER = "#3d7bff";
const HEAT = "#f0a63a";
const COOLANT = "#8eb6ff";
const LINE = "rgba(255,255,255,0.42)";
const PANEL = "#101218";

function formatAmount(n: number, unit: "MW" | "GWh"): string {
  if (unit === "MW") return `${formatMw(n)} MW`;
  const rounded = n >= 100 ? Math.round(n) : Math.round(n * 10) / 10;
  const text = Number.isInteger(rounded) ? rounded.toLocaleString() : rounded.toFixed(1);
  return `${text} GWh`;
}

function percent(part: number, total: number): string {
  if (total <= 0) return "0%";
  return `${Math.round((part / total) * 100)}%`;
}

function weight(part: number, total: number): number {
  if (!(total > 0)) return 1.5;
  return 1.5 + (part / total) * 4.5;
}

function binRange(midpointF: number): string {
  const fmt = (n: number) => {
    const rounded = Math.round(n * 10) / 10;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  };
  return `${fmt(midpointF - 2.5)}–${fmt(midpointF + 2.5)}°F`;
}

function Rack({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <rect x={x} y={y} width="52" height="156" fill="#0b0d11" stroke={LINE} />
      {Array.from({ length: 7 }, (_, index) => (
        <line
          key={index}
          x1={x + 8}
          x2={x + 44}
          y1={y + 22 + index * 18}
          y2={y + 22 + index * 18}
          stroke={POWER}
          strokeOpacity={0.85}
        />
      ))}
    </g>
  );
}

function Fan({ cx, cy }: { cx: number; cy: number }) {
  return (
    <g fill="none" stroke="#d5d8e0" strokeWidth="1.25">
      <circle cx={cx} cy={cy} r="14" fill={PANEL} />
      <path d={`M ${cx} ${cy - 8} V ${cy + 8} M ${cx - 8} ${cy} H ${cx + 8}`} />
    </g>
  );
}

function Coil({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <rect x={x} y={y} width="150" height="118" fill="#0b0d11" stroke={LINE} />
      {Array.from({ length: 7 }, (_, index) => (
        <line
          key={index}
          x1={x + 18 + index * 18}
          x2={x + 18 + index * 18}
          y1={y + 28}
          y2={y + 96}
          stroke={COOLANT}
        />
      ))}
      <Fan cx={x + 75} cy={y + 16} />
    </g>
  );
}

function Tower({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <path
        d={`M ${x + 28} ${y + 8} H ${x + 132} L ${x + 112} ${y + 118} H ${x + 48} Z`}
        fill="#0b0d11"
        stroke={LINE}
      />
      <Fan cx={x + 80} cy={y + 36} />
      <path
        d={`M ${x + 56} ${y + 96} Q ${x + 80} ${y + 84} ${x + 104} ${y + 96}`}
        fill="none"
        stroke={COOLANT}
      />
    </g>
  );
}

export default function FacilitySchematic({
  flows,
  view,
}: {
  flows: EnergyFlows;
  view: "annual" | "peak";
}) {
  const architecture: CoolingArchitecture = flows.architecture;
  const spec = ARCHITECTURES[architecture];
  const shares = view === "peak" ? flows.peak : flows.annual;
  const unit = view === "peak" ? "MW" : "GWh";
  const heat = shares.it * (1 + ROOM_OVERHEAD);
  const economizerShare = flows.freeCoolingHours / HOURS_PER_YEAR;
  const kwPerTon =
    view === "peak" && !flows.peakFreeCooling && flows.peakCop
      ? `${(3.517 / flows.peakCop).toFixed(2)} kW/ton`
      : null;
  const copLabel =
    view === "peak"
      ? flows.peakFreeCooling
        ? "Compressor off"
        : `COP ${flows.peakCop?.toFixed(2)}`
      : `Off ${Math.round(flows.freeCoolingHours).toLocaleString()} h`;
  const ambientLine = view === "peak" ? binRange(flows.warmestBinF) : "Year mix";
  const summary = [
    `${view === "peak" ? "Peak demand" : "Annual energy"}.`,
    `${formatAmount(shares.total, unit)} from the substation.`,
    `IT equipment ${formatAmount(shares.it, unit)}.`,
    `Cooling plant ${formatAmount(shares.cooling, unit)}.`,
    `Fans and pumps ${formatAmount(shares.transport, unit)}.`,
    `UPS and distribution ${formatAmount(shares.loss, unit)}.`,
    `Heat rejected ${formatAmount(heat, unit)} thermal.`,
    `Annual PUE ${flows.annualPue.toFixed(2)}.`,
    `Peak facility ${formatMw(flows.peakFacilityMw)} MW.`,
  ].join(" ");

  const machine = architecture === "liquid" ? "Coolant unit" : "Chiller";
  const rejector = architecture === "water" ? "Cooling tower" : architecture === "liquid" ? "Dry cooler" : "Condenser";

  return (
    <figure>
      <div className="overflow-x-auto pb-1">
        <svg
          viewBox="0 0 980 560"
          className="h-auto w-full min-w-[920px]"
          role="img"
          aria-label={summary}
        >
          <defs>
            <pattern id="sheet" width="20" height="20" patternUnits="userSpaceOnUse">
              <path d="M 20 0 H 0 V 20" fill="none" stroke="rgba(255,255,255,0.035)" />
            </pattern>
            <marker id="arrow-power" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M 0 1 L 7 4 L 0 7" fill="none" stroke={POWER} />
            </marker>
            <marker id="arrow-heat" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M 0 1 L 7 4 L 0 7" fill="none" stroke={HEAT} />
            </marker>
          </defs>

          <rect x="150" y="16" width="810" height="528" fill={PANEL} stroke="rgba(255,255,255,0.16)" />
          <rect x="150" y="16" width="810" height="528" fill="url(#sheet)" />

          <g fill="none" stroke={LINE} strokeWidth="1.25">
            <circle cx="48" cy="156" r="18" />
            <circle cx="74" cy="156" r="18" />
          </g>
          <text x="22" y="198" fill={INK} fontFamily={SANS} fontSize="14">
            Substation
          </text>
          <path d="M 61 138 V 78 H 196" fill="none" stroke={POWER} strokeWidth="2.25" opacity="0.45" />
          <path
            className="energy-pipe"
            d="M 61 138 V 78 H 220"
            fill="none"
            stroke={POWER}
            strokeWidth="2.25"
            markerEnd="url(#arrow-power)"
          />
          <text x="96" y="68" fill={INK} fontFamily={MONO} fontSize="14">
            {formatAmount(shares.total, unit)}
          </text>

          <line x1="196" y1="78" x2="196" y2="400" stroke={POWER} strokeWidth="1.5" />

          <line
            x1="196"
            y1="78"
            x2="220"
            y2="78"
            stroke="#9aa3b5"
            strokeWidth={weight(shares.loss, shares.total)}
          />
          <rect x="220" y="46" width="268" height="68" fill="#0b0d11" stroke={LINE} />
          <text x="234" y="72" fill={INK} fontFamily={SANS} fontSize="14">
            UPS and distribution
          </text>
          <text x="234" y="94" fill={MUTED} fontFamily={MONO} fontSize="13">
            {formatAmount(shares.loss, unit)} · {percent(shares.loss, shares.total)}
          </text>

          <line
            x1="196"
            y1="248"
            x2="228"
            y2="248"
            stroke={POWER}
            strokeWidth={weight(shares.it, shares.total)}
          />
          <rect x="220" y="132" width="300" height="228" fill="#0b0d11" stroke={LINE} />
          <text x="236" y="156" fill={INK} fontFamily={SANS} fontSize="14">
            Server hall
          </text>
          <Rack x={242} y={168} />
          <Rack x={316} y={168} />
          <Rack x={390} y={168} />
          {architecture === "liquid" && (
            <g fill="none" stroke={COOLANT} strokeWidth="1.5">
              <path d="M 268 206 H 500 V 220 H 600" />
              <path d="M 268 286 H 500 V 268 H 600" />
            </g>
          )}
          {architecture === "water" && (
            <g fill="none" stroke={COOLANT} strokeWidth="1.5">
              <path d="M 500 214 H 600" />
              <path d="M 500 286 H 600" />
            </g>
          )}
          <text x="236" y="342" fill={MUTED} fontFamily={MONO} fontSize="13">
            IT {formatAmount(shares.it, unit)} · {percent(shares.it, shares.total)}
          </text>

          {architecture === "air" && (
            <>
              <path d="M 520 248 H 600" fill="none" stroke={HEAT} strokeWidth="2.25" opacity="0.4" />
              <path
                className="energy-pipe"
                d="M 520 248 H 600"
                fill="none"
                stroke={HEAT}
                strokeWidth="2.25"
                markerEnd="url(#arrow-heat)"
              />
              <text x="536" y="236" fill={HEAT} fontFamily={SANS} fontSize="13">
                Heat
              </text>
            </>
          )}

          <text x="600" y="146" fill={INK} fontFamily={SANS} fontSize="14">
            {spec.label}
          </text>
          <text x="600" y="164" fill={MUTED} fontFamily={MONO} fontSize="12">
            {ambientLine} · {spec.outdoor}
          </text>

          <rect x="600" y="172" width="156" height="150" fill="#0b0d11" stroke={LINE} />
          <text x="614" y="198" fill={INK} fontFamily={SANS} fontSize="14">
            {machine}
          </text>
          <text x="614" y="220" fill={MUTED} fontFamily={MONO} fontSize="12">
            {copLabel}
          </text>
          {kwPerTon && (
            <text x="614" y="238" fill={MUTED} fontFamily={MONO} fontSize="12">
              {kwPerTon}
            </text>
          )}
          <text x="614" y="262" fill={INK} fontFamily={MONO} fontSize="13">
            {formatAmount(shares.cooling, unit)}
          </text>
          <text x="614" y="282" fill={MUTED} fontFamily={SANS} fontSize="12">
            {percent(shares.cooling, shares.total)} of facility
          </text>

          {architecture === "water" ? <Tower x={776} y={168} /> : <Coil x={768} y={176} />}
          <text x="788" y="322" fill={INK} fontFamily={SANS} fontSize="13">
            {rejector}
          </text>
          <text x="788" y="340" fill={MUTED} fontFamily={SANS} fontSize="12">
            To outdoors
          </text>
          <path
            d={architecture === "water" ? "M 856 176 V 108 H 952" : "M 918 236 H 952"}
            fill="none"
            stroke={HEAT}
            strokeWidth="2"
            opacity="0.4"
          />
          <path
            className="energy-pipe"
            d={architecture === "water" ? "M 856 176 V 108 H 952" : "M 918 236 H 952"}
            fill="none"
            stroke={HEAT}
            strokeWidth="2"
            markerEnd="url(#arrow-heat)"
          />

          <line
            x1="196"
            y1="392"
            x2="430"
            y2="392"
            stroke={POWER}
            strokeWidth={weight(shares.transport, shares.total)}
          />
          <text x="214" y="412" fill={MUTED} fontFamily={MONO} fontSize="12">
            Fans and pumps {formatAmount(shares.transport, unit)} · {percent(shares.transport, shares.total)}
          </text>

          <line x1="166" y1="436" x2="944" y2="436" stroke="rgba(255,255,255,0.14)" />
          <Stamp x={176} y={460} label="Peak facility" value={`${formatMw(flows.peakFacilityMw)} MW`} />
          <Stamp x={360} y={460} label="Annual energy" value={formatAmount(flows.annualGwh, "GWh")} />
          <Stamp x={560} y={460} label="Annual PUE" value={flows.annualPue.toFixed(2)} />
          <Stamp x={740} y={460} label="Peak PUE" value={flows.peakPue.toFixed(2)} />
          <Stamp
            x={176}
            y={508}
            label="Economizer"
            value={`${Math.round(flows.freeCoolingHours).toLocaleString()} h · ${Math.round(economizerShare * 100)}%`}
          />
          <Stamp x={360} y={508} label="Heat rejected" value={`${formatAmount(heat, unit)} thermal`} />
          <Stamp x={560} y={508} label="Design condition" value={binRange(flows.warmestBinF)} />
        </svg>
      </div>
    </figure>
  );
}

function Stamp({
  x,
  y,
  label,
  value,
}: {
  x: number;
  y: number;
  label: string;
  value: string;
}) {
  return (
    <g>
      <text x={x} y={y} fill={MUTED} fontFamily={SANS} fontSize="12">
        {label}
      </text>
      <text x={x} y={y + 18} fill={INK} fontFamily={MONO} fontSize="14">
        {value}
      </text>
    </g>
  );
}
