import type { ReactNode, Ref } from "react";
import { GroupHead, LIST_HEAD, LIST_ROW, LIST_TABLE, NAME, NAME_TEXT, ONE_LINE, ONE_LINE_CELL, UNDER_NAME, ListFrame, pressRow, rowLinkId } from "@/components/ui/ListTable";
import { PosTag } from "@/components/ui/PosTag";
import { PRACTICE_WORDS, PracticeLamp } from "@/components/ui/PracticeLamp";
import { StatBox } from "@/components/ui/StatBox";
import { TeamChip } from "@/components/ui/TeamChip";
import { chanceTone } from "@/lib/bands";
import {
  injuryWord, isOut, nextManOf, oddsOf, practiceOn, rowWords, type ReportDay,
} from "@/lib/injuries";
import type { InjuredPlayer } from "@/lib/types";

export interface InjuryGroup {
  /** A day, or what they have in common; null for a list that is in one order from end to end. */
  title: string | null;
  note: string;
  players: readonly InjuredPlayer[];
}

/** A hurt player's row, and his panel. */
export const injuryRowId = (playerId: number) => `i${playerId}`;
export const injuredId = (row: string) => Number(row.slice(1));

const TAG = "ml-2 lap:ml-0 lap:self-center rounded-[6px] px-[5px] text-[12px] font-semibold whitespace-nowrap";
const YOURS = `${TAG} bg-fill text-on-fill`;
const COLUMNS = 6;

/**
 * Who is hurt, a row each: the injury, how he practiced by each of the last reports, the chance he plays in the color
 * of how good that is, and who gets his work with what that adds. A phone keeps the chance and the next man; the
 * panel has the rest.
 */
export function InjuryTable({ label, caption, groups, days, whose, selected, onSelect, onPress, frame, foot }: {
  label: string;
  caption: string;
  groups: readonly InjuryGroup[];
  /** The reports the practice column is made of, oldest first. */
  days: readonly ReportDay[];
  /** Whose player somebody is in the member's league, where the list says. */
  whose: (playerId: number) => "mine" | "theirs" | null;
  selected: number | null;
  onSelect: (playerId: number) => void;
  onPress: (playerId: number) => void;
  frame?: Ref<HTMLDivElement>;
  foot?: ReactNode;
}) {
  return (
    <ListFrame
      label={label}
      ids={groups.flatMap((g) => g.players.map((p) => injuryRowId(p.player.id)))}
      selected={selected === null ? null : injuryRowId(selected)}
      onSelect={(id) => onSelect(injuredId(id))}
      busy={false}
      frame={frame}
      foot={foot}
    >
      <table className={LIST_TABLE}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className={LIST_HEAD}>
            <th scope="col" className="text-left max-md:pl-3! md:w-[230px] md:pl-3! full:w-[270px] lap:w-who lap:full:w-[340px] lap:pl-2.5!">
              Player
            </th>
            <th scope="col" className="text-left max-md:hidden lap:w-[118px] lap:full:w-[150px]">
              Injury
            </th>
            <th scope="col" className="text-left max-lg:hidden lap:w-px lap:pr-4" title="How he practiced, by the day we read the report">
              {days.length === 0 ? (
                "Practice"
              ) : (
                <>
                  <span className="sr-only">Practice by </span>
                  <Days>{days.map(({ on, day }) => <span key={on}>{day}</span>)}</Days>
                </>
              )}
            </th>
            <th scope="col" className="lap:w-[74px]">To play</th>
            <th scope="col" className="pl-2! text-left">
              Next man up
            </th>
            <th scope="col" className="pr-3! max-md:hidden lap:w-[74px] lap:pr-2!" title="What the next man gains if he sits">
              Gain
            </th>
          </tr>
        </thead>
        {groups.map((group) => (
          <tbody key={group.title ?? "all"}>
            {group.title !== null && <GroupHead name={group.title} note={group.note} span={COLUMNS} />}
            {group.players.map((p) => (
              <Row key={p.player.id} player={p} days={days} whose={whose} selected={p.player.id === selected} onPress={() => onPress(p.player.id)} />
            ))}
          </tbody>
        ))}
      </table>
    </ListFrame>
  );
}

const Days = ({ children }: { children: ReactNode }) => <span className="grid w-fit auto-cols-[30px] lap:auto-cols-[24px] grid-flow-col justify-items-center">{children}</span>;

