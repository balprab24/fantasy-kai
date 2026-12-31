"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { About, AboutButton, AboutPart } from "@/components/ui/About";
import { LINK_QUIET } from "@/components/ui/buttons";
import { ListSkeleton } from "@/components/ui/ListTable";
import { PageBar } from "@/components/ui/PageBar";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { LIST_ALONE, LIST_AND_PANEL, LIST_PAGE, SidePanel, useWide } from "@/components/ui/SidePanel";
import { StatusMessage } from "@/components/ui/StatusMessage";
import { CHANCE_BANDS } from "@/lib/bands";
import {
  backupsToAdd, byDoubt, byWorth, groupByDay, injuriesSearch, isOut, matchupOf, oddsLabel, oddsOf, openPlayer,
  parseInjuriesParams, reportDays, splitOut, standIn, updatedWords, whoHas, type InjuriesState, type Show,
} from "@/lib/injuries";
import { ALL_CASES, MIN_USUAL } from "@/lib/injuryRates";
import { syncedAgo } from "@/lib/leagues";
import { profileLabel } from "@/lib/profiles";
import { useInjuryWeek, usePlayerProjection, useSelectedProfile, useWeekBoard } from "@/lib/queries";
import type { InjuredPlayer, InjuryWeek } from "@/lib/types";
import { useLate } from "@/lib/useLate";
import { useMyLeague } from "@/lib/useMyLeague";
import { settleNextMen } from "@/lib/weekChanges";
import { InjuryPanel, type HisWeek } from "./InjuryPanel";
import { InjuryTable, type InjuryGroup } from "./InjuryTable";

const words = (long: string, short: string) => (
  <>
    <span className="max-md:hidden">{long}</span>
    <span className="md:hidden">{short}</span>
  </>
);
const SHOWS = [
  { value: "everyone", label: "Who’s playing" },
  { value: "matchup", label: words("My matchup", "Matchup") },
  { value: "backups", label: words("Backups worth adding", "Backups") },
];

/** Who the API lists (`InjuryCallJob`), so an empty list never says more than it knows. */
const WHO = `This lists hurt players who usually score ${MIN_USUAL} or more points in Half PPR, and anyone else on at least half of Sleeper’s teams.`;
const CASES = `Odds come from ${ALL_CASES.toLocaleString("en-US")} cases since 2015.`;

/** How long the arrow keys wait before the address follows them: Safari allows 100 writes in 10 seconds. */
const WRITE_MS = 250;

/**
 * Injuries: who is hurt, the odds each one plays, and who gets his work (docs/kai/prompts.md, prompt
 * 6). The filter, the open player and the league live in the URL, so a refresh or a shared link
 * opens on the same view. Nothing on this page opens the player overlay, so the address is written
 * with `history.replaceState`; it is written only when it changes (docs/development.md).
 */
export function InjuriesWorkspace() {
  const params = useSearchParams();
  const pathname = usePathname();
  const state = parseInjuriesParams(new URLSearchParams(params.toString()));
  const write = (change: Partial<InjuriesState>) => {
    // Onto the address itself: what this render read off it can be one press behind.
    const now = parseInjuriesParams(new URLSearchParams(window.location.search));
    const search = injuriesSearch({ ...now, ...change });
    if (search !== window.location.search) window.history.replaceState(null, "", pathname + search);
  };

  const { profiles, profileId } = useSelectedProfile(null);
  const week = useInjuryWeek(profileId, profiles.data !== undefined || profiles.isError);
  const data = week.data;
  const ruleset = profiles.data?.find((p) => p.id === profileId);

  return (
    <div className={LIST_PAGE}>
      <PageBar title="Injuries">
        <Segmented legend="Show" options={SHOWS} value={state.show} onChange={(show) => write({ show: show as Show })} />
        <AboutButton />
        <p className="min-w-0 flex-1 text-[15px] leading-5 text-soft lap:text-note">
          {CASES} {data?.updatedAt && `Updated ${updatedWords(data.updatedAt)}.`}
        </p>
      </PageBar>
      {data ? (
        <>
          <Week data={data} state={state} write={write} profileId={profileId} />
          <About title="About Injuries">
            <p>{WHO}</p>
            <p>
              Practice is by the day we read the report, and rest days aren&rsquo;t counted. Points use {ruleset ? profileLabel(ruleset) : "Half PPR"}. Times are
              Eastern.
            </p>
            <AboutPart>
              <p>
                A chance to play is bright green from {CHANCE_BANDS[0]}%, green from {CHANCE_BANDS[1]}%, amber from {CHANCE_BANDS[2]}% and red under that.
              </p>
            </AboutPart>
          </About>
        </>
      ) : week.isError ? (
        <StatusMessage tone="error" title="The injuries didn’t load." action={{ label: "Try again", onClick: () => void week.refetch() }}>
          Check your connection, then try again.
        </StatusMessage>
      ) : (
        <Loading />
      )}
    </div>
  );
}

