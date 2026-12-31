import { OddsLamp } from "@/components/ui/OddsLamp";
import { PracticeLamp } from "@/components/ui/PracticeLamp";
import { injuryWord, nextManOf, oddsOf, practiceDays, rowWords, type NextMan, type Odds } from "@/lib/injuries";
import { MIN_USUAL } from "@/lib/injuryRates";
import { teamNickname } from "@/lib/teams";
import type { InjuredPlayer } from "@/lib/types";

/** The columns, shared by the rows and the day over them. */
export const INJURY_COLUMNS =
  "lg:grid lg:grid-cols-[30px_minmax(0,1.55fr)_96px_58px_minmax(0,1fr)_48px] lg:items-center lg:gap-x-4";

/** The most days the row has room for; the open player shows them all. */
const DAYS = 3;

/**
 * One hurt player: how likely he is to play as a lamp and a number, how he practiced, and who gets
 * his work. The whole row is the button that opens him, and it is read as a sentence (`rowWords`);
 * what is drawn is hidden from a screen reader, because its columns mean nothing without labels.
 */
export function InjuryRow({
  player: p,
  open,
  beside,
  side = null,
  backup = false,
  onOpen,
  children,
}: {
  player: InjuredPlayer;
  open: boolean;
  /** His detail stands beside the list, not under this row. */
  beside: boolean;
  /** In the member's matchup: whose he is. */
  side?: "mine" | "theirs" | null;
  /** In the backups to add, where a narrow row names the backup too: he is who the list is of. */
  backup?: boolean;
  onOpen: (row: HTMLElement) => void;
  /** His detail, when it opens under the row. */
  children?: React.ReactNode;
}) {
  const odds = oddsOf(p);
  const next = nextManOf(p);
  const word = injuryWord(p.injury) ?? "Injury not given";
  const whose = side === null ? "" : side === "mine" ? ", on your team" : ", on theirs";
  const detail = `injury-${p.player.id}`;
  return (
    <li>
      <button
        type="button"
        id={`${detail}-row`}
        aria-pressed={beside ? open : undefined}
        aria-expanded={beside ? undefined : open}
        aria-controls={!beside && open ? detail : undefined}
        aria-label={`${rowWords(p)}${side === null ? "" : side === "mine" ? " On your team." : " On your opponent’s team."}`}
        onClick={(e) => onOpen(e.currentTarget)}
        className={`grid w-full cursor-pointer grid-cols-[26px_minmax(0,1fr)_auto] items-center gap-x-3.5 border-t pt-[13px] pb-3.5 text-left lg:-mx-4 lg:h-16 lg:w-[calc(100%+32px)] lg:px-4 lg:py-0 lg:focus-visible:-outline-offset-2 ${INJURY_COLUMNS} ${
          open ? "border-line lg:rounded-row lg:border-transparent lg:bg-board" : "border-line lg:hover:bg-hover"
        }`}
      >
        <span aria-hidden className="grid place-items-center">
          <OddsLamp odds={odds.kind === "chance" ? odds.percent / 100 : odds.kind} />
        </span>
        <span aria-hidden className="min-w-0">
          <span className="type-name block truncate">
            {p.player.name}
            <span className="ml-2 text-[14px] font-[420] text-mute">
              {p.player.position}
              <span className="max-lg:hidden">, {teamNickname(p.player.team)}</span>
            </span>
          </span>
          <span className="flex items-center gap-3 text-[14.5px] leading-[18px] text-soft max-lg:mt-[5px] lg:leading-5">
            <span className="truncate lg:hidden">
              {teamNickname(p.player.team)}, {word === "Achilles" ? word : word.toLowerCase()}
              {whose}
            </span>
            <span className="truncate max-lg:hidden">
              {word}
              {whose}
            </span>
            <span className="inline-flex shrink-0 gap-[5px] lg:hidden">
              <Days player={p} early={odds.kind === "early"} size={12} />
            </span>
          </span>
          {backup && next.kind === "number" && (
            <span data-backup className="mt-[7px] block text-[15px] leading-5 text-soft lg:hidden">
              <span className="font-[560] text-text">{next.name}</span>, {next.line}
              {next.hurt && ", also hurt"} <span className="font-semibold text-lit">{next.gain}</span>
            </span>
          )}
        </span>
        <span aria-hidden className="flex gap-2 max-lg:hidden">
          <Days player={p} early={odds.kind === "early"} size={14} named />
        </span>
        <OddsFigure odds={odds} />
        <NextManCell next={next} under={odds.kind === "none"} />
        <span aria-hidden className="text-right text-[17px] font-semibold text-lit max-lg:hidden">
          {next.kind === "number" && next.gain}
        </span>
      </button>
      {children && (
        <div id={detail} role="group" aria-labelledby={`${detail}-row`}>
          {children}
        </div>
      )}
    </li>
  );
}

/** His last practices. Before the first, three dark lamps: they are still to come. */
function Days({ player, early, size, named = false }: { player: InjuredPlayer; early: boolean; size: number; named?: boolean }) {
  const days = practiceDays(player).slice(-DAYS);
  if (days.length === 0 && !early) return null;
  if (days.length === 0) {
    return Array.from({ length: DAYS }, (_, i) => (
      <span key={i} className={named ? "grid w-[26px] justify-items-center" : ""}>
        <PracticeLamp practice="later" size={size} />
      </span>
    ));
  }
  return days.map(({ day, practice }, i) => (
    <span key={i} className={named ? "grid w-[26px] justify-items-center gap-[5px] text-[12.5px] leading-[14px] text-mute" : ""}>
      <PracticeLamp practice={practice} size={size} />
      {named && day}
    </span>
  ));
}

function OddsFigure({ odds }: { odds: Odds }) {
  if (odds.kind === "chance" || odds.kind === "out") {
    return (
      <span aria-hidden className="text-right text-[21px] font-semibold whitespace-nowrap">
        {odds.kind === "out" ? "Out" : `${odds.percent}%`}
      </span>
    );
  }
  return (
    <span aria-hidden className="flex justify-end text-[14.5px] leading-[18px] whitespace-nowrap text-mute">
      {odds.kind === "early" ? "Too early" : "No odds"}
    </span>
  );
}

function NextManCell({ next, under }: { next: NextMan; under: boolean }) {
  const [name, line] =
    next.kind === "number" ? [next.name, <NumberLine key="line" next={next} />]
    : next.kind === "named" ? [next.name, next.line]
    : under ? [null, `Usually under ${MIN_USUAL}`] : [null, "No clear backup"];
  return (
    <span aria-hidden className="min-w-0 pl-2.5 max-lg:hidden">
      {name && <span className="block truncate text-[16px] leading-[21px]">{name}</span>}
      <span className="block truncate text-[14px] leading-[19px] text-mute">{line}</span>
    </span>
  );
}

/** "5.6 to 9.2 if he sits, also hurt", without its middle where the column is too narrow for all of it. */
function NumberLine({ next }: { next: Extract<NextMan, { kind: "number" }> }) {
  return (
    <>
      {next.line}
      {next.whenHeSits && <span className="max-[89.99rem]:hidden"> if he sits</span>}
      {next.hurt && ", also hurt"}
    </>
  );
}