function Row({ player: p, days, whose, selected, onPress }: {
  player: InjuredPlayer;
  days: readonly ReportDay[];
  whose: (playerId: number) => "mine" | "theirs" | null;
  selected: boolean;
  onPress: () => void;
}) {
  const next = nextManOf(p);
  const side = whose(p.player.id);
  const nextIsMine = p.nextMan !== null && whose(p.nextMan.player.id) === "mine";
  const word = injuryWord(p.injury);
  const sits = next.kind === "number" && next.whenHeSits;
  const numbers = next.kind === "nobody" ? undefined : `${next.line}${sits ? " if he sits" : ""}${next.kind === "number" && next.hurt ? ", also hurt" : ""}`.replace(/^no/, "No");
  const started = p.lockedAt !== null;
  const words = [
    rowWords(p),
    side === "mine" ? "On your team." : side === "theirs" ? "On your opponent’s team." : null,
    nextIsMine ? `${p.nextMan!.player.name} is on your team.` : null,
  ];
  return (
    <tr data-injury-row data-selected={selected || undefined} onClick={pressRow(onPress)} className={LIST_ROW}>
      <td className={`text-left ${ONE_LINE_CELL}`}>
        <span className="flex min-w-0 items-center gap-[9px] max-[379px]:gap-1.5 md:gap-[11px] md:pl-1 lap:gap-2">
          <TeamChip team={p.player.team} dim={started} className="max-[349px]:hidden" />
          <span className={`leading-[1.25] ${ONE_LINE}`}>
            <button
              type="button"
              id={rowLinkId(injuryRowId(p.player.id))}
              aria-label={words.filter(Boolean).join(" ")}
              aria-current={selected || undefined}
              onClick={(e) => {
                // Safari leaves the focus where it was, and a sheet gives it back to whatever had it.
                e.currentTarget.focus({ preventScroll: true });
                onPress();
              }}
              className={`block cursor-pointer text-left text-[16.5px] lap:text-name ${NAME} ${started ? "font-medium text-mute" : "font-semibold"}`}
            >
              <span title={p.player.name} className={NAME_TEXT}>
                {p.player.name}
              </span>
              {side === "mine" && <span className={YOURS}>Yours</span>}
              {side === "theirs" && <span className={`${TAG} border border-edge text-text`}>Theirs</span>}
            </button>
            <span className={`block text-[13.5px] lap:text-fine text-mute ${UNDER_NAME}`}>
              <PosTag position={p.player.position} team={p.player.team} />
              {word && <span className="md:hidden">, {word === "Achilles" ? word : word.toLowerCase()}</span>}
            </span>
          </span>
        </span>
      </td>
      <td className="text-left text-soft max-md:hidden lap:whitespace-nowrap">
        {word ?? "Not given"}{" "}
        {p.status === "RESERVE" && <small className="block text-[13px] leading-[1.25] whitespace-nowrap text-mute lap:inline lap:text-fine">Injured reserve</small>}
      </td>
      <td className="max-lg:hidden">
        {!started && !isOut(p) && (
          <Days>
            {days.map(({ on, day }) => {
              const practice = practiceOn(p, on);
              const said = practice ? `${day}: ${{ full: "full practice", limited: "limited practice", none: "no practice" }[practice]}` : `${day}: not on the report`;
              return (
                <span key={on} title={said} className="grid h-[18px] place-items-center">
                  {practice ? <PracticeLamp practice={practice} size={15} /> : <span aria-hidden className="size-[7px] rounded-full bg-speck" />}
                  <span className="sr-only">{practice ? PRACTICE_WORDS[practice] : "No report"}</span>
                </span>
              );
            })}
          </Days>
        )}
      </td>
      <td>
        <Chance player={p} />
      </td>
      <td className={`pl-2! text-left leading-[1.25] max-md:text-[15px] ${ONE_LINE_CELL}`}>
        {next.kind === "nobody" ? (
          <span className="text-mute">Not on the chart</span>
        ) : (
          <div className={ONE_LINE}>
            <span className={NAME}>
              <span title={next.name} className={NAME_TEXT}>
                {next.name}
              </span>
              {nextIsMine && <span className={YOURS}>Yours</span>}
            </span>
            {/* Under 1500px a laptop's column has no room for "if he sits". It is in the title, and in what the row says aloud. */}
            <small title={numbers} className={`block text-[13px] text-mute lap:text-fine ${sits ? "lap:max-full:hidden" : ""} ${UNDER_NAME}`}>{numbers}</small>
            {sits && <small title={numbers} className={`hidden text-mute lap:text-fine lap:max-full:block ${UNDER_NAME}`}>{numbers?.replace(" if he sits", "")}</small>}
          </div>
        )}
      </td>
      <td className="pr-3! max-md:hidden lap:pr-2!">
        {next.kind === "number" && next.gain && (
          <StatBox tone="plain" className="h-[46px] min-w-16 text-[16.5px] lap:h-box lap:min-w-[52px] lap:text-figure">
            <span className="text-lit">{next.gain}</span>
          </StatBox>
        )}
      </td>
    </tr>
  );
}

/** Whether he plays, in its box. Once his game has begun the chance is only what it was, so it isn't graded. */
function Chance({ player: p }: { player: InjuredPlayer }) {
  const odds = oddsOf(p);
  const box = "h-[46px] min-w-[62px] md:min-w-16 lap:h-box lap:min-w-[52px]";
  if (odds.kind === "chance") {
    return (
      <StatBox lead tone={p.lockedAt === null ? chanceTone(odds.percent) : "none"} title={odds.words.replace(/^./, (c) => c.toUpperCase())} className={box}>
        {odds.percent}%
      </StatBox>
    );
  }
  return (
    <StatBox tone={odds.kind === "out" ? (p.lockedAt === null ? "poor" : "none") : "plain"} title={odds.words.replace(/^./, (c) => c.toUpperCase())} className={`${box} ${odds.kind === "out" ? "text-[16.5px] lap:text-figure" : "text-[14px] lap:text-fine"}`}>
      {odds.kind === "out" ? "Out" : odds.kind === "early" ? "Too early" : "No odds"}
    </StatBox>
  );
}
