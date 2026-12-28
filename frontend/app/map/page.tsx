"use client";

import dynamic from "next/dynamic";
import { LeftControlPanel } from "@/components/panels/LeftControlPanel";
import { RightDetailPanel } from "@/components/panels/RightDetailPanel";
import { BottomBar } from "@/components/panels/BottomBar";

const CityMap = dynamic(
  () => import("@/components/map/CityMap").then((m) => m.CityMap),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-uf-bg text-xs text-uf-muted">
        Initializing MapLibre synthetic city grid...
      </div>
    ),
  }
);

export default function MapPage() {
  return (
    <div className="relative h-full w-full overflow-hidden bg-uf-bg">
      <CityMap />
      <LeftControlPanel />
      <RightDetailPanel />
      <BottomBar />
    </div>
  );
}
