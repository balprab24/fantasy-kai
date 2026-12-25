import { formatPoints } from "@/lib/board";
import { forkLine, isOut, lastPractice, nextManOf, oddsOf, practiceDays, reportDay, reportNote, statusLine } from "@/lib/injuries";
import { positionHue } from "@/lib/positions";
import { availabilityBadge } from "@/lib/projections";
import { teamNickname } from "@/lib/teams";
import type { InjuredPlayer, ProjectionRow } from "@/lib/types";
import { Beam } from "../ui/Beam";
import { LINK_QUIET } from "../ui/buttons";
import { OddsFork } from "../ui/OddsFork";
import { PracticeWeek } from "../ui/PracticeLamp";
import { SECTION_HEADING } from "../ui/Section";

const LINE = "text-[16px] leading-[23px] text-soft";

/**
 * Whether he plays: how he practiced, and what each kind of last practice has meant for players like
 * him. For a healthy player it is a sentence. On a phone it follows straight on from the chance under
 * his name, so its heading is there for a screen reader alone.
 */
export function WillHePlay({ hurt, row }: {
  /** Null when he isn't on this week's list. */
  hurt: InjuredPlayer | null;
  row: ProjectionRow | null;
}) {
  return (
    <section aria-labelledby="plays" className="min-w-0">
      <h2 id="plays" className={`mb-3.5 ${SECTION_HEADING} ${hurt ? "max-md:sr-only" : ""}`}>
        Will he play?
      </h2>
      {row?.starter && (
        <p className={`mb-3 ${LINE}`}>
          <b className="font-[560] text-text">He isn’t expected to start.</b> {row.starter.name} is, for the {teamNickname(row.team)}.
        </p>
      )}
      {row?.outOnSleeper && (
        <p className={`mb-3 ${LINE}`}>
          <b className="font-[560] text-text">Sleeper has him Out.</b> It isn’t official yet, and it can be last week’s news.
        </p>
      )}
      {hurt ? <Hurt player={hurt} /> : <p className={LINE}>{healthyWords(row)}</p>}
    </section>
  );
}

/** Not on the injury list: his game status if he has one, or that there is nothing to report. */
function healthyWords(row: ProjectionRow | null): string {
  const badge = row && availabilityBadge(row.availability.status);
  if (badge) return `Listed as ${badge.label.toLowerCase()}. We have no odds for him yet.`;
  return "Nothing new. He isn’t on this week’s injury list.";
}

function Hurt({ player: p }: { player: InjuredPlayer }) {
  const odds = oddsOf(p);
  const days = practiceDays(p);
  const fork = p.afterPractice;
  const last = p.reason === "PRACTICE" || p.reason === "QUESTIONABLE" ? lastPractice(p)?.practice : null;
  const basis = statusLine(p);
  return (
    <>
      {days.length > 0 && (
        <div className="lg:mt-[18px]">
          <PracticeWeek days={days} />
          <p className="mt-2.5 text-[14px] leading-[19px] text-mute">By the day we read the report. It can run a day behind.</p>
        </div>
      )}
      {(odds.kind === "early" || odds.kind === "none") && <p className={`mt-5 ${LINE}`}>{odds.words}</p>}
      {fork ? (
        <>
          <p className={`mt-5 mb-1.5 ${LINE}`}>{forkLine(p)}</p>
          <OddsFork
            chances={{ full: fork.full.odds * 100, limited: fork.limited.odds * 100, none: fork.none.odds * 100 }}
            current={last ? ({ FULL: "full", LIMITED: "limited", NONE: "none" } as const)[last] : null}
          />
        </>
      ) : (
        <p className={`mt-5 ${LINE}`}>
          <b className="font-[560] text-text">{isOut(p) ? "No." : reportNote(p)}</b> {isOut(p) ? reportNote(p) : basis}
        </p>
      )}
    </>
  );
}

/** Who gets the work if he sits, and what he goes from and to. */
export function IfHeSits({ player: p }: { player: InjuredPlayer }) {
  const next = nextManOf(p);
  const opening = isOut(p) ? "In his place, it’s" : "If he sits, it’s";
  if (next.kind === "nobody") return <p className={LINE}>His team’s depth chart doesn’t say who is next.</p>;
  const man = p.nextMan!;
  const pct = man.rosteredPct;
  const usual = man.usual ?? 0;
  const max = Math.max(12, 1.12 * Math.max(usual, man.ifHeSits ?? 0));
  const hue = positionHue(man.player.position);
  return (
    <>
      <p className="mb-4 text-[17px] leading-[25px] text-soft">
        <b className="font-semibold text-text">
          {opening} {next.name}.
        </b>
        {pct !== null && ` He’s on ${pct > 0 && pct < 1 ? "under 1" : Math.round(pct)}% of teams.`}
        {man.hurt && " He’s hurt too."}
        {next.kind === "named" && ` ${next.why}`}
      </p>
      {next.kind === "number" && (
        <dl className="grid gap-y-2.5 text-[16.5px]">
          <Sits label="Usually" figure={formatPoints(usual)} quiet>
            <Beam value={usual} max={max} hue={`color-mix(in srgb, ${hue} 55%, var(--color-night))`} className="h-3" />
          </Sits>
          <Sits label="If he starts" figure={next.points}>
            <Beam value={man.ifHeSits!} usual={usual} max={max} hue={hue} className="h-3" />
          </Sits>
        </dl>
      )}
    </>
  );
}

function Sits({ label, figure, quiet = false, children }: { label: string; figure: string; quiet?: boolean; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[104px_minmax(0,1fr)_44px] items-center gap-4 md:grid-cols-[120px_minmax(0,1fr)_44px]">
      <dt className="text-soft">{label}</dt>
      <dd aria-hidden>{children}</dd>
      <dd className={`text-right ${quiet ? "text-soft" : "font-semibold"}`}>{figure}</dd>
    </div>
  );
}

/** What has been reported about him, in our own line, with a link to the report itself. */
export function Reports({ player: p }: { player: InjuredPlayer }) {
  return (
    <section aria-labelledby="reports">
      <h2 id="reports" className={`mb-4 ${SECTION_HEADING}`}>
        Reports
      </h2>
      <ul className="grid gap-x-11 lg:grid-cols-3">
        <li className="border-t border-line pt-[13px]">
          <p className="text-[16.5px] leading-6">{reportNote(p)}</p>
          <p className="text-[14.5px] leading-[21px] text-soft">
            <a href={p.reportUrl} target="_blank" rel="noopener" className={`relative after:absolute after:-inset-x-2 after:-inset-y-3 ${LINK_QUIET}`}>
              NFL.com injury report
            </a>
            , {reportDay(p)}
          </p>
        </li>
      </ul>
    </section>
  );
}
