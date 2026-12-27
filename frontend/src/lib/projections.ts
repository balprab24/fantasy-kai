/**
 * What `/week` says about the projection board, apart from how it looks: the state notice, the
 * availability badge, the "not ranked" line and the typical-miss figures. Kept free of React and
 * pure (type imports only, which `node --test` erases) so `tests/projections.test.ts` can pin every
 * word without rendering anything.
 *
 * The rules it carries come from docs/projections-slice-6-plan.md and docs/frontend-rescope.md:
 * every API state is said honestly (§5.4); a count the API does not know is never printed as 0
 * (D6.7); the error figures are PPR and the second is worded "counting every player who then sat
 * as a zero" (D6.1). And from the 2026-12-06 decision: Doubtful is loud, because in 2025 none of
 * the 11 Doubtful players the backtest followed played (docs/projections-v1-architecture.md §6),
 * while the approved rule still ranks them. All but a quarterback, since 2026-12-25.
 */
import type {
  AvailabilityStatus,
  ErrorFigure,
  ProjectionBoardState,
  ProjectionExcluded,
  ProjectionSource,
} from "./types";

/**
 * The line above the list when the board is not simply ready; null when there is nothing to say.
 * `week` is the week being played and `rowsWeek` the week the rows are for (they differ when STALE).
 */
export function boardNotice(
  state: ProjectionBoardState,
  week: number | null,
  rowsWeek: number | null,
): string | null {
  switch (state) {
    case "READY":
      // A week-1 line is built from last season's games: history crosses seasons with no reset.
      return week === 1 ? "Week 1 projections are built from last season's games." : null;
    case "STALE":
      return rowsWeek !== null && week !== null && rowsWeek < week
        ? `Showing Week ${rowsWeek} projections. Week ${week} projections aren't out yet.`
        : "These projections are out of date.";
    case "UNAVAILABLE":
      return week !== null ? `Week ${week} projections aren't out yet.` : "Projections aren't out yet.";
    case "NO_UPCOMING_WEEK":
      // Never "not generated yet": the member would wait for something months away.
      return "No games left to project. Projections return with next season.";
    default: {
      const unhandled: never = state;
      return unhandled;
    }
  }
}

/**
 * How an availability badge reads. `short` is the chip's letters on a phone row, the convention
 * fantasy apps share (Q, D, O); `label` is the word, for a screen reader and wider screens. `note`
 * qualifies the number beside it.
 */
export interface AvailabilityBadge {
  label: string;
  short: string;
  tone: "caution" | "alert";
  note: string | null;
}

/**
 * The badge a row carries, or null for none. Available and Unknown get none: before the week's
 * injury report exists (it usually starts Wednesday) every player reads Unknown, and a badge on
 * every row would say nothing. The caption's availability stamp says how current the check is.
 *
 * `outOnSleeper` is the API's (`ProjectionRow`): only Sleeper has him Out, so it names Sleeper.
 */
export function availabilityBadge(status: AvailabilityStatus, outOnSleeper = false): AvailabilityBadge | null {
  if (outOnSleeper) return { label: "Out on Sleeper", short: "O", tone: "alert", note: "not official yet" };
  switch (status) {
    case "AVAILABLE":
    case "UNKNOWN":
      return null;
    case "QUESTIONABLE":
      return { label: "Questionable", short: "Q", tone: "caution", note: null };
    case "DOUBTFUL":
      return { label: "Doubtful", short: "D", tone: "alert", note: "if he plays" };
    case "OUT":
      return { label: "Out", short: "O", tone: "alert", note: "not ranked" };
    case "RESERVE":
      return { label: "Reserve list", short: "RES", tone: "alert", note: "not ranked" };
    case "NOT_ON_ROSTER":
      return { label: "Not on roster", short: "NR", tone: "alert", note: "not ranked" };
    default: {
      const unhandled: never = status;
      return unhandled;
    }
  }
}

/**
 * What a /week row adds to its accessible name after rank, name, position, team and points: where
 * and when it plays, and the badge in words, so nothing drawn is missing from what is read.
 * `kickoffSpoken` is the full Eastern time ("Thu 8:15 PM ET", `lib/kickoff.ts`), passed in so this
 * module stays import-free; null when the schedule has no time.
 */
