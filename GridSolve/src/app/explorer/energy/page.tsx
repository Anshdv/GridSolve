import type { Metadata } from "next";
import EnergyModel from "@/components/explorer/EnergyModel";

export const metadata: Metadata = {
  title: "Energy model",
  robots: { index: false, follow: false },
};

export default function EnergyModelPage() {
  return <EnergyModel />;
}
