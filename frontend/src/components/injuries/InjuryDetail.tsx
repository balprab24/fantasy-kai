import { Bulb } from "@/components/ui/Bulb";
import { LINK_QUIET } from "@/components/ui/buttons";
import { DetailPanel, PanelPart } from "@/components/ui/DetailPanel";
import { OddsFork } from "@/components/ui/OddsFork";
import { PracticeWeek } from "@/components/ui/PracticeLamp";
import { formatPoints } from "@/lib/board";
import {
  forkLine, gameOf, injuryTitle, lastPractice, nextManOf, oddsOf, practiceDays, reportDay, reportNote, rosteredLine, statusLine,
} from "@/lib/injuries";
import { QUESTIONABLE_COST } from "@/lib/injuryRates";
import type { InjuredPlayer } from "@/lib/types";

const LABEL = "text-[14.5px] leading-6 text-mute";
const ASIDE = "text-[14.5px] leading-5 text-soft";

/**
 * One hurt player, read out: the chance he plays and the bulb that burns with it, how he practiced,
 * what each kind of last practice has meant for players like him, what he scores if he plays, who
 * gets the work if he sits, and the report.
 */
export function InjuryDetail({ player: p, named }: {
  player: InjuredPlayer;
  /** Beside the list he needs his name; under his own row it is already there. */
  named: boolean;
}) {
  const odds = oddsOf(p);
  const days = practiceDays(p);
  const fork = p.afterPractice;
  // The one his own odds are: his last practice, unless something else has settled them.
  const last = p.reason === "PRACTICE" || p.reason === "QUESTIONABLE" ? lastPractice(p)?.practice : null;
  const game = gameOf(p);
  const basis = statusLine(p);
  // A player we give no odds for has no chance to light a bulb with.
  const bulb = odds.kind !== "none";
  const beside = bulb ? "pr-[110px]" : "";
  return (
    <DetailPanel label={p.player.name} sticky={named} className="relative">
      {bulb && (
        <Bulb
          chance={odds.kind === "chance" ? odds.percent / 100 : null}
          className="absolute! top-[30px] right-[22px] text-[62px] md:top-11 md:right-10"
          cord="h-[26px] w-0.5 bg-cord md:h-[60px]"
        />
      )}
      <div className={`relative ${bulb ? "min-h-[150px] md:min-h-[168px]" : ""}`}>
        {named && <h2 className={`type-row text-[26px] leading-[30px] break-words ${beside}`}>{p.player.name}</h2>}
        <p className={`mt-[5px] text-[15.5px] leading-[22px] text-soft ${beside}`}>
          {named && `${injuryTitle(p.injury)}. `}
          {game.teams}, <span className="whitespace-nowrap">{game.at}</span>
        </p>
        {odds.kind === "chance" || odds.kind === "out" ? (
          <p className={`mt-[18px] flex items-center gap-3.5 ${beside}`}>
            <b className="type-big text-[54px]">
              {odds.kind === "out" ? "Out" : <>{odds.percent}<span className="text-[.5em]">%</span></>}
            </b>
            <span className="max-w-[9em] text-[15.5px] leading-[21px] text-soft">{odds.words}</span>
          </p>
        ) : (
          <p className={`mt-[18px] max-w-[24em] text-[17px] leading-[25px] text-soft ${beside}`}>{odds.words}</p>
        )}
      </div>

      {days.length > 0 && (
        <div className="mt-5">
          <PracticeWeek days={days} />
          <p className="mt-2.5 text-[14px] leading-[19px] text-mute">By the day we read the report. It can run a day behind.</p>
        </div>
      )}
      {fork && (
        <>
          <p className="mt-5 mb-1.5 text-[16px] leading-[23px] text-soft">{forkLine(p)}</p>
          <OddsFork
            chances={{ full: fork.full.odds * 100, limited: fork.limited.odds * 100, none: fork.none.odds * 100 }}
            current={last ? ({ FULL: "full", LIMITED: "limited", NONE: "none" } as const)[last] : null}
          />
        </>
      )}
      {basis && <p className="mt-5 text-[16px] leading-[23px] text-soft">{basis}</p>}

      {(p.ifHePlays || odds.kind !== "none") && (
        <PanelPart className={odds.kind === "none" ? "" : "grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-6"}>
          <IfHePlays player={p} out={odds.kind === "out"} />
          {odds.kind !== "none" && <IfHeSits player={p} label={odds.kind === "out" ? "In his place" : "If he sits"} />}
        </PanelPart>
      )}

      <PanelPart>
        <p className={LABEL}>Reports</p>
        <p className="mt-3.5 text-[16px] leading-[23px]">{reportNote(p)}</p>
        <p className="text-[14.5px] leading-[21px] text-soft">
          <a href={p.reportUrl} target="_blank" rel="noopener" className={`relative after:absolute after:-inset-x-2 after:-inset-y-3 ${LINK_QUIET}`}>
            NFL.com injury report
          </a>
          , {reportDay(p)}
        </p>
      </PanelPart>
    </DetailPanel>
  );
}