const Loading = () => (
  <div className={LIST_AND_PANEL}>
    <ListSkeleton />
  </div>
);

/** The loaded week under the chosen filter: whom to list, or why there is nobody. */
function Week({ data, state, write, profileId }: {
  data: InjuryWeek;
  state: InjuriesState;
  write: (change: Partial<InjuriesState>) => void;
  profileId: number | null;
}) {
  // Whose player is whose, on every list. The first one is whole without it.
  const my = useMyLeague(data.season, state.league);
  // A backup whose starter is out already has a number for the week, and it is the board's: the one Rankings has.
  const board = useWeekBoard(profileId, null);

  if (data.week === null) return <StatusMessage tone="info" title="Injuries return with next season’s schedule." />;
  if (data.updatedAt === null) {
    return (
      <StatusMessage tone="info" title="No odds yet this week.">
        They are worked out after each injury report we read. The first of the week usually comes on Wednesday.
      </StatusMessage>
    );
  }

  const { show } = state;
  const { current, league } = my;
  const matchup = league && matchupOf(league, data.week);
  const rows = board.data?.season === data.season && board.data.rowsWeek === data.week ? board.data.rows : null;
  const picker = show !== "everyone" && my.choices.length > 1 && (
    <Select label="League" value={current?.id} onChange={(e) => write({ league: Number(e.target.value) })} className="max-w-60">
      {my.choices.map((l) => (
        <option key={l.id} value={l.id}>
          {l.name}
        </option>
      ))}
    </Select>
  );
  let list: readonly InjuredPlayer[] = rows ? settleNextMen(data.players, rows) : data.players;
  let note: string | null = null;
  let empty = "Nobody is hurt this week.";

  // The page's own data is here; the league behind the filter may still be coming, or may not come.
  if (show !== "everyone" && my.pending) return <Loading />;
  if (show === "matchup") {
    const nobody = (title: string, children: ReactNode) => (
      <>
        {picker && <div className="mb-4">{picker}</div>}
        <StatusMessage tone="info" title={title}>
          {children}
        </StatusMessage>
      </>
    );
    if (my.failed) {
      return (
        <>
          {picker && <div className="mb-4">{picker}</div>}
          <StatusMessage tone="error" title="Your league didn’t load." action={{ label: "Try again", onClick: my.retry }}>
            The injuries are here under Who’s playing.
          </StatusMessage>
        </>
      );
    }
    if (my.unavailable) return nobody("League import is coming to your account shortly.", null);
    if (!current || !matchup) {
      return nobody(
        "Which players are yours?",
        <>
          Connect your league on{" "}
          <Link href="/teams" className={`text-text ${LINK_QUIET}`}>
            My Teams
          </Link>{" "}
          and this shows only your roster and the one you are up against.
        </>,
      );
    }
    if (matchup.team === null) {
      return nobody(
        `We can’t tell which team is yours in ${current.name}.`,
        <>
          <Link href={`/teams/${current.id}`} className={`text-text ${LINK_QUIET}`}>
            Open the league
          </Link>{" "}
          to see what came in with it.
        </>,
      );
    }
    // Yours, theirs, and somebody whose job would go to one of yours.
    list = list.filter((p) => matchup.sideOf(p.player.id) !== null || (p.nextMan !== null && matchup.sideOf(p.nextMan.player.id) === "mine"));
    note = `${matchup.team} ${matchup.opponent ? `against ${matchup.opponent}` : `has no opponent in Week ${data.week}`}. Rosters synced ${syncedAgo(league.syncedAt)}.`;
    empty = matchup.opponent ? "Nobody is hurt on either team." : "Nobody is hurt on your team.";
  } else if (show === "backups") {
    if (board.isLoading) return <Loading />;
    // Without the board they have no number, rather than the injury list's, which is another one.
    list = byWorth(backupsToAdd(rows ? list : settleNextMen(list, []), league));
    const order = "best to add today first: what he gains, times the chance the starter sits";
    note = league
      ? `Backups nobody has in ${league.name}, ${order}. Rosters synced ${syncedAgo(league.syncedAt)}.`
      : `Backups on fewer than half of Sleeper’s teams, ${order}.${my.failed ? " Your own league didn’t load." : my.unavailable ? "" : " Connect your league to see who is free in it."}`;
    if (rows === null) note += " This week’s numbers didn’t load, so a backup whose starter is already out isn’t here.";
    empty = "No backup to add this week.";
  }

  const { listed, out } = show === "backups" ? { listed: list, out: [] } : splitOut(list);
  const groups: InjuryGroup[] =
    show === "backups"
      ? [{ title: null, note: "", players: listed }]
      : groupByDay(byDoubt(listed)).map((g) => ({ title: g.title, note: `${count(g.players)}. ${oddsLabel(g.players)}`, players: g.players }));
  if (out.length > 0) groups.push({ title: "Already out", note: `${count(out)}. Ruled out, or on injured reserve`, players: out });

  return (
    <>
      {note && (
        <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-3 lap:mb-2 lap:gap-y-2">
          <p className="text-[15px] leading-5 text-soft lap:text-note">{note}</p>
          {picker}
        </div>
      )}
      {list.length === 0 ? (
        <StatusMessage tone="info" title={empty}>
          {WHO}
        </StatusMessage>
      ) : (
        <Players
          groups={groups}
          chosen={state.player}
          week={data.week}
          profileId={profileId}
          whose={(id) => matchup?.sideOf(id) ?? null}
          standIn={(p) => standIn(p, league, rows)}
          nextIs={(p) => (league && p.nextMan ? whoHas(league, p.nextMan.player.id) : null)}
          write={write}
        />
      )}
    </>
  );
}