export function weekRowWords(
  row: { home: boolean; opponent: string; locked: boolean; status: AvailabilityStatus; outOnSleeper?: boolean },
  kickoffSpoken: string | null,
): string[] {
  const words = [`${row.home ? "home against" : "away at"} ${row.opponent}`];
  if (row.locked) words.push("locked, his game has kicked off");
  else words.push(kickoffSpoken === null ? "kickoff time to be decided" : `kicks off ${kickoffSpoken}`);
  const badge = availabilityBadge(row.status, row.outOnSleeper);
  if (badge) words.push(badge.note ? `${badge.label}, ${badge.note}` : badge.label);
  return words;
}

/**
 * Who the board left out, as one line: "Not ranked: 82 out or inactive · 74 on bye". Only counts the API
 * knows and that are above zero; a null is left out, never printed as 0 (D6.7). Null when there is
 * nothing to say. Not "backup" quarterbacks: a starter who is hurt and listed below his stand-in is
 * one of them.
 */
export function excludedLine(excluded: ProjectionExcluded): string | null {
  const parts: string[] = [];
  const add = (n: number | null, words: string) => {
    if (n !== null && n > 0) parts.push(`${n} ${words}`);
  };
  add(excluded.unavailable, "out or inactive");
  add(excluded.backups, `${excluded.backups === 1 ? "quarterback" : "quarterbacks"} not expected to start`);
  add(excluded.bye, "on bye");
  // noHistory: no regular-season game since 2020 to average (a rookie, almost always).
  add(excluded.noHistory, "with no games to project from");
  add(excluded.notProjected, "without a projection this week");
  return parts.length > 0 ? `Not ranked: ${parts.join(" · ")}` : null;
}

/** One error figure as the popover says it, with the population it was measured on. */
export interface MissFigure {
  text: string;
  population: string;
}

/**
 * The typical-miss figures from the API, never from a constant here: the caption's short form and
 * the popover's two lines (D6.1). A figure the API does not send is left out, not invented.
 *
 * They were measured on a player's usual points, so once the points on the page count the week too
 * (`weekCounted`), they say so. The API has no figure for those, so the page gives none.
 */
export function typicalMiss(
  source: ProjectionSource,
  weekCounted: boolean,
): { caption: string | null; heading: string; figures: MissFigure[] } {
  const find = (kind: ErrorFigure["kind"]) => source.typicalError.figures.find((f) => f.kind === kind);
  const plays = find("IF_HE_PLAYS");
  const sat = find("BEFORE_KICKOFF");
  const figures: MissFigure[] = [];
  if (plays) {
    figures.push({ text: `About ${plays.value.toFixed(1)} points (PPR) if he plays.`, population: plays.population });
  }
  if (sat) {
    figures.push({
      text: `About ${sat.value.toFixed(1)} points (PPR) counting every player who then sat as a zero.`,
      population: sat.population,
    });
  }
  return {
    caption: plays ? `typical miss about ${plays.value.toFixed(1)} pts (PPR)${weekCounted ? " on usual points" : ""}` : null,
    heading: weekCounted ? "How far off his usual points have been" : "How far off it has been",
    figures,
  };
}

/**
 * What the points take in after the method's own summary, and what they don't, said in the popover so
 * nobody assumes either (§5.4). Until the week has been counted every line is a usual one, and the
 * betting line and the weather are still among the things it ignores. `role` says what the two reasons about
 * his own games are made of. `statuses` is what a mark beside a name means. The API that counts the week also
 * keeps a Doubtful quarterback off the board, and says when only Sleeper has somebody Out.
 */
export function methodNotes(weekCounted: boolean): { counts: string | null; role: string | null; ignores: string; statuses: string } {
  const statuses =
    "Questionable (Q) and Doubtful (D) players are projected as if they play. In 2025, none of the 11 Doubtful players our backtest followed played.";
  return weekCounted
    ? {
        counts:
          "That average is his usual points. Once he has played three games, the week counts too: what the betting line expects his team to score, the weather, a first game back from an injury, a teammate who is out, how he's being used, and how well he's playing. A bad betting line lowers everyone. A good one only lifts a quarterback.",
        role:
          "How he's being used is his share of the snaps, whether it changed in his last two games, and what the average player would score with his chances. How well he's playing is what his plays are worth to his team. Recent games count most in both.",
        ignores:
          "It doesn't look at how the opponent defends his position or at game script, and it knows only the injuries in the reports we read.",
        statuses: `${statuses} A Doubtful quarterback isn't ranked. The healthy one behind him is. “Out on Sleeper” can be last week's news, so he stays ranked until his team's injury report is in.`,
      }
    : {
        counts: null,
        role: null,
        ignores:
          "It doesn't look at matchups, betting lines, weather or game script, or at injuries beyond the official report.",
        statuses,
      };
}
