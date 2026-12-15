import { CompactRow } from "@/components/rankings/CompactRow";
import { formatPoints } from "@/lib/board";
import { easternTime, kickoffLabel } from "@/lib/kickoff";
import { availabilityBadge, matchupLabel, weekRowWords } from "@/lib/projections";
import type { ProjectionRow } from "@/lib/types";
import { AvailabilityChip } from "./AvailabilityChip";

/** A row the board ranked: the API's page holds only these, and the type says so from here on. */
export type RankedRow = ProjectionRow & { rank: number };

/**
 * The week's ranked rows as the phone row from step 1 (`CompactRow`): rank, the player with his
 * position chip and any Q or D, the matchup and kickoff -- or "Locked" once his game has started --
 * and the projected points under the member's ruleset. One column at every width: the page is a
 * list to scan for a start-or-sit answer, not a table to sort.
 *
 * The label band names the zone once ("kickoff ET"), so the rows can say "Sun 1:00 PM"; each row's
 * accessible name says the full time with its zone, the matchup and the badge in words.
 */
export function WeekList({
  rows,
  hrefFor,
  fetching,
}: {
  rows: RankedRow[];
  hrefFor: (playerId: number) => string;
  fetching: boolean;
}) {
  return (
    <section aria-label="This week's projections" aria-busy={fetching} className="relative">
      <div
        aria-hidden
        className="sticky top-[57px] z-10 grid h-6 grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-x-3 border-b border-line bg-well pr-2 font-label text-[11px] font-semibold whitespace-nowrap text-mute"
      >
        <span />
        <span>Player · matchup · kickoff ET</span>
        <span className="text-ink">Projected</span>
      </div>
      {fetching && (
        <div aria-hidden className="absolute inset-x-4 top-6 z-20 h-0.5 overflow-hidden rounded-full">
          <div className="sweep h-full w-2/5 bg-energy" />
        </div>
      )}
      <ol className="divide-y divide-line border-b border-line">
        {rows.map((row) => {
          const status = row.availability.status;
          const badge = availabilityBadge(status);
          return (
            <CompactRow
              key={row.playerId}
              rank={row.rank}
              name={row.name}
              href={hrefFor(row.playerId)}
              position={row.position}
              posRank={row.positionRank}
              team={row.team}
              meta={`${matchupLabel(row.home, row.opponent)} · ${row.locked ? "Locked" : kickoffLabel(row.kickoff)}`}
              primary={{ value: formatPoints(row.points), label: "Projected points" }}
              secondary={null}
              move={null}
              badge={badge ? <AvailabilityChip badge={badge} /> : undefined}
              extraName={weekRowWords(
                { home: row.home, opponent: row.opponent, locked: row.locked, status },
                row.kickoff === null ? null : easternTime(row.kickoff),
              )}
            />
          );
        })}
      </ol>
    </section>
  );
}
