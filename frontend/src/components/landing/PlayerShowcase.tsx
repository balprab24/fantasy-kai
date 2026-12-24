"use client";

import { useId, useState } from "react";
import { STARTERS, bandFor, formatPoints } from "@/lib/board";
import { CATCH_RATES, PASS_TDS, describeMix, mixKey } from "@/lib/mixer";
import { ageOn } from "@/lib/player";
import { seasonLamps, starterShare } from "@/lib/playerView";
import { positionHue, positionName } from "@/lib/positions";
import { teamNickname } from "@/lib/teams";
import { QUALITY_TEXT } from "../rankings/PlayerRow";
import { Beam } from "../ui/Beam";
import { Figure } from "../ui/Figure";
import { TabPanel, Tabs } from "../ui/Tabs";
import { WeekLamps } from "../ui/WeekLamps";
import { FOLLOWED, FOLLOWED_SEASON, HERO_CAPTURED, MIXER_BOARDS } from "./heroData";

type Tab = "weeks" | "rules";

/**
 * The player view, shown: the followed player's season as a member opens it,
 * built from the product's own parts (the figures, the week lamps, the scoring
 * ladder's beams) over captured rows. Both tabs work. No likeness, here or in
 * the product (owner decision 2026-12-24).
 */
export function PlayerShowcase() {
  const [tab, setTab] = useState<Tab>("weeks");
  const tabsId = useId();
  const s = FOLLOWED_SEASON;
  const line = STARTERS[FOLLOWED.position as keyof typeof STARTERS];
  const starts = starterShare(s.weeks, line);
  const quality = bandFor(s.posRank, FOLLOWED.position);
  const age = ageOn(FOLLOWED.birthDate, new Date(`${HERO_CAPTURED}T12:00:00Z`));
  const hue = positionHue(FOLLOWED.position);
  const position = positionName(FOLLOWED.position);

  // His season total and overall place on each of the hero's six boards.
  const ladder = CATCH_RATES.flatMap((rec) =>
    PASS_TDS.map((td) => {
      const row = MIXER_BOARDS[mixKey(rec, td)].find((r) => r.playerId === FOLLOWED.id);
      return { key: mixKey(rec, td), label: describeMix(rec, td), points: row?.points ?? null, rank: row?.rank ?? null };
    }),
  );
  const top = Math.max(1, ...ladder.map((l) => l.points ?? 0));

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-x-14 gap-y-7">
        <div className="min-w-0">
          <h3 className="type-section">{FOLLOWED.name}</h3>
          <p className="mt-2.5 text-[17px] leading-[26px] text-soft">
            {position[0].toUpperCase() + position.slice(1)}, {teamNickname(FOLLOWED.team)}.{age !== null && ` ${age} years old.`}
          </p>
        </div>
        <dl className="flex flex-wrap gap-x-10 gap-y-5">
          <Figure label="Position rank">
            <span className={quality ? QUALITY_TEXT[quality] : ""}>
              {FOLLOWED.position}
              {s.posRank}
            </span>
          </Figure>
          <Figure label="Points">{formatPoints(s.points)}</Figure>
          <Figure label="Per game">{formatPoints(s.pointsPerGame)}</Figure>
          <Figure label="Games">{s.gamesPlayed}</Figure>
          {starts && (
            <Figure label={`Top-${starts.line} weeks`}>
              {starts.starts}
              <span className="ml-1.5 text-[0.6em] tracking-normal text-mute">of {starts.games}</span>
            </Figure>
          )}
        </dl>
      </div>

      <Tabs
        id={tabsId}
        label="Player sections"
        items={[
          { key: "weeks", label: "Week by week" },
          { key: "rules", label: "Every ruleset" },
        ]}
        value={tab}
        onChange={setTab}
        className="mt-8 border-b border-line"
      />

      <TabPanel tabsId={tabsId} tab={tab} className="pt-6">
        {tab === "weeks" ? (
          <WeekLamps weeks={seasonLamps(s, FOLLOWED.position)} hue={hue} label="Points by week, and where they ranked at his position" />
        ) : (
          <ul>
            {ladder.map((l) => (
              <li key={l.key} className="grid grid-cols-[minmax(0,1fr)_4rem_3.5rem] items-center gap-x-4 gap-y-2 border-t border-line py-3 first:border-t-0 md:grid-cols-[17rem_minmax(0,1fr)_4rem_3.5rem]">
                <span className="truncate">{l.label}</span>
                <Beam value={l.points ?? 0} max={top} hue={hue} className="col-span-3 row-start-2 h-2.5 md:col-span-1 md:col-start-2 md:row-start-1" />
                <span className="text-right text-[18px] font-semibold">{l.points !== null ? formatPoints(l.points) : "–"}</span>
                <span className="text-right text-[15px] text-soft" title="Place on the whole board">
                  {l.rank !== null ? `#${l.rank}` : "61+"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </TabPanel>
      <p className="mt-5 type-small text-mute">
        {tab === "weeks"
          ? `${s.season} regular season, scored with Half PPR. The brighter the lamp, the more points.`
          : `${s.season} regular season: his total, and his place on the whole board, under each ruleset.`}
      </p>
    </div>
  );
}
