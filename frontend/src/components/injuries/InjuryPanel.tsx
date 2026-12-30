import type { ReactNode } from "react";
import { BodyFigure } from "@/components/ui/BodyFigure";
import { LINK_QUIET } from "@/components/ui/buttons";
import { PosTag } from "@/components/ui/PosTag";
import { PRACTICE_WORDS, type Practice } from "@/components/ui/PracticeLamp";
import { StatBox } from "@/components/ui/StatBox";
import { Skeleton } from "@/components/ui/StatusMessage";
import { chanceTone } from "@/lib/bands";
import { formatPoints } from "@/lib/board";
import { bodyPart } from "@/lib/bodyParts";
import {
  forkCases, gameOf, injuryTitle, lastPractice, nextManOf, oddsOf, planFor, practiceDays, reportDay, reportNote, rosteredLine, statusLine,
} from "@/lib/injuries";
import { QUESTIONABLE_COST } from "@/lib/injuryRates";
import type { InjuredPlayer, ProjectionRow } from "@/lib/types";
import { movedBy, nothingNew, usualOf } from "@/lib/weekChanges";

/** His line for the week from the projections API; null when there is none to show. */
export type HisWeek = ProjectionRow | "loading" | null;

const NOTE = "mt-2.5 text-[14px] leading-[19px] text-mute lap:mt-1.5 lap:text-fine lap:leading-[1.4]";
const HEADING = "mt-5 mb-[7px] text-[14px] font-medium text-mute lap:mt-3 lap:mb-[5px] lap:text-note";

/**
 * One hurt player: where he is hurt, the chance he plays and what to do about it, how he practiced, what each kind of
 * last practice has meant for players like him, what he scores if he plays, who gets the work if he sits, and the
 * report. For one who is out, who has the work comes first.
 */
export function InjuryPanel({ player: p, week, mine, standIn, nextIs }: {
  player: InjuredPlayer;
  week: HisWeek;
  /** He is on the member's own team. */
  mine: boolean;
  /** Who the member has instead of him, in a sentence. */
  standIn: string | null;
  /** Who in the member's league has the next man, in a sentence. */
  nextIs: string | null;
}) {
  const odds = oddsOf(p);
  const out = odds.kind === "out";
  const game = gameOf(p);
  const [plan, basis] = [planFor(p), statusLine(p)];
  const where = bodyPart(p.injury);
  const next = <IfHeSits player={p} label={out ? "In his place" : "If he sits"} nextIs={nextIs} />;
  return (
    <div className="px-5 pt-5 lap:px-inset lap:pt-3.5">
      <div className="flex justify-between gap-2.5">
        <div className="min-w-0">
          <h2 className="text-[24px] lap:text-about leading-[1.1] font-[620] tracking-[-0.02em] text-balance [font-stretch:118%]">{p.player.name}</h2>
          <p className="mt-[5px] leading-[1.4] text-soft lap:mt-1 lap:text-note">
            <PosTag position={p.player.position} team={p.player.team} />. {injuryTitle(p.injury)}
            <br />
            {game.teams}, <span className="whitespace-nowrap">{game.at}</span>
          </p>
          {odds.kind === "chance" || out ? (
            <p className="mt-[22px] text-soft lap:mt-3 lap:text-note">
              <strong className="block text-[56px] lap:text-odds leading-none font-[580] tracking-[-0.03em] text-lit [font-stretch:120%]">
                {odds.kind === "chance" ? (
                  <>
                    {odds.percent}
                    <span className="text-[.5em]">%</span>
                  </>
                ) : (
                  "Out"
                )}
              </strong>
              <span className="mt-1 block">{odds.words}</span>
            </p>
          ) : (
            <p className="mt-[22px] max-w-[17em] text-[16px] leading-[1.45] text-soft lap:mt-3 lap:text-body">{odds.words}</p>
          )}
        </div>
        <BodyFigure
          injury={p.injury}
          label={where ? `${injuryTitle(p.injury)}${where.side ? "" : ". The drawing doesn’t say which side"}` : injuryTitle(p.injury)}
          className="w-[100px] flex-none self-start lap:w-[76px]"
        />
      </div>

      {(plan || mine) && (
        <p className="mt-3.5 text-[16px] leading-[1.45] lap:mt-2.5 lap:text-body lap:leading-[1.4]">
          {plan}
          {mine && <strong className="font-semibold"> He’s on your team.</strong>}
          {standIn && ` ${standIn}`}
        </p>
      )}
      {basis && <p className={NOTE}>{basis}</p>}

      {/* Ruled out, there is no "if": who has his work comes before how he practiced. */}
      {out && next}
      <HisPractice player={p} />
      <AfterEach player={p} />
      {!out && <IfHePlays player={p} week={week} />}
      {!out && odds.kind !== "none" && next}

      <h3 className={HEADING}>The report</h3>
      <p className="text-[16px] leading-[1.45] lap:text-body lap:leading-[1.4]">{reportNote(p)}</p>
      <p className="text-[14.5px] leading-[21px] text-soft lap:text-note lap:leading-[1.4]">
        <a href={p.reportUrl} target="_blank" rel="noopener" className={`relative after:absolute after:-inset-x-2 after:-inset-y-3 ${LINK_QUIET}`}>
          NFL.com injury report
        </a>
        , {reportDay(p)}
      </p>
    </div>
  );
}

/** How much of a practice each kind is, as the height of its bar. */
const HEIGHT: Partial<Record<Practice, string>> = { full: "h-[62px] lap:h-10", limited: "h-[31px] lap:h-5", none: "h-1" };

