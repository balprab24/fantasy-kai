"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { weeksWords } from "@/lib/leaguePages";
import { perWeek, signedDiff, weakestSlot } from "@/lib/leagues";
import type { TeamNeedsView } from "@/lib/types";
import { useLeagueHere } from "./LeagueContext";
import { leagueError } from "./leagueError";
import { NOTE, SIDE_HEADING } from "./parts";

/**
 * Each starting slot against the league median over the weeks left, from every team's best
 * lineup each week. A surplus is lit; a deficit is soft and carries its minus sign.
 */
export function NeedsPanel() {
  const { id, league } = useLeagueHere();
  const answer = useQuery({
    queryKey: ["league-needs", id],
    queryFn: () => api<TeamNeedsView>(`/api/v1/leagues/${id}/needs`),
    retry: false,
  });
  const needs = answer.data;
  const weakest = needs ? weakestSlot(needs.slots) : null;
  return (
    <section>
      <h2 className={`max-md:mt-5 ${SIDE_HEADING}`}>Team needs</h2>
      {answer.isPending ? (
        <div role="status" aria-label="Loading team needs" className="h-[300px] lap:h-[260px]" />
      ) : answer.isError || !needs ? (
        <p role="alert" className="mt-2.5 text-soft">
          {leagueError(answer.error, league.platform)}
        </p>
      ) : needs.weeks.length === 0 ? (
        <p className="mt-2.5 text-soft">No weeks are left in this league, so there is nothing to compare.</p>
      ) : (
        <>
          <p className="mt-2 text-[15px] text-soft lap:mt-1 lap:text-note">
            {weakest && (weakest.diff ?? 0) < 0 && (
              <>
                <span className="font-semibold text-text">
                  Furthest behind at {weakest.label}, {signedDiff(weakest.diff ?? 0)} a week.
                </span>{" "}
              </>
            )}
            Your best lineup against the league&rsquo;s median team, in points a week over {weeksWords(needs.weeks)}.
          </p>
          {/* Fixed layout: the name takes what the figures leave, on two lines if it needs them. */}
          <table className="mt-3 w-full table-fixed lap:mt-1.5">
            <colgroup>
              <col className="w-[4.5rem] lap:w-[58px]" />
              <col />
              <col className="w-11 lap:w-[38px]" />
              <col className="w-14 lap:w-[50px]" />
              <col className="w-[3.25rem] lap:w-[42px]" />
            </colgroup>
            <thead>
              <tr className="type-small text-mute [&>th]:h-9 lap:[&>th]:h-[26px] [&>th]:font-[420]">
                <th scope="col" className="text-left">Slot</th>
                <th scope="col" className="text-left">Starter</th>
                <th scope="col" className="text-right" title="Your points a week from this slot">You</th>
                <th scope="col" className="text-right" title="The league's median team">Median</th>
                <th scope="col" className="text-right"><span className="sr-only">Difference</span></th>
              </tr>
            </thead>
            <tbody>
              {needs.slots.map((slot) => (
                <tr key={`${slot.slot}-${slot.label}`} className="text-[15px] lap:text-note [&>*]:h-12 lap:[&>*]:h-[30px] [&>*]:border-t [&>*]:border-seam">
                  <th scope="row" className="truncate text-left font-[420] text-soft">
                    {slot.label}
                  </th>
                  {slot.modeled ? (
                    <>
                      <td title={slot.starterName ?? undefined} className="py-1.5 pr-2 leading-5 font-[580] break-words lap:truncate lap:py-0">
                        {slot.starterName ?? <span className="font-[420] text-mute">Empty</span>}
                      </td>
                      <td className="text-right font-semibold">{perWeek(slot.mine ?? 0)}</td>
                      <td className="text-right text-mute">{perWeek(slot.median ?? 0)}</td>
                      <td className={`text-right font-semibold ${(slot.diff ?? 0) > 0.05 ? "text-lit" : "text-soft"}`}>
                        {signedDiff(slot.diff ?? 0)}
                      </td>
                    </>
                  ) : (
                    <td colSpan={4} className="text-mute">
                      Not counted
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {needs.noProjection > 0 && (
            <p className={`mt-3 ${NOTE}`}>
              {needs.noProjection === 1 ? "One rostered player has" : `${needs.noProjection} rostered players have`} no
              game to project from yet, so {needs.noProjection === 1 ? "counts" : "count"} as 0.
            </p>
          )}
        </>
      )}
    </section>
  );
}