const count = (players: readonly InjuredPlayer[]) => `${players.length} ${players.length === 1 ? "player" : "players"}`;

function Players({ groups, chosen, week, profileId, whose, standIn, nextIs, write }: {
  groups: readonly InjuryGroup[];
  chosen: InjuriesState["player"];
  week: number;
  profileId: number | null;
  whose: (playerId: number) => "mine" | "theirs" | null;
  standIn: (p: InjuredPlayer) => string | null;
  nextIs: (p: InjuredPlayer) => string | null;
  write: (change: Partial<InjuriesState>) => void;
}) {
  const wide = useWide();
  const players = groups.flatMap((g) => g.players);

  // Who the arrow keys are on, until the address has caught up with them.
  const [ahead, setAhead] = useState<number | null>(null);
  // And where there is no room for the panel, who they are on or who was pressed last: neither opens the sheet.
  const [marked, setMarked] = useState<number | null>(null);
  if (ahead !== null && ahead === chosen) setAhead(null);
  const late = useRef<ReturnType<typeof setTimeout> | null>(null);
  const forget = () => {
    if (late.current) clearTimeout(late.current);
    late.current = null;
  };
  useEffect(() => forget, []);
  const choose = (player: number | "none") => {
    forget();
    setAhead(null);
    write({ player });
  };
  const move = (player: number) => {
    forget();
    setAhead(player);
    late.current = setTimeout(() => write({ player }), WRITE_MS);
  };

  const at = ahead ?? chosen;
  // Beside the list somebody is always open. The sheet covers the page, so it is only up for a player who was pressed,
  // or whose address this is.
  const open = wide ? openPlayer(players, at === "none" ? null : at) : (players.find((p) => p.player.id === at) ?? null);
  const hisWeek = useHisWeek(open, week, profileId);
  const odds = open && oddsOf(open);
  return (
    <div className={open || !wide ? LIST_AND_PANEL : LIST_ALONE}>
      <InjuryTable
        label="Hurt players"
        caption="Who is hurt, the chance each one plays, and who gets his work."
        groups={groups}
        days={reportDays(players)}
        whose={whose}
        selected={open?.player.id ?? (wide ? null : marked)}
        onSelect={wide ? move : setMarked}
        onPress={(player) => {
          setMarked(player);
          choose(player);
        }}
      />
      {open && (
        <SidePanel label={`About ${open.player.name}`} wide={wide} open onClose={() => choose("none")}>
          <InjuryPanel player={open} week={hisWeek} mine={whose(open.player.id) === "mine"} standIn={standIn(open)} nextIs={nextIs(open)} />
        </SidePanel>
      )}
      {wide && open && (
        // The panel is off to the side of the row that was pressed: say in a few words that it changed.
        <p aria-live="polite" className="sr-only">
          {open.player.name}: {odds?.kind === "chance" ? `${odds.percent}% ${odds.words}` : odds?.words}
        </p>
      )}
    </div>
  );
}

/** The open player's line for this week. A ruled out one has no use for it. */
function useHisWeek(open: InjuredPlayer | null, week: number, profileId: number | null): HisWeek {
  const id = open !== null && open.ifHePlays !== null && !isOut(open) ? open.player.id : 0;
  const asked = useLate(id, WRITE_MS);
  const answer = usePlayerProjection(asked, profileId, asked > 0);
  if (id === 0) return null;
  if (asked !== id || answer.isLoading || answer.isPlaceholderData) return "loading";
  const row = answer.data?.projection;
  return row?.week === week ? row : null;
}

/** What the route shows before the browser reads the URL (the page's Suspense boundary). */
export function InjuriesFallback() {
  return (
    <div className={LIST_PAGE}>
      <PageBar title="Injuries">
        <p className="text-[15px] leading-5 text-soft lap:text-note">{CASES}</p>
      </PageBar>
      <Loading />
    </div>
  );
}
