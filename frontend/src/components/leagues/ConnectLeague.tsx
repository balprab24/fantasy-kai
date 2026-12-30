"use client";

import { useState } from "react";
import { DetailPanel } from "@/components/ui/DetailPanel";
import { SECTION_HEADING } from "@/components/ui/Section";
import { Segmented } from "@/components/ui/Segmented";
import { ConnectEspn } from "./ConnectEspn";
import { ConnectSleeper } from "./ConnectSleeper";

const PLATFORMS = [
  { value: "sleeper", label: "Sleeper" },
  { value: "espn", label: "ESPN" },
];

/** Bringing a league in: which platform it is on, then that platform's own way of finding it. */
export function ConnectLeague({ coming }: { coming: boolean }) {
  const [platform, setPlatform] = useState("sleeper");
  return (
    <DetailPanel label="Connect a league" sticky={false}>
      <h2 className={SECTION_HEADING}>Connect a league</h2>
      <Segmented legend="Where your league is" options={PLATFORMS} value={platform} onChange={setPlatform} className="mt-4 lap:mt-2.5" />
      {platform === "espn" ? <ConnectEspn coming={coming} /> : <ConnectSleeper coming={coming} />}
    </DetailPanel>
  );
}
