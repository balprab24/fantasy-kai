"use client";

import { formatPoints } from "@/lib/board";
import { positionHue, positionName, ordinal } from "@/lib/positions";
import { profileCaption, profileLabel } from "@/lib/profiles";
import { matchup } from "@/lib/teams";
import type { CareerResponse, ScoringProfile } from "@/lib/types";
import { Beam } from "../ui/Beam";
import { AFTER_NAME, NAME_ALONE, ONE_LINE } from "../ui/ListTable";
import { Section } from "../ui/Section";
import { Skeleton, StatusMessage } from "../ui/StatusMessage";

interface Scored {
  profile: ScoringProfile;
  data: CareerResponse | undefined;
  loading: boolean;
  error: boolean;
}

/**
 * The product's argument, for one player: the same season's stat lines, scored
 * by every ruleset the member can use, one beam under another. Each row is the
 * career endpoint's answer for that ruleset -- the scoring engine's, the same
 * the board would show -- so the differences are real, not re-derived here. The
 * difference column is a subtraction of two of those answers, nothing more.
 *
 * Choosing a row makes it the page's scoring. The chosen beam is in his
 * position's colour; the rest are there to compare with.
 */
export function ScoringCompare({
  season,
  position,
  scored,
  selectedId,
  onSelect,
}: {
  season: number;
  position: string;
  scored: Scored[];
  selectedId: number | null;
  onSelect: (id: number) => void;
}) {
  const rows = scored.map((s) => ({ ...s, season: s.data?.seasons.find((x) => x.season === season) ?? null }));
  const ready = rows.filter((r) => r.season);
  const chosenRow = rows.find((r) => r.profile.id === selectedId) ?? null;
  const base = chosenRow?.season ?? null;
  const max = Math.max(1, ...ready.map((r) => r.season!.points));
  const failed = rows.some((r) => r.error);
  const anyLoading = rows.some((r) => r.loading);

  if (!anyLoading && ready.length === 0 && !failed) {
    return (
      <StatusMessage tone="info" title={`No regular-season games in ${season}.`}>
        Pick another season above to compare rulesets.
      </StatusMessage>
    );
  }

  // Every week any ruleset has, from the selected ruleset's own list (all rulesets
  // score the same games; only the points differ).
  const weeks = (base ?? ready[0]?.season)?.weeks ?? [];

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-12 md:gap-16 lap:gap-6">
      <Section title="Every ruleset" note={`The same ${season} games, scored each way. Choose one to score the whole page with it.`}>
        {failed && (
          <div className="pt-5 lap:pt-3">
            <StatusMessage tone="error" title="Some rulesets could not be scored.">
              The rows below are the ones that answered. Reload to try the rest.
            </StatusMessage>
          </div>
        )}
        <ul>
          {rows.map(({ profile, season: s, loading }) => {
            const chosen = profile.id === selectedId;
            const diff = s && base && !chosen ? s.points - base.points : null;
            const place = s?.posRank ?? null;
            return (
              <li key={profile.id} className="border-b border-line">
                <button
                  type="button"
                  onClick={() => onSelect(profile.id)}
                  aria-pressed={chosen}
                  className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-2.5 py-3.5 text-left hover:transition-colors focus-visible:-outline-offset-2 max-md:-mx-5 max-md:w-[calc(100%+2.5rem)] max-md:px-5 md:min-h-[68px] md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_4.25rem_4.5rem_3.5rem] md:rounded-row md:px-4 md:py-2 lap:min-h-row lap:grid-cols-[minmax(0,24rem)_minmax(0,1fr)_3.5rem_3.75rem_3rem] lap:gap-x-5 lap:rounded-control lap:px-2.5 lap:py-1 ${
                    chosen ? "bg-board" : "hover:bg-hover"
                  }`}
                >
                  <span className={ONE_LINE}>
                    <span title={profileLabel(profile)} className={`type-name block ${NAME_ALONE}`}>{profileLabel(profile)}</span>
                    <span title={profileCaption(profile)} className={`block truncate type-small text-mute ${AFTER_NAME}`}>{profileCaption(profile)}</span>
                  </span>
                  <Beam
                    // Dark until every ruleset has answered: the longest beam sets the scale, and beams
                    // that arrive one by one would keep resizing the others.
                    value={anyLoading ? 0 : (s?.points ?? 0)}
                    max={max}
                    hue={chosen ? positionHue(position) : "var(--dim)"}
                    className="col-span-2 row-start-2 h-2.5 md:col-span-1 md:col-start-2 md:row-start-1"
                  />
                  <span className="text-right md:col-start-3">
                    {loading ? (
                      <Skeleton className="ml-auto h-5 w-14" />
                    ) : s ? (
                      <span className="text-[18px] lap:text-lead font-semibold">{formatPoints(s.points)}</span>
                    ) : (
                      <span className="text-mute">–</span>
                    )}
                    <span className="flex justify-end gap-2.5 type-small text-soft md:hidden">
                      {place !== null && <span>{`${position}${place}`}</span>}
                      {diff !== null && <span>{signed(diff)}</span>}
                    </span>
                  </span>
                  <span className="text-right text-[15.5px] lap:text-note max-md:hidden">
                    {chosen ? (
                      <span className="text-soft">Chosen</span>
                    ) : diff !== null ? (
                      <span className={diff > 0 ? "text-lit" : "text-soft"} title={`Points against ${profileLabel(chosenRow!.profile)}`}>
                        {signed(diff)}
                      </span>
                    ) : (
                      <span className="text-mute">–</span>
                    )}
                  </span>
                  <span
                    className="text-right text-[15.5px] lap:text-note text-soft max-md:hidden"
                    title={place === null ? undefined : `${ordinal(place)} ${positionName(position)} by ${season} season points`}
                  >
                    {place === null ? "–" : `${position}${place}`}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </Section>

      {weeks.length > 0 && ready.length > 1 && (
        <Section title="Every ruleset, week by week" note="Each game, scored every way. The chosen ruleset is lit.">
          {/* A named Tab stop, like the game log's: a table holds nothing focusable. */}
          <div
            role="region"
            aria-label="Week by week, scroll horizontally for more columns"
            tabIndex={0}
            className="relative overflow-x-auto focus-visible:-outline-offset-2 max-md:-mr-5"
          >
            <table className="w-full border-separate border-spacing-0 text-[15.5px] lap:text-note">
              <caption className="sr-only">Fantasy points by week under each ruleset, {season} regular season</caption>
              <thead>
                <tr className="text-[14px] lap:text-note whitespace-nowrap text-mute [&>th]:h-11 lap:[&>th]:h-press [&>th]:border-b [&>th]:border-line [&>th]:px-3 [&>th]:font-[420]">
                  <th scope="col" className="sticky left-0 z-[1] w-14 bg-night text-left md:pl-0" title="Week">
                    Wk
                  </th>
                  <th scope="col" className="text-left">Opponent</th>
                  {ready.map((r) => (
                    <th
                      key={r.profile.id}
                      scope="col"
                      className={`text-right md:last:pr-0 ${r.profile.id === selectedId ? "text-text" : ""}`}
                    >
                      {profileLabel(r.profile)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {weeks.map((w) => (
                  <tr key={w.week} className="group [&>td]:h-11 lap:[&>td]:h-press [&>td]:border-b [&>td]:border-line [&>td]:px-3 hover:[&>td]:transition-colors hover:[&>td]:bg-hover">
                    <td className="sticky left-0 z-[1] bg-night text-mute group-hover:bg-hover md:pl-0">{w.week}</td>
                    <td className="whitespace-nowrap text-soft">{matchup(w.opponent, w.home)}</td>
                    {ready.map((r) => {
                      const p = r.season!.weeks.find((x) => x.week === w.week)?.points;
                      return (
                        <td
                          key={r.profile.id}
                          className={`text-right md:last:pr-0 ${r.profile.id === selectedId ? "font-semibold text-lit" : "text-soft"}`}
                        >
                          {p === undefined ? "–" : formatPoints(p)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}
    </div>
  );
}

function signed(n: number) {
  if (Math.abs(n) < 0.05) return "±0.0";
  return `${n > 0 ? "+" : "−"}${formatPoints(Math.abs(n))}`;
}
