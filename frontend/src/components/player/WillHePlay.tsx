import { formatPoints } from "@/lib/board";
import { forkLine, isOut, lastPractice, nextManOf, oddsOf, practiceDays, reportDay, reportNote, statusLine } from "@/lib/injuries";
import { MIN_USUAL } from "@/lib/injuryRates";
import { positionHue } from "@/lib/positions";
import { availabilityBadge } from "@/lib/projections";
import { teamNickname } from "@/lib/teams";
import type { InjuredPlayer, InjuryWeek, PlayerProjection, ProjectionRow } from "@/lib/types";
import { mayNotPlay, workNotCounted } from "@/lib/weekChanges";
import { Beam } from "../ui/Beam";
import { LINK_QUIET } from "../ui/buttons";
import { OddsFork } from "../ui/OddsFork";
import { PracticeWeek } from "../ui/PracticeLamp";
import { SECTION_HEADING } from "../ui/Section";
import { Skeleton } from "../ui/StatusMessage";
import { WhyPoints } from "./WhyPoints";

const LINE = "text-[16px] leading-[23px] text-soft lap:text-note lap:leading-[1.4]";

/**
 * Whether he plays: how he practiced, and what each kind of last practice has meant for players like
 * him. For a healthy player it is a sentence, and for one who is ruled out it is no. On a phone it follows
 * straight on from the chance under his name, so its heading is there for a screen reader alone.
 */
export function WillHePlay({ hurt, row, listed, out }: {
  /** Null when he isn't on this week's list. */
  hurt: InjuredPlayer | null;
  /** His line for this week, not an earlier one. */
  row: ProjectionRow | null;
  /** This week's list. Without one, not being on it says nothing about him. */
  listed: InjuryWeek | undefined;
  /** Why he is ruled out; null while he may play. */
  out: string | null;
}) {
  return (
    <section aria-labelledby="plays" className="min-w-0">
      <h2 id="plays" className={`mb-3.5 lap:mb-1.5 ${SECTION_HEADING} ${hurt && out === null ? "max-md:sr-only" : ""}`}>
        Will he play?
      </h2>
      {out !== null ? (
        <>
          {hurt && <Practice player={hurt} />}
          <p className={hurt && practiceDays(hurt).length > 0 ? `mt-5 lap:mt-2.5 ${LINE}` : LINE}>
            <b className="font-[560] text-text">No.</b> {hurt && isOut(hurt) ? reportNote(hurt) : `${out[0].toUpperCase()}${out.slice(1)}.`}
          </p>
        </>
      ) : (
        <>
          {row?.starter && (
            <p className={`mb-3 lap:mb-1.5 ${LINE}`}>
              <b className="font-[560] text-text">He isn’t expected to start.</b> {row.starter.name} is, for the {teamNickname(row.team)}.
            </p>
          )}
          {row?.outOnSleeper && (
            <p className={`mb-3 lap:mb-1.5 ${LINE}`}>
              <b className="font-[560] text-text">Sleeper has him Out.</b>{" "}
              {/* His team's report for this week is in and doesn't have him out: Sleeper is ahead of it, not behind. */}
              {row.rank === null && !row.starter
                ? "It isn’t official yet, but we don’t rank him."
                : "It isn’t official yet, and it can be last week’s news."}
            </p>
          )}
          {hurt ? <Hurt player={hurt} /> : <p className={LINE}>{healthyWords(row, listed)}</p>}
        </>
      )}
    </section>
  );
}

/** Why there is no injury list to go by; null when there is one. */
function noList(listed: InjuryWeek | undefined): string | null {
  if (!listed) return "This week’s injuries didn’t load, so we can’t say.";
  return listed.updatedAt === null ? "This week’s injuries aren’t in yet." : null;
}

/** Not on the injury list: his game status if he has one, or that there is nothing to report. */
function healthyWords(row: ProjectionRow | null, listed: InjuryWeek | undefined): string {
  const badge = row && availabilityBadge(row.availability.status);
  if (badge) return `Listed as ${badge.label.toLowerCase()}. We have no odds for him yet.`;
  return noList(listed) ?? "Nothing new. He isn’t on this week’s injury list.";
}

function Practice({ player }: { player: InjuredPlayer }) {
  const days = practiceDays(player);
  if (days.length === 0) return null;
  return (
    <div className="lg:mt-[18px] lap:mt-2">
      <PracticeWeek days={days} />
      <p className="mt-2.5 text-[14px] leading-[19px] text-mute lap:mt-1.5 lap:text-fine lap:leading-[1.4]">By the day we read the report. It can run a day behind.</p>
    </div>
  );
}

function Hurt({ player: p }: { player: InjuredPlayer }) {
  const odds = oddsOf(p);
  const fork = p.afterPractice;
  const last = p.reason === "PRACTICE" || p.reason === "QUESTIONABLE" ? lastPractice(p)?.practice : null;
  // The chance is under his name while he may sit. A man his team cleared has none there, so it is said here.
  const lead = odds.kind === "chance" && !mayNotPlay(null, p) ? `${odds.percent}% ${odds.words}.` : reportNote(p);
  return (
    <>
      <Practice player={p} />
      {(odds.kind === "early" || odds.kind === "none") && <p className={`mt-5 lap:mt-2.5 ${LINE}`}>{odds.words}</p>}
      {fork ? (
        <>
          <p className={`mt-5 mb-1.5 lap:mt-2.5 lap:mb-1 ${LINE}`}>{forkLine(p)}</p>
          <OddsFork
            chances={{ full: fork.full.odds * 100, limited: fork.limited.odds * 100, none: fork.none.odds * 100 }}
            current={last ? ({ FULL: "full", LIMITED: "limited", NONE: "none" } as const)[last] : null}
          />
        </>
      ) : (
        <p className={`mt-5 lap:mt-2.5 ${LINE}`}>
          <b className="font-[560] text-text">{lead}</b> {statusLine(p)}
        </p>
      )}
    </>
  );
}

