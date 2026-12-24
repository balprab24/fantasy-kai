import Link from "next/link";
import { STARTERS, formatPoints, gamesLabel, type BoardRow, type Metric, type Quality } from "@/lib/board";
import { positionHue } from "@/lib/positions";
import { teamNickname } from "@/lib/teams";
import { Movement } from "../Movement";
import { Beam } from "../ui/Beam";
import { PosLabel } from "../ui/PosLabel";
import { COL } from "./BoardColumns";

const cell = "h-14 border-t border-line group-hover:transition-colors duration-150 group-hover:bg-hover";
const figure = "text-[16.5px] text-soft";

/**
 * One player on the board: a line, not a card. Rows sit on the page's own
 * ground with a hairline between them, so a board reads as one ranked list
 * rather than sixty boxes, and from xl each row's points are drawn as a beam
 * in the colour of the position.
 *
 * The name is the only real anchor -- one Tab stop per row -- and its
 * `::after` (`covers-row`, globals.css) stretches over the whole row, so the
 * row is the click target. `open` marks the player whose view is open over the
 * board: the row stays raised, with a lit edge, so closing the view lands the
 * eye where it left. Its ground is solid, not translucent: rank and name are
 * pinned, and stats scrolling under them must not show through.
 */
export function PlayerRow({
  row,
  delta,
  baseline,
  metric,
  href,
  onOpen,
  open = false,
  showMove = true,
  view = "overview",
}: {
  row: BoardRow;
  /** Places moved since the previous ruleset; see `Movement`. */
  delta: number | null;
  /** How many rows the previous ruleset's board had loaded. */
  baseline: number;
  metric: Metric;
  href: string;
  /** Called as the player link is followed, so the board can note its place. */
  onOpen?: () => void;
  open?: boolean;
  /** The movement column, shown once there is a previous ruleset to compare with. */
  showMove?: boolean;
  view?: "overview" | "usage";
}) {
  return (
    <tr
      data-player-row
      aria-current={open || undefined}
      className={`group relative ${delta ? "settled" : ""} ${open ? "[&>*]:bg-board" : ""}`}
    >
      <td className={`${cell} ${COL.rank} text-[15px] text-mute ${open ? "pl-2 shadow-[inset_3px_0_0_var(--color-lit)]" : ""}`}>
        {row.rank}
      </td>
      <th scope="row" className={`${cell} ${COL.player} font-normal`}>
        <span className="flex min-w-0 items-baseline gap-2">
          <Link
            href={href}
            onClick={onOpen}
            // The player opens over the board (an intercepted route), so
            // the board must stay exactly where it is underneath.
            scroll={false}
            className="covers-row type-name min-w-0 truncate group-hover:transition-colors group-hover:text-lit"
          >
            {row.name}
          </Link>
          {/* Raised above the row's link overlay so its tooltip can be reached. */}
          <PosLabel position={row.position} rank={row.posRank} className="relative z-[2]" />
        </span>
        <span className="block truncate text-[14px] leading-5 text-mute">
          {row.team === null ? "No team" : teamNickname(row.team)}, {gamesLabel(row.gamesPlayed)}
        </span>
      </th>
      <td className={`${cell} ${COL.primary}`}>
        <span className="flex items-center gap-5 xl:pl-4">
          <Beam value={row.share} max={1} hue={positionHue(row.position)} className="h-2.5 flex-1 max-xl:hidden" />
          <span className="ml-auto min-w-14 text-[18px] font-semibold">
            {metric === "pointsPerGame" ? <PerGame row={row} /> : formatPoints(row.value)}
          </span>
        </span>
      </td>
      <td className={`${cell} ${COL.secondary} ${figure}`}>
        {metric === "points" ? <PerGame row={row} /> : formatPoints(row.points)}
      </td>
      <td className={`${cell} ${COL.recent} ${figure}`}>{row.recentPpg == null ? <None /> : formatPoints(row.recentPpg)}</td>
      <td className={`${cell} ${COL.form} ${figure}`} title="Recent points per game minus season points per game">
        {row.form == null ? <None /> : <span className={row.form > 0 ? "text-lit" : ""}>{row.form > 0 && "+"}{formatPoints(row.form)}</span>}
      </td>
      {view === "usage" ? (
        <>
          <td className={`${cell} ${COL.usage} ${figure}`}>{row.usage?.passAtt ?? <None />}</td>
          <td className={`${cell} ${COL.usage} ${figure}`}>{row.usage?.rushAtt ?? <None />}</td>
          <td className={`${cell} ${COL.usage} ${figure}`}>{row.usage?.targets ?? <None />}</td>
        </>
      ) : (
        <td className={`${cell} ${COL.detail} text-[15px] text-soft`}>
          <span className="flex justify-end">
            {row.recentWeeks?.length ? row.recentWeeks.map((week) => (
              <span
                key={week.week}
                title={`Week ${week.week}: ${week.points === null ? "no recorded game" : `${formatPoints(week.points)} points`}`}
                className="w-[46px]"
              >
                {week.points === null ? <None /> : formatPoints(week.points)}
              </span>
            )) : <None />}
          </span>
        </td>
      )}
      {showMove && (
        <td className={`${cell} ${COL.move}`}>
          <span className="relative z-[2]">
            <Movement delta={delta} baseline={baseline} />
          </span>
        </td>
      )}
    </tr>
  );
}

/** Nothing recorded, which is not a zero. */
function None() {
  return (
    <>
      <span aria-hidden className="text-mute">–</span>
      <span className="sr-only">no recorded value</span>
    </>
  );
}

/**
 * Light, not hue: lit means "inside a 12-team league's starters at his
 * position" everywhere a season is judged -- here and in the player's tables.
 * The bench range is a step down and beyond it another.
 */
export const QUALITY_TEXT: Record<Quality, string> = {
  good: "text-lit",
  mid: "text-soft",
  poor: "text-mute",
};

export const QUALITY_WORDS: Record<Quality, string> = {
  good: "starter range",
  mid: "bench range",
  poor: "below bench range",
};

/**
 * Points per game, as bright as where it stands among players at the same
 * position (`lib/board.ts` `Quality`). The words travel with the light, as a
 * tooltip and for screen readers; a figure too thin to judge stays plain and
 * says why.
 */
function PerGame({ row }: { row: BoardRow }) {
  const q = row.quality;
  const title =
    q && row.ppgPosRank !== null
      ? `${row.position} ${row.ppgPosRank} by points per game: ${QUALITY_WORDS[q]} (a 12-team league starts ${STARTERS[row.position]})`
      : "Per-game rank unavailable or too few games to qualify";
  return (
    <span title={title} className={`relative z-[2] ${q ? QUALITY_TEXT[q] : "text-soft"}`}>
      {formatPoints(row.pointsPerGame)}
      {q && <span className="sr-only">, {QUALITY_WORDS[q]}</span>}
    </span>
  );
}
