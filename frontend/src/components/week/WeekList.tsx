import { CompactRow, ROW_GRID } from "@/components/rankings/CompactRow";
import { formatPoints } from "@/lib/board";
import { easternTime, kickoffLabel } from "@/lib/kickoff";
import { availabilityBadge, weekRowWords } from "@/lib/projections";
import { matchup, teamNickname } from "@/lib/teams";
import type { ProjectionRow } from "@/lib/types";
import { movedBy, nothingNew } from "@/lib/weekChanges";
import { AvailabilityChip } from "./AvailabilityChip";

/** A row the board ranked: the API's page holds only these, and the type says so from here on. */
export type RankedRow = ProjectionRow & { rank: number };

/**
 * The week's ranked rows as `CompactRow`s: rank, the player with his place at his position and any
 * mark on his status, the matchup and kickoff -- or "Locked" once his game has started -- and
 * the projected points under the member's ruleset, as a figure and a beam, with what moved them from
 * his usual. One column at every width: the page is a list to scan for a start-or-sit answer, not a
 * table to sort.
 *
 * The label band names the zone once ("kickoff ET"), so the rows can say "Sun 1:00 PM"; each row's
 * accessible name says the full time with its zone, the matchup and the badge in words.
 */
export function WeekList({
  rows,
  best,
  counted,
  hrefFor,
  fetching,
}: {
  rows: RankedRow[];
  /** The most points anyone on the board is projected for: the length of a full beam. */
  best: number;
  /** Whether the week is in the points yet. Until it is, nobody can say what moved them. */
  counted: boolean;
  hrefFor: (playerId: number) => string;
  fetching: boolean;
}) {
  return (
    <section aria-label="This week's projections" aria-busy={fetching}>
      <div
        aria-hidden
        className={`sticky top-0 z-10 grid h-9 items-center gap-x-2.5 border-b border-line bg-night text-[14px] whitespace-nowrap text-mute md:h-10 md:gap-x-6 ${ROW_GRID}`}
      >
        <span>#</span>
        <span>{fetching ? "Scoring…" : "Player, matchup, kickoff ET"}</span>
        <span className="text-right text-text md:-col-end-1">Projected</span>
      </div>
      <ol className="divide-y divide-line border-b border-line">
        {rows.map((row) => {
          const { outOnSleeper, availability: { status } } = row;
          const badge = availabilityBadge(status, outOnSleeper);
          // Once his game has started, "Nothing new" is no news.
          const why = counted && !(row.locked && nothingNew(row)) ? movedBy(row) : null;
          return (
            <CompactRow
              key={row.playerId}
              rank={row.rank}
              name={row.name}
              href={hrefFor(row.playerId)}
              position={row.position}
              posRank={row.positionRank}
              team={teamNickname(row.team)}
              line={`${teamNickname(row.team)} ${matchup(row.opponent, row.home)}, ${row.locked ? "Locked" : kickoffLabel(row.kickoff)}`}
              primary={{ value: formatPoints(row.points), label: "Projected points" }}
              secondary={null}
              share={best > 0 ? row.points / best : 0}
              move={null}
              badge={badge ? <AvailabilityChip badge={badge} /> : undefined}
              why={why}
              extraName={[
                ...weekRowWords(
                  { home: row.home, opponent: teamNickname(row.opponent), locked: row.locked, status, outOnSleeper },
                  row.kickoff === null ? null : easternTime(row.kickoff),
                ),
                ...(why === null ? [] : [why]),
              ]}
            />
          );
        })}
      </ol>
    </section>
  );
}
