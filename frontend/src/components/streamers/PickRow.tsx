"use client";

import { useId, useState } from "react";
import { formatPoints } from "@/lib/board";
import {
  FULL_PICK, defenseFigures, gameLine, isKicker, kickerLine, kickerShort, pickName, pickWords, tagOf, type Pick,
} from "@/lib/streamers";
import type { DefensePick, Game, InjuredPlayer, KickerPick } from "@/lib/types";
import { Beam } from "../ui/Beam";
import { AFTER_NAME, NAME_ALONE, ONE_LINE } from "../ui/ListTable";
import { PickReasons } from "./PickReasons";

/*
 * The design's columns at 1440 and 390. From xl to 1440, where the two lists share a narrower page, and
 * under 384px, the names take room from the light, or "outdoors" is cut off.
 */

/** The defenses' columns, shared by their labels and their rows. */
export const DEFENSE_COLUMNS =
  "grid grid-cols-[minmax(0,1.2fr)_54px_54px_54px_minmax(0,1fr)_44px] items-center gap-x-5 xl:max-[89.99rem]:grid-cols-[minmax(0,1.5fr)_52px_52px_52px_minmax(0,1fr)_40px] xl:max-[89.99rem]:gap-x-4 lap:grid-cols-[minmax(0,1.9fr)_46px_46px_46px_minmax(0,1fr)_38px]! lap:gap-x-3!";

const KICKER_COLUMNS =
  "grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_40px] items-center gap-x-3.5 max-[24rem]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_40px] md:gap-x-5 xl:max-[89.99rem]:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_40px] lap:grid-cols-[minmax(0,2.6fr)_minmax(0,1fr)_38px]! lap:gap-x-3!";

interface Around {
  game: Game | undefined;
  hurt: readonly InjuredPlayer[];
  /** Whether "free" and "taken" mean anything: a league was asked about. */
  inLeague: boolean;
  /** The points that fill a bar. */
  max: number;
  now: number;
}

/**
 * One defense or kicker: the whole row is a button, and pressing it opens the reasons under it. The
 * member's own is dimmed, since the list is about who else there is.
 */
export function PickRow({ pick, ...around }: { pick: Pick } & Around) {
  const { game, hurt, inLeague, now } = around;
  const [open, setOpen] = useState(false);
  const id = useId();
  const owner = pick.owner && !pick.owner.mine ? pick.owner.team : null;
  return (
    <li className="border-t border-line">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
        className="block w-full cursor-pointer text-left hover:bg-hover hover:transition-colors"
      >
        <span className="sr-only">{pickWords(pick, game, inLeague, now)}</span>
        {isKicker(pick) ? <Kicker pick={pick} {...around} /> : <Defense pick={pick} {...around} />}
      </button>
      {open && (
        <div id={id} className="pt-2 pb-7 lap:pt-0.5 lap:pb-3.5">
          {owner && <p className="mb-3 text-[15.5px] leading-[22px] text-soft lap:mb-1.5 lap:text-note lap:leading-[1.4]">{owner} has {isKicker(pick) ? "him" : "them"}.</p>}
          <PickReasons pick={pick} game={game} hurt={hurt} now={now} total={`${pickName(pick)} this week`} />
        </div>
      )}
    </li>
  );
}

function Light({ pick, max, className }: { pick: Pick; max: number; className: string }) {
  return <Beam value={pick.points} max={Math.max(FULL_PICK, max)} hue={pick.owner?.mine ? "var(--mute)" : "var(--fill)"} className={`${className} lap:h-2 lap:min-w-6 lap:flex-1`} />;
}

function Defense({ pick, inLeague, max, now }: { pick: DefensePick } & Around) {
  const { points, sacks, picks } = defenseFigures(pick);
  const tag = tagOf(pick, inLeague, now);
  const quiet = pick.owner?.mine ? "text-soft" : "";
  return (
    <>
      <span aria-hidden className={`min-h-[63px] py-1.5 lap:min-h-row lap:py-0 max-md:hidden ${DEFENSE_COLUMNS}`}>
        <span className={ONE_LINE}>
          <span title={pickName(pick)} className={`block type-name lap:font-semibold ${quiet} ${NAME_ALONE}`}>{pickName(pick)}</span>
          <span title={gameLine(pick)} className={`block truncate text-[14px] leading-[18px] text-mute lap:text-fine ${AFTER_NAME}`}>{gameLine(pick)}</span>
        </span>
        <span className="text-right text-[17px] lap:text-figure font-[560]">{points}</span>
        <span className="text-right text-[16px] lap:text-figure text-soft">{sacks}</span>
        <span className="text-right text-[16px] lap:text-figure text-soft">{picks}</span>
        <span className="pl-2 lap:flex lap:min-w-0 lap:items-center lap:gap-2">
          <Light pick={pick} max={max} className="h-[9px]" />
          <span className="mt-1.5 block min-h-[18px] text-[14px] leading-[18px] text-mute lap:mt-0 lap:min-h-0 lap:min-w-[34px] lap:whitespace-nowrap lap:text-fine">{tag}</span>
        </span>
        <span className={`text-right text-[19px] lap:text-lead font-semibold ${quiet}`}>{formatPoints(pick.points)}</span>
      </span>
      <span aria-hidden className="block pt-3 pb-[13px] md:hidden">
        <span className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate">
            <span className={`text-[17.5px] font-[580] ${quiet}`}>{pickName(pick)}</span>
            <span className="ml-2 text-[14px] text-mute">{gameLine(pick)}</span>
          </span>
          <span className={`text-[18px] font-semibold ${quiet}`}>{formatPoints(pick.points)}</span>
        </span>
        <Light pick={pick} max={max} className="my-2 h-[9px]" />
        <span className="flex justify-between gap-3 text-[14.5px] leading-5">
          <span className="text-soft">
            {pick.opponentPoints === null ? "No line yet" : `${points} points`}, {sacks} sacks, {picks} picks
          </span>
          <span className="whitespace-nowrap text-mute">{tag}</span>
        </span>
      </span>
    </>
  );
}

function Kicker({ pick, game, inLeague, max, now }: { pick: KickerPick } & Around) {
  const quiet = pick.owner?.mine ? "text-soft" : "";
  return (
    <span aria-hidden className={`min-h-[63px] py-1.5 lap:min-h-row lap:py-0 ${KICKER_COLUMNS}`}>
      <span className={ONE_LINE}>
        <span title={pick.name} className={`block type-name lap:font-semibold ${quiet} ${NAME_ALONE}`}>{pick.name}</span>
        <span title={kickerLine(pick, game)} className={`block truncate text-[14px] leading-[18px] text-mute lap:text-fine ${AFTER_NAME}`}>
          <span className="max-md:hidden">{kickerLine(pick, game)}</span>
          <span className="md:hidden">{kickerShort(pick)}</span>
        </span>
      </span>
      <span className="lap:flex lap:min-w-0 lap:items-center lap:gap-2">
        <Light pick={pick} max={max} className="h-[9px]" />
        <span className="mt-1.5 block min-h-[18px] text-[14px] leading-[18px] whitespace-nowrap text-mute lap:mt-0 lap:min-h-0 lap:min-w-[34px] lap:text-fine">{tagOf(pick, inLeague, now)}</span>
      </span>
      <span className={`text-right text-[18px] font-semibold md:text-[19px] lap:text-lead ${quiet}`}>{formatPoints(pick.points)}</span>
    </span>
  );
}