/** Each day's practice: a tall bar for all of it, a half for some, a sliver for none, and the word under it. */
function HisPractice({ player }: { player: InjuredPlayer }) {
  const days = practiceDays(player);
  if (days.length === 0) return null;
  return (
    <>
      <h3 className={HEADING}>How he practiced</h3>
      <div role="group" aria-label="Practice this week" className="grid auto-cols-fr grid-flow-col gap-2 rounded-row bg-raise p-3 text-center lap:p-2">
        {days.map(({ day, practice }) => (
          <div key={day}>
            <span className="block text-[13px] lap:text-fine text-mute">{day}</span>
            <span aria-hidden className="flex h-[66px] lap:h-11 items-end justify-center">
              <span data-practice={practice} className={`w-[34px] rounded-t-[7px] rounded-b-[3px] bg-[linear-gradient(var(--fill),var(--fill-foot))] ${HEIGHT[practice]}`} />
            </span>
            <b className="mt-1 block text-[15px] lap:mt-0.5 lap:text-note font-semibold">{PRACTICE_WORDS[practice]}</b>
          </div>
        ))}
      </div>
      <p className={NOTE}>By the day we read the report. It can run a day behind.</p>
    </>
  );
}

/** The chance after each kind of last practice, and which one is his. */
function AfterEach({ player: p }: { player: InjuredPlayer }) {
  const after = p.afterPractice;
  if (!after) return null;
  // The one his own odds are: his last practice, unless something else has settled them.
  const last = p.reason === "PRACTICE" || p.reason === "QUESTIONABLE" ? lastPractice(p)?.practice : null;
  const arms = [["FULL", "Full", after.full], ["LIMITED", "Limited", after.limited], ["NONE", "None", after.none]] as const;
  return (
    <>
      <h3 className={HEADING}>Chance to play by his last practice</h3>
      <div role="group" aria-label="Chance he plays, by last practice" className="grid grid-cols-3 gap-2 text-center">
        {arms.map(([kind, label, { odds }]) => {
          const percent = Math.round(odds * 100);
          const here = kind === last;
          return (
            <div key={kind} data-current={here || undefined} className="rounded-control data-current:outline-2 data-current:outline-offset-[3px] data-current:outline-lit">
              <span className="mb-[3px] block text-[13px] text-mute lap:mb-0.5 lap:text-fine">{label}</span>
              <StatBox tone={chanceTone(percent)} className="h-[46px] text-[15px] lap:h-box lap:text-figure">
                {percent}%
              </StatBox>
              {here && <span className="sr-only">where he is now</span>}
            </div>
          );
        })}
      </div>
      <p className={NOTE}>From {forkCases(p)}.</p>
    </>
  );
}

/** A number and what it is, the size a panel gives the ones that aren't its first. */
function Second({ label, figure, children }: { label: string; figure?: string; children: ReactNode }) {
  return (
    <section>
      <h3 className={HEADING}>{label}</h3>
      <div className="flex items-center gap-3.5 leading-[1.35] text-soft lap:gap-2.5 lap:text-note">
        {figure !== undefined && <strong className="text-[34px] lap:text-sum leading-none font-[580] tracking-[-0.03em] text-lit [font-stretch:120%]">{figure}</strong>}
        <span>{children}</span>
      </div>
    </section>
  );
}

/** What he scores if he plays: the week's own number, the one Rankings and his page have. */
function IfHePlays({ player: p, week }: { player: InjuredPlayer; week: HisWeek }) {
  const plays = p.ifHePlays;
  if (plays === null) return oddsOf(p).kind === "none" ? null : <Second label="Usually scores">No projections in the playoffs.</Second>;
  if (week === "loading") {
    return (
      <Second label="If he plays">
        <Skeleton className="h-[34px] lap:h-boxlet w-28 bg-raise" />
      </Second>
    );
  }
  if (week === null) {
    return (
      <Second label="Usually scores" figure={formatPoints(plays.usual)}>
        We don’t have his number for this week.
      </Second>
    );
  }
  const [now, usual] = [formatPoints(week.points), formatPoints(usualOf(week))];
  const costs = p.reason === "QUESTIONABLE" && plays.points !== null && formatPoints(plays.points) !== formatPoints(plays.usual);
  return (
    <>
      <Second label="If he plays" figure={now}>
        {now === usual ? "his usual" : `usually ${usual}`}
      </Second>
      {!nothingNew(week) && <p className={NOTE}>{movedBy(week, true)}</p>}
      {costs && <p className={NOTE}>Questionable players who play score about {QUESTIONABLE_COST}% less. His number doesn’t count that.</p>}
    </>
  );
}

const sentence = (words: string) => `${words[0].toUpperCase()}${words.slice(1)}.`;

function IfHeSits({ player: p, label, nextIs }: { player: InjuredPlayer; label: string; nextIs: string | null }) {
  const next = nextManOf(p);
  if (next.kind === "nobody") return <Second label={label}>His team’s depth chart doesn’t say who is next.</Second>;
  const rostered = rosteredLine(p.nextMan!.rosteredPct);
  const about = [
    next.kind === "named" ? next.why : null,
    rostered && sentence(rostered),
    p.nextMan!.hurt ? "He’s hurt too." : null,
    nextIs,
  ].filter(Boolean);
  return (
    <>
      <Second label={label} figure={next.kind === "number" ? next.points : undefined}>
        <b className="font-semibold text-text">{next.name}</b>
        {next.kind === "number" && (
          <>
            <br />
            {next.gain ? next.from.replace(/^from/, "up from") : next.from}
          </>
        )}
      </Second>
      {about.length > 0 && <p className={NOTE}>{about.join(" ")}</p>}
    </>
  );
}