function IfHePlays({ player: p, out }: { player: InjuredPlayer; out: boolean }) {
  const plays = p.ifHePlays;
  if (plays === null) {
    return (
      <div>
        <p className={LABEL}>Usually scores</p>
        <p className={`mt-[7px] ${ASIDE}`}>No projections in the playoffs.</p>
      </div>
    );
  }
  // Out, or given no odds: there is no "if", only what he usually scores.
  if (out || plays.points === null) {
    return (
      <div>
        <p className={LABEL}>Usually scores</p>
        <p className="type-big mt-1 text-[28px]">{formatPoints(plays.usual)}</p>
      </div>
    );
  }
  const [now, usual] = [formatPoints(plays.points), formatPoints(plays.usual)];
  return (
    <div>
      <p className={LABEL}>If he plays</p>
      <p className="mt-1 flex items-baseline gap-2">
        <b className="type-big text-[28px]">{now}</b>
        <span className="text-[14.5px] text-soft">{now === usual ? "his usual" : `usually ${usual}`}</span>
      </p>
      {now !== usual && p.reason === "QUESTIONABLE" && (
        <p className={`mt-[7px] ${ASIDE}`}>Questionable players who play score about {QUESTIONABLE_COST}% less.</p>
      )}
    </div>
  );
}

function IfHeSits({ player: p, label }: { player: InjuredPlayer; label: string }) {
  const next = nextManOf(p);
  if (next.kind === "nobody") {
    return (
      <div>
        <p className={LABEL}>{label}</p>
        <p className={`mt-[7px] ${ASIDE}`}>His team’s depth chart doesn’t say who is next.</p>
      </div>
    );
  }
  const rostered = rosteredLine(p.nextMan!.rosteredPct);
  const hurt = p.nextMan!.hurt ? " He’s hurt too." : "";
  if (next.kind === "named") {
    return (
      <div>
        <p className={LABEL}>{label}</p>
        <p className="type-row mt-0.5 text-[19px] leading-6 break-words">{next.name}</p>
        <p className={`mt-[5px] ${ASIDE}`}>
          {rostered && `${rostered.replace(/^./, (c) => c.toUpperCase())}. `}
          {next.why}
          {hurt}
        </p>
      </div>
    );
  }
  return (
    <div>
      <p className={LABEL}>{label}</p>
      <p className="mt-1 flex items-baseline gap-2">
        <b className="type-big text-[28px] text-lit">{next.points}</b>
        <span className="text-[14.5px] text-soft">{next.from}</span>
      </p>
      <p className={`mt-[7px] ${ASIDE}`}>
        <b className="font-[560] text-text">{next.name}</b>
        {rostered && `, ${rostered}`}.{hurt}
      </p>
    </div>
  );
}
