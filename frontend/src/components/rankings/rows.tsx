import type { PointBands } from "@/lib/bands";
import type { BoardRow } from "@/lib/board";
import { figureLabels, formatPoints, gamesLabel } from "@/lib/board";
import {
  pickCell, seasonBoardCell, seasonCell, weekCell, type BoardColumn, type Cell, type WeekItem,
} from "@/lib/boardColumns";
import { compactRowName, type CompactMove } from "@/lib/compactRow";
import { injuryWord, outWords } from "@/lib/injuries";
import { kickoffShort } from "@/lib/kickoff";
import { isKicker, pickKey, pickName, pickWords, started, tagOf, type Pick } from "@/lib/streamers";
import { matchup, matchupShort, teamNickname } from "@/lib/teams";
import type { Game, InjuredPlayer, MemberBoardRow, Scope } from "@/lib/types";
import { rowStatus, statusMark, weekWords } from "@/lib/weekChanges";
import { Movement } from "../Movement";
import { QUALITY_WORDS } from "../quality";
import { PosTag } from "../ui/PosTag";
import type { TableRow } from "./BoardTable";

/**
 * Each list's rows, as the one table draws them (`BoardTable`): a player's week, his season, somebody who is out,
 * a kicker or a defense.
 */

/** A player's row, on either board, and the panel about him. */
export const playerRow = (playerId: number) => `p${playerId}`;

const gameOf = (opponent: string, home: boolean, kickoff: string | null, over: boolean) => ({
  who: matchupShort(opponent, home),
  when: over ? "Started" : kickoffShort(kickoff),
});

export function weekRow(item: WeekItem, place: number, columns: readonly BoardColumn[], hurt: InjuredPlayer | undefined, href: string, bands: PointBands | null): TableRow {
  const { row } = item;
  return {
    id: playerRow(row.playerId),
    place,
    team: row.team,
    name: row.name,
    href,
    words: weekWords(row, place, rowStatus(row, hurt)),
    mark: statusMark(row, hurt),
    under: <PosTag position={row.position} rank={row.positionRank} team={row.team} basis="this week" />,
    game: gameOf(row.opponent, row.home, row.kickoff, row.locked),
    cells: columns.map((c) => weekCell(item, c.key, bands)),
    dim: row.locked,
  };
}

/** What a season's columns say, for the row's name to a screen reader. */
function spoken(row: BoardRow, view: "overview" | "usage"): string[] {
  const out = [gamesLabel(row.gamesPlayed)];
  if (row.quality) out.push(QUALITY_WORDS[row.quality]);
  if (row.recentPpg != null) out.push(`${formatPoints(row.recentPpg)} a game over the last four weeks`);
  if (view === "usage") {
    if (row.usage) out.push(`${row.usage.passAtt} pass attempts, ${row.usage.rushAtt} carries, ${row.usage.targets} targets`);
  } else {
    for (const w of row.recentWeeks ?? []) out.push(`Week ${w.week} ${w.points === null ? "no game" : formatPoints(w.points)}`);
  }
  return out;
}

export function seasonRow(row: BoardRow & MemberBoardRow, columns: readonly BoardColumn[], scope: Scope, view: "overview" | "usage", moved: CompactMove | null, href: string, bands: PointBands | null): TableRow {
  const perGame = scope === "per_game";
  const labels = figureLabels(perGame ? "pointsPerGame" : "points");
  const [primary, secondary] = perGame ? [row.pointsPerGame, row.points] : [row.points, row.pointsPerGame];
  return {
    id: playerRow(row.playerId),
    place: row.rank,
    team: row.team,
    name: row.name,
    href,
    words: compactRowName({
      rank: row.rank, name: row.name, position: row.position, posRank: row.posRank,
      team: row.team === null ? null : teamNickname(row.team),
      primary: { value: formatPoints(primary), label: labels.primary },
      secondary: { value: formatPoints(secondary), label: labels.secondary },
      move: moved,
      extra: spoken(row, view),
    }),
    mark: null,
    under: (
      <>
        <PosTag position={row.position} rank={row.posRank} team={row.team} />
        {moved && moved.delta !== 0 && (
          <span className="ml-2">
            <Movement delta={moved.delta} baseline={moved.baseline} size="sm" />
          </span>
        )}
      </>
    ),
    cells: columns.map((c) => seasonBoardCell(row, c.key, scope, bands)),
    dim: false,
  };
}

const NOTHING: Cell = { tone: "none", figure: "" };

/** Somebody who is ruled out: no projection and no place, and still somebody they want to find here. */
export function outRow(hurt: InjuredPlayer, season: MemberBoardRow | undefined, columns: readonly BoardColumn[], href: string, bands: PointBands | null): TableRow {
  const { player } = hurt;
  const part = injuryWord(hurt.injury)?.toLowerCase();
  return {
    id: playerRow(player.id),
    place: null,
    team: player.team,
    name: player.name,
    href,
    words: `${player.name}, ${player.position}, ${teamNickname(player.team)} ${matchup(hurt.opponent, hurt.home)}. ${outWords(hurt)}. No projection`,
    mark: { short: hurt.status === "RESERVE" ? "IR" : "Out", words: outWords(hurt) },
    under: <PosTag position={player.position} team={player.team} />,
    game: { who: matchupShort(hurt.opponent, hurt.home), when: part ?? "" },
    cells: columns.map((c) =>
      c.lead ? { tone: "none", figure: "Out" } : c.key === "average" || c.key === "last4" ? seasonCell(season, player.position, c.key, bands) : NOTHING,
    ),
    dim: true,
  };
}

export function pickRow(pick: Pick, all: readonly Pick[], columns: readonly BoardColumn[], game: Game | undefined, inLeague: boolean, now: number): TableRow {
  const over = started(pick, now);
  const tag = pick.owner ? tagOf(pick, inLeague, now) : inLeague && !over ? "Free" : null;
  return {
    id: pickKey(pick),
    place: pick.rank,
    team: pick.team,
    name: pickName(pick),
    href: null,
    words: `${pick.rank}, ${pickWords(pick, game, inLeague, now)}`,
    mark: null,
    under: (
      <>
        {isKicker(pick) ? <PosTag position="K" team={pick.team} /> : <PosTag position="DEF" />}
        {tag && <span className="text-soft">, {tag.toLowerCase()}</span>}
      </>
    ),
    game: gameOf(pick.game.opponent, pick.game.home, pick.game.kickoff, over),
    cells: columns.map((c) => pickCell(pick, c.key, all, over)),
    dim: over,
  };
}