/** "He’s on 9% of teams. He’s hurt too.": what follows a next man's name. */
function aboutNextMan(man: NonNullable<InjuredPlayer["nextMan"]>): string {
  const pct = man.rosteredPct;
  return `${pct === null ? "" : ` He’s on ${pct > 0 && pct < 1 ? "under 1" : Math.round(pct)}% of teams.`}${man.hurt ? " He’s hurt too." : ""}`;
}

/**
 * Who plays for a man who is ruled out, and what he should score. It leads the page, where a healthy
 * player's own number would be, and it is the number Rankings has for him.
 */
export function InHisPlace({ hurt, next, listed, loading, stale, children }: {
  /** Null when the injury list doesn't have him, so nobody has looked up who is next. */
  hurt: InjuredPlayer | null;
  /** The next man's own week; undefined when it didn't load. */
  next: PlayerProjection | undefined;
  /** This week's list, to say why it doesn't name anybody and whether the next man is on it too. */
  listed: InjuryWeek | undefined;
  loading: boolean;
  /** `next` is the last answer, while another ruleset's is on its way. */
  stale: boolean;
  /** What the points are scored by. */
  children: React.ReactNode;
}) {
  const man = hurt?.nextMan ?? null;
  if (!man) {
    return (
      <section aria-labelledby="why" className="min-w-0">
        <h2 id="why" className={`mb-3.5 lap:mb-1.5 ${SECTION_HEADING}`}>
          In his place
        </h2>
        <p className={LINE}>
          {noList(listed) ??
            (hurt && hurt.reason !== "LOW_USUAL"
              ? "His team’s depth chart doesn’t say who is next."
              : `We only look up who is next for players who usually score ${MIN_USUAL} or more points in Half PPR.`)}
        </p>
        <p className="mt-2 lap:mt-1 type-small text-mute">{children}</p>
      </section>
    );
  }
  const title = `In his place, ${man.player.name}`;
  const about = aboutNextMan(man).trim();
  // Only this week's: an older line is from when the starter played.
  const row = next?.state === "PROJECTED" ? next.projection : null;
  if (loading || (stale && row?.playerId !== man.player.id)) return <Skeleton className="h-[260px] lap:h-[180px]" />;
  if (!row) {
    return (
      <section aria-labelledby="why" className="min-w-0">
        <h2 id="why" className={`mb-3.5 lap:mb-1.5 ${SECTION_HEADING}`}>
          {title}
        </h2>
        <p className={LINE}>
          {about} We have no number for him this week.
        </p>
      </section>
    );
  }
  const work = workNotCounted(hurt!, row);
  return (
    <WhyPoints
      title={title}
      lead={about && <p className={`mb-4 lap:mb-2 ${LINE}`}>{about}</p>}
      row={row}
      counted={next?.signalsAsOf != null}
      total={mayNotPlay(row, listed?.players.find((p) => p.player.id === row.playerId)) ? "If he plays" : `Week ${row.week}`}
      stale={stale}
    >
      {work && <span className="mb-1 block text-soft">{work}</span>}
      {children}
    </WhyPoints>
  );
}

/** Who gets the work if he sits, and what he goes from and to. For a man still in doubt. */
export function IfHeSits({ player: p }: { player: InjuredPlayer }) {
  const next = nextManOf(p);
  if (next.kind === "nobody") return <p className={LINE}>His team’s depth chart doesn’t say who is next.</p>;
  const man = p.nextMan!;
  const usual = man.usual ?? 0;
  const max = Math.max(12, 1.12 * Math.max(usual, man.ifHeSits ?? 0));
  const hue = positionHue(man.player.position);
  return (
    <>
      <p className="mb-4 text-[17px] leading-[25px] text-soft lap:mb-2 lap:text-body lap:leading-[1.4]">
        <b className="font-semibold text-text">
          If he sits, it’s {next.name}.
        </b>
        {aboutNextMan(man)}
        {next.kind === "named" && ` ${next.why}`}
      </p>
      {next.kind === "number" && (
        <dl className="grid gap-y-2.5 text-[16.5px] lap:gap-y-1 lap:text-note">
          <Sits label="Usually" figure={formatPoints(usual)} quiet>
            <Beam value={usual} max={max} hue={`color-mix(in srgb, ${hue} 55%, var(--night))`} className="h-3 lap:h-2.5" />
          </Sits>
          <Sits label="If he starts" figure={next.points}>
            <Beam value={man.ifHeSits!} usual={usual} max={max} hue={hue} className="h-3 lap:h-2.5" />
          </Sits>
        </dl>
      )}
    </>
  );
}

function Sits({ label, figure, quiet = false, children }: { label: string; figure: string; quiet?: boolean; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[104px_minmax(0,1fr)_44px] items-center gap-4 md:grid-cols-[120px_minmax(0,1fr)_44px] lap:grid-cols-[90px_minmax(0,1fr)_40px]">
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
      <h2 id="reports" className={`mb-4 lap:mb-1.5 ${SECTION_HEADING}`}>
        Reports
      </h2>
      <ul className="grid gap-x-11 lg:grid-cols-3">
        <li className="border-t border-line pt-[13px] lap:pt-2">
          <p className="text-[16.5px] leading-6 lap:text-body lap:leading-[1.4]">{reportNote(p)}</p>
          <p className="text-[14.5px] leading-[21px] text-soft lap:text-note lap:leading-[1.4]">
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
