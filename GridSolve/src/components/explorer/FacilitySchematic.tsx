"use client";

import dynamic from "next/dynamic";
import type { EnergyFlows } from "@/lib/energy";

const FacilityHall = dynamic(() => import("./FacilityHall"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[440px] items-center justify-center rounded-md bg-[#2c3442] text-sm text-neutral-300">
      Loading the hall.
    </div>
  ),
});

export default function FacilitySchematic({
  flows,
  view,
}: {
  flows: EnergyFlows;
  view: "annual" | "peak";
}) {
  return <FacilityHall flows={flows} view={view} />;
}
