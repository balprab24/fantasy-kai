"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useMemo, useOptimistic, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { ApiError } from "@/lib/api";
import { clearBoardReturn, readBoardReturn } from "@/lib/boardReturn";
import { boardSequenceSnapshot, neighbours, parseBoardSequence, type SequenceEntry } from "@/lib/boardSequence";
import { oddsOf } from "@/lib/injuries";
import { ageOn, pickSeason } from "@/lib/player";
import { parseTab, quietWeeks, seasonLamps, type PlayerTab } from "@/lib/playerView";
import { profileLabel, profileSentence } from "@/lib/profiles";
import {
  useCareer, useCareers, useGamelog, useInjuryWeek, useOverallRank, usePlayer, usePlayerProjection, useSelectedProfile, useTeamsByWeek,
} from "@/lib/queries";
import { FIRST_SEASON, LAST_REGULAR_WEEK, currentSeason } from "@/lib/season";
import type { CareerSeason, GamelogWeek, PlayerProjection } from "@/lib/types";
import { mayNotPlay, ruledOut } from "@/lib/weekChanges";
import { rememberProfile } from "@/lib/weekProfile";
import { BUTTON_ICON } from "../ui/buttons";
import { Icon } from "../ui/Icon";
import { ScoringLink } from "../ui/ScoringLink";
import { SeasonSelect } from "../ui/SeasonSelect";
import { Section } from "../ui/Section";
import { Segmented } from "../ui/Segmented";
import { Skeleton, StatusMessage } from "../ui/StatusMessage";
import { TabPanel, Tabs } from "../ui/Tabs";
import { HisSeason } from "./HisSeason";
import { PerformanceChart } from "./PerformanceChart";
import { PlayerHead } from "./PlayerHead";
import { CareerError, CareerTable, GameLog, HeatLegend, TableSkeleton, type CareerMode } from "./PlayerTables";
import { ScoringCompare } from "./ScoringCompare";
import { WhyPoints } from "./WhyPoints";
import { IfHeSits, InHisPlace, Reports, WillHePlay } from "./WillHePlay";

const RANKED = ["QB", "RB", "WR", "TE"];

/** Why there is no number for him this week. A week that isn't out says nothing about him. */
const NO_NUMBER: Partial<Record<PlayerProjection["state"], string>> = {
  BYE: "His team has the week off.",
  NO_HISTORY: "He has no games for us to project him from yet.",
  NOT_ROSTERED: "He isn’t on a team, so he has no number this week.",
  UNAVAILABLE: "This week’s numbers aren’t out yet.",
  NO_UPCOMING_WEEK: "There are no games left to project this season.",
};

/** This week, in two columns from lg: his number, and whether he plays. */
const COLUMNS =
  "mt-[18px] grid grid-cols-[minmax(0,1fr)] gap-x-[clamp(40px,6vw,88px)] md:mt-16 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lap:mt-4 lap:gap-x-10";

/** The sequence only changes when the board writes it, before this view mounts. */
const noSubscription = () => () => {};

function int(raw: string | null): number | null {
  return raw !== null && /^[1-9][0-9]{0,9}$/.test(raw) ? Number(raw) : null;
}

/**
 * A player: what he should score this week and why, whether he plays, and how his season has gone.
 * Under that is everything else we have on him, a tab at a time -- the game log, his games charted,
 * his career, and the same season under every ruleset.
 *
 * Two shapes, one component. `page` is `/players/[id]` opened directly -- a
 * shared link, a refresh -- with a way back to the board. `overlay` is the same
 * URL opened from a list (an intercepted route, `PlayerOverlay`), shown over
 * the list without leaving it, with the previous and next player on the
 * board one step away.
 *
 * This week is always the week being played. `?season=` is about his season and the tabs, so a link
 * from an old season's board opens on that season with this week still at the top.
 *
 * Requests: the player; his line for the week and the week's injuries, and the line of the man in for
 * him once he is ruled out; the career under the chosen ruleset; the season's game log; the board's
 * first page for his overall rank (shared with the board's cache); the schedule of each week he has no
 * game in, to tell a bye from a game he missed; and, only once the Scoring tab is open, the career
 * under every other ruleset. Season, scoring and tab live in the URL, replaced rather than pushed: a refresh or a shared link opens the same view,
 * and back goes to wherever you came from rather than through every season you tried. In the overlay
 * the writes go through `router.replace` with `scroll: false`: after a bare `replaceState` there,
 * Next scrolled the view back to its top (measured). On a page they go to history directly, because
 * a router navigation to this URL is intercepted (see `write`).
 */
export function PlayerWorkspace({
  playerId,
  variant = "page",
  onClose,
}: {
  playerId: number;
  variant?: "page" | "overlay";
  onClose?: () => void;
}) {
  // What the URL says, or is about to say: a write shows at once, and gives
  // way to the real URL when the router has caught up.
  const liveParams = useSearchParams();
  const [query, showQuery] = useOptimistic(liveParams.toString());
  const params = useMemo(() => new URLSearchParams(query), [query]);
  const [, startTransition] = useTransition();
  const pathname = usePathname();
  const router = useRouter();
  const now = currentSeason();
  const tabsId = useId();

  const requestedSeason = int(params.get("season"));
  const validSeason =
    requestedSeason !== null && requestedSeason >= FIRST_SEASON && requestedSeason <= now
      ? requestedSeason
      : null;
  const tab = parseTab(params.get("tab"));
  const { profiles, profileId } = useSelectedProfile(int(params.get("profileId")));

  const player = usePlayer(playerId);
  const career = useCareer(playerId, profileId);
  const seasons = career.data?.seasons ?? [];
  const regular = seasons.map((s) => s.season);
  // Every season with a game, so one reached only in January still has a
  // switch -- its log shows the playoff games, its line says "no regular season".
  const played = career.data?.seasonsPlayed ?? regular;
  const season = career.data
    ? pickSeason(validSeason, regular.length ? regular : played, now)
    : validSeason;
  const gamelog = useGamelog(playerId, profileId, season);

  const position = player.data?.position ?? "";
  const ranked = RANKED.includes(position);
  const projection = usePlayerProjection(playerId, profileId, ranked);
  const injuries = useInjuryWeek(profileId, ranked && profileId !== null);
  const hurt = injuries.data?.players.find((p) => p.player.id === playerId) ?? null;
  const row = projection.data?.projection ?? null;
  // His line can still be last week's, and then so are its game and his status in it.
  const current = projection.data?.state === "PROJECTED" ? row : null;
  // Ruled out, he has no "if he plays": the page leads with the man who is in for him.
  const out = ruledOut(current, hurt ?? undefined);
  const inHisPlace = usePlayerProjection(hurt?.nextMan?.player.id ?? 0, profileId, out !== null);
  const overall = useOverallRank(playerId, profileId, season, ranked && !!player.data);
  const allProfiles = profiles.data ?? [];
  // The same season under every ruleset: fetched once the Scoring tab is open, not for every player.
  const careers = useCareers(
    playerId,
    allProfiles.map((p) => p.id),
    tab === "scoring" && ranked,
  );
  const [today] = useState(() => new Date());
  const [careerMode, setCareerMode] = useState<CareerMode>("total");

  const selected = seasons.find((s) => s.season === season) ?? null;
  const profile = profiles.data?.find((p) => p.id === profileId);
  const scoringLabel = profile ? profileLabel(profile) : "…";
  const careerStale = career.isPlaceholderData;

  // The board's order when this player was opened, for previous and next.
  // sessionStorage does not exist on the server, so the server's answer is
  // "none" and the browser's is read after hydration, without a mismatch.
  const rawSequence = useSyncExternalStore(noSubscription, boardSequenceSnapshot, () => null);
  const sequence = useMemo(() => parseBoardSequence(rawSequence), [rawSequence]);
  // Only while the view is on the board's own rules: "next on the board" means
  // the board the member left, and once the season or scoring here differs
  // from it, that order no longer describes what is on screen.
  const onBoardRules =
    sequence !== null && sequence.search === `?season=${season ?? ""}&profileId=${profileId ?? ""}`;
  const { previous, next } = onBoardRules ? neighbours(sequence, playerId) : { previous: null, next: null };

  // Leaving the site from here (another origin, a closed tab, a reload) means
  // the board is no longer the page before this one, so its "come back to me"
  // note is dropped. In-app navigation never fires pagehide.
  useEffect(() => {
    window.addEventListener("pagehide", clearBoardReturn);
    return () => window.removeEventListener("pagehide", clearBoardReturn);
  }, []);

  // Merged into the newest write, not this render's: two quick changes (a
  // section link, then a ruleset) must not undo each other while the first is
  // still on its way.
  const latest = useRef<string | null>(null);
  const committed = liveParams.toString();
  useEffect(() => {
    if (latest.current === committed) latest.current = null;
  }, [committed]);
  const write = (change: Record<string, string | null>) => {
    const now = latest.current ?? committed;
    const nextParams = new URLSearchParams(now);
    for (const [key, value] of Object.entries(change)) {
      if (value === null) nextParams.delete(key);
      else nextParams.set(key, value);
    }
    const next = nextParams.toString();
    // Next takes a replace with the same URL for a refresh and builds the board under the overlay
    // again, so the row that opened him is gone and focus has nowhere to return to (measured).
    if (next === now) return;
    latest.current = next;
    const url = `${pathname}${next ? `?${next}` : ""}`;
    startTransition(() => {
      showQuery(next);
      // On a page, a soft navigation to /players/[id] is caught by the
      // overlay's intercepting route, and a second copy of the player opened
      // over the page (measured: a section link or a ruleset change on a
      // shared link). Only the query changes, so on a page it is written to
      // history directly -- Next syncs useSearchParams from it, and nothing
      // navigates for the overlay to catch. The state must be null: Next
      // skips its sync for a state carrying its own tree, and the view would
      // keep the old query (measured).
      if (variant === "page") window.history.replaceState(null, "", url);
      else router.replace(url, { scroll: false });
    });
  };
  const setTab = (t: PlayerTab) => write({ tab: t });

  // A link that names a tab opens scrolled to it, once the season above it is in and nothing more
  // will push it down.
  const tabsRef = useRef<HTMLDivElement>(null);
  const opened = useRef(false);
  const ready = !!career.data && (season === null || !!gamelog.data) && (!ranked || !(projection.isLoading || injuries.isLoading || inHisPlace.isLoading));
  useEffect(() => {
    if (opened.current || !ready) return;
    opened.current = true;
    if (tab !== "overview") tabsRef.current?.scrollIntoView({ block: "start" });
  }, [ready, tab]);

  // Previous and next keep the view's own rules and tab: stepping through the
  // board is for comparing players under the same scoring.
  const step = (to: SequenceEntry) => {
    const q = new URLSearchParams();
    if (season !== null) q.set("season", String(season));
    if (profileId !== null) q.set("profileId", String(profileId));
    if (tab !== "overview") q.set("tab", tab);
    const url = `/players/${to.playerId}?${q}`;
    // A page loads the next player as a page: a soft navigation from here
    // would be intercepted and open him as an overlay over this one.
    if (variant === "page") window.location.replace(url);
    else router.replace(url, { scroll: false });
  };

  const chrome = (
    <ViewBar
      variant={variant}
      season={validSeason}
      profileId={profileId}
      now={now}
      onClose={onClose}
      previous={previous}
      next={next}
      onStep={step}
    />
  );

  if (player.error || playerId <= 0) {
    const missing = playerId <= 0 || (player.error instanceof ApiError && player.error.status === 404);
    return (
      <Frame variant={variant}>
        {chrome}
        <div className="mt-6 lap:mt-4">
          <StatusMessage
            tone={missing ? "info" : "error"}
            title={missing ? "No player with that id." : "The player could not be loaded."}
            action={missing ? undefined : { label: "Try again", onClick: () => void player.refetch() }}
          >
            {missing
              ? "The link may be out of date. Every player on the board links to their own page."
              : player.error instanceof ApiError
                ? player.error.message
                : "The API did not answer. Check that it is running."}
          </StatusMessage>
        </div>
      </Frame>
    );
  }

  // Without the profile list no ruleset resolves, and every scored panel would
  // wait on a request that is never sent. Say so, with a way out.
  if (profiles.error) {
    return (
      <Frame variant={variant}>
        {chrome}
        <div className="mt-6 lap:mt-4">
          <StatusMessage
            tone="error"
            title="The scoring rulesets could not be loaded."
            action={{ label: "Try again", onClick: () => void profiles.refetch() }}
          >
            {profiles.error instanceof ApiError
              ? profiles.error.message
              : "The API did not answer. Check that it is running."}
          </StatusMessage>
        </div>
      </Frame>
    );
  }

  const unsettled = mayNotPlay(current, hurt ?? undefined);
  const odds = out ?? (hurt && unsettled ? oddsOf(hurt) : null);
  const weekLoading = ranked && (projection.isLoading || injuries.isLoading || profileId === null);
  const noNumber = projection.data && !row ? NO_NUMBER[projection.data.state] : undefined;

  // The season being played runs to the week before this one, even for someone who hasn't played lately,
  // as long as he is still where he last played. Any other season stops at his last game.
  const lastTeam = gamelog.data?.weeks.filter((w) => w.seasonType === "REG").sort((a, b) => b.week - a.week)[0]?.team;
  const thisWeek = injuries.data?.season === season ? injuries.data.week : null;
  const through = thisWeek !== null && lastTeam !== undefined && lastTeam === player.data?.team ? Math.min(thisWeek - 1, LAST_REGULAR_WEEK) : null;

  const age = ageOn(player.data?.birthDate ?? null, today);
  const onProfile = (id: number) => {
    rememberProfile(id);
    write({ profileId: String(id) });
  };
  const onSeason = (s: number) => write({ season: String(s) });
  const scoring = (
    <>
      {profile && `${profileSentence(profile)} `}
      <ScoringLink profiles={profiles.data} profileId={profileId} onProfile={onProfile} />
    </>
  );
  const tabs = [
    { key: "log" as const, label: "Game log" },
    ...(ranked ? [{ key: "performance" as const, label: "Performance" }] : []),
    { key: "career" as const, label: "Career" },
    ...(ranked ? [{ key: "scoring" as const, label: "Scoring" }] : []),
  ];
  const shownTab = tabs.some((t) => t.key === tab) ? tab : "log";

  return (
    <Frame variant={variant}>
      {chrome}

      {player.data ? (
        <PlayerHead player={player.data} game={current ?? hurt} rosteredPct={hurt?.rosteredPct ?? null} odds={odds} />
      ) : (
        <Skeleton className="mt-3 h-[88px] md:mt-0 md:h-[112px] lap:h-12" />
      )}

      {!ranked && player.data && (
        <p className="mt-6 max-w-[44em] text-soft lap:mt-3">
          We score quarterbacks, running backs, wide receivers and tight ends. His numbers are here as recorded,
          without points or places.
        </p>
      )}

      {weekLoading ? (
        <Skeleton className="mt-8 h-[340px] md:mt-16 lap:mt-4 lap:h-[230px]" />
      ) : ranked && out && (row || hurt) ? (
        <div className={COLUMNS}>
          <InHisPlace hurt={hurt} next={inHisPlace.data} listed={injuries.data} loading={inHisPlace.isLoading} stale={inHisPlace.isPlaceholderData}>
            {scoring}
          </InHisPlace>
          <div className="mt-11 lg:mt-0 lap:max-lg:mt-6">
            <WillHePlay hurt={hurt} row={current} listed={injuries.data} out={out.words} />
          </div>
        </div>
      ) : ranked && (row || hurt) ? (
        <div className={`${COLUMNS} lg:grid-rows-[auto_1fr]`}>
          <div className="lg:col-start-2 lg:row-start-1">
            <WillHePlay hurt={hurt} row={current} listed={injuries.data} out={null} />
          </div>
          <div className="mt-11 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:mt-0 lap:max-lg:mt-6">
            {row ? (
              <WhyPoints
                row={row}
                counted={projection.data?.signalsAsOf != null}
                total={current && (unsettled || current.starter) ? "If he plays" : `Week ${row.week}`}
                stale={projection.isPlaceholderData}
              >
                {projection.data?.state === "STALE" && `These are his Week ${row.week} points. This week’s aren’t out yet. `}
                {scoring}
              </WhyPoints>
            ) : (
              <p className="text-soft">{noNumber ?? "His number for this week didn’t load."}</p>
            )}
          </div>
          {hurt && unsettled && (
            <div className="mt-8 lg:col-start-2 lg:row-start-2 lg:mt-[26px] lg:border-t lg:border-line lg:pt-[22px] lap:mt-3.5 lap:pt-3">
              <IfHeSits player={hurt} />
            </div>
          )}
        </div>
      ) : (
        ranked && (
          <p className="mt-6 max-w-[44em] text-soft lap:mt-3">
            {noNumber ?? "This week’s number didn’t load."} {scoring}
          </p>
        )
      )}

      <div className="mt-12 grid grid-cols-[minmax(0,1fr)] gap-11 md:mt-[76px] md:gap-[72px] lap:mt-6 lap:gap-6">
        {ranked && (
          <Section
            title={season === null || season === now ? "His season" : `His ${season} season`}
            note={selected && "Points each week, and his share of the snaps"}
            action={played.length > 1 && season !== null && <SeasonSelect value={season} options={played} onChange={onSeason} />}
          >
            {career.error && !career.data ? (
              <CareerError error={career.error} onRetry={() => void career.refetch()} />
            ) : !career.data ? (
              <Skeleton className="mt-[18px] h-[230px] lap:mt-2.5 lap:h-[150px]" />
            ) : selected ? (
              <Season
                line={selected}
                log={gamelog.isPlaceholderData ? undefined : gamelog.data?.weeks}
                through={through}
                position={position}
                overall={overall}
                stale={careerStale}
              />
            ) : (
              <p className="py-5 lap:py-3 text-soft">
                {season === null ? "No regular-season games on record." : `No regular-season games in ${season}.`}
              </p>
            )}
          </Section>
        )}

        {hurt && <Reports player={hurt} />}

        <section aria-labelledby="numbers" ref={tabsRef} className="min-w-0 scroll-mt-5">
          <div className="flex flex-wrap items-center justify-between gap-x-7 border-b border-line">
            <h2 id="numbers" className="sr-only">
              All his numbers
            </h2>
            <Tabs id={tabsId} label="All his numbers" items={tabs} value={shownTab} onChange={setTab} />
            {/* A position we don't score has no season above to choose one in. */}
            {!ranked && played.length > 1 && season !== null && <SeasonSelect value={season} options={played} onChange={onSeason} />}
          </div>
          <TabPanel tabsId={tabsId} tab={shownTab} className="focus-visible:-outline-offset-2">
            {shownTab === "log" ? (
              <>
                <p className="pt-4 lap:pt-2 type-small text-soft">{season === null ? "" : `${season}, every game, playoffs included.`}</p>
                {ranked && <HeatLegend position={position} per="game" />}
                <GameLog
                  position={position}
                  scored={ranked}
                  // No season to show once the career is back means no games at all:
                  // an empty log, not a skeleton waiting on a request never sent.
                  weeks={season === null && career.data ? [] : gamelog.data?.weeks}
                  loading={gamelog.isLoading}
                  error={gamelog.error}
                  onRetry={() => void gamelog.refetch()}
                  season={selected}
                  stale={gamelog.isPlaceholderData}
                />
              </>
            ) : career.error && shownTab !== "scoring" ? (
              <CareerError error={career.error} onRetry={() => void career.refetch()} />
            ) : shownTab === "performance" ? (
              career.data ? (
                <PerformanceChart
                  key={`${playerId}-${profileId}`}
                  seasons={seasons}
                  position={position}
                  scoringLabel={scoringLabel}
                  stale={careerStale}
                />
              ) : (
                <Skeleton className="mt-5 h-[380px] lap:mt-3 lap:h-[270px]" />
              )
            ) : shownTab === "career" ? (
              !career.data ? (
                <TableSkeleton rows={4} />
              ) : seasons.length === 0 ? (
                <p className="py-5 lap:py-3 text-soft">No regular-season games on record.</p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-x-7 gap-y-3 pt-4 lap:pt-2">
                    <p className="type-small text-soft">
                      {age !== null && `He is ${age}. `}Regular season, newest first.
                    </p>
                    <Segmented
                      legend="Career figures"
                      options={[
                        { value: "game", label: "Per game" },
                        { value: "total", label: "Totals" },
                      ]}
                      value={careerMode}
                      onChange={(v) => setCareerMode(v as CareerMode)}
                    />
                  </div>
                  {ranked && <HeatLegend position={position} per="season" />}
                  <CareerTable
                    position={position}
                    scored={ranked}
                    seasons={seasons}
                    selected={season}
                    onSelect={onSeason}
                    stale={careerStale}
                    mode={careerMode}
                  />
                </>
              )
            ) : season !== null ? (
              <div className="pt-6 lap:pt-3">
                <ScoringCompare
                  season={season}
                  position={position}
                  scored={allProfiles.map((p, i) => ({
                    profile: p,
                    data: careers[i]?.data,
                    loading: careers[i]?.isLoading ?? true,
                    error: !!careers[i]?.error,
                  }))}
                  selectedId={profileId}
                  onSelect={onProfile}
                />
              </div>
            ) : (
              <p className="py-5 lap:py-3 text-soft">No regular-season games on record.</p>
            )}
          </TabPanel>
        </section>
      </div>
    </Frame>
  );
}

/** His season with every week in it: the ones he has no game in are looked up in that week's schedule. */
function Season({
  line,
  log,
  through,
  ...rest
}: {
  line: CareerSeason;
  log: readonly GamelogWeek[] | undefined;
  through: number | null;
} & Pick<Parameters<typeof HisSeason>[0], "position" | "overall" | "stale">) {
  const teams = useTeamsByWeek(line.season, quietWeeks(line, through));
  return <HisSeason line={line} weeks={seasonLamps(line, log ?? [], teams, through)} {...rest} />;
}

/** A quiet way back, tall enough for a thumb, its mark in line with the page's edge. */
const BACK = "-ml-1 inline-flex h-11 items-center gap-1.5 pr-3 text-[16px] lap:h-press lap:text-note text-soft hover:transition-colors hover:text-lit";

/** The page's own width, in both shapes: the overlay is a page over the page. Clipped for the bulb, whose glow is wider than a phone. */
function Frame({ variant, children }: { variant: "page" | "overlay"; children: React.ReactNode }) {
  return <div className={variant === "page" ? "page-width overflow-x-clip md:pt-4 lap:pt-1.5" : "page-width overflow-x-clip pt-1.5 pb-14 md:pt-3 lap:pt-1.5 lap:pb-8"}>{children}</div>;
}

/**
 * The bar above his name: back to the board (a page) or close (the overlay),
 * and the previous and next player on the board, named, when the view was
 * opened from it.
 */
function ViewBar({
  variant,
  season,
  profileId,
  now,
  onClose,
  previous,
  next,
  onStep,
}: {
  variant: "page" | "overlay";
  season: number | null;
  profileId: number | null;
  now: number;
  onClose?: () => void;
  previous: SequenceEntry | null;
  next: SequenceEntry | null;
  onStep: (to: SequenceEntry) => void;
}) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-3 lap:min-h-control">
      {variant === "overlay" ? (
        // The overlay opens over the board, the week and a team alike, so it names none of them.
        <button type="button" onClick={onClose} className={BACK}>
          <Icon name="chevronLeft" size={18} />
          Back
        </button>
      ) : (
        <BackToBoard season={season} profileId={profileId} now={now} />
      )}
      <div className="flex items-center gap-1">
        {(previous || next) && (
          <nav aria-label="Players on the board" className="flex items-center gap-1">
            <StepButton dir="previous" to={previous} onStep={onStep} />
            <StepButton dir="next" to={next} onStep={onStep} />
          </nav>
        )}
        {variant === "overlay" && (
          <button type="button" onClick={onClose} className={`${BUTTON_ICON} max-md:hidden`}>
            <Icon name="close" />
            <span className="sr-only">Close player view</span>
          </button>
        )}
      </div>
    </div>
  );
}

function StepButton({
  dir,
  to,
  onStep,
}: {
  dir: "previous" | "next";
  to: SequenceEntry | null;
  onStep: (to: SequenceEntry) => void;
}) {
  const label = to ? `${dir === "previous" ? "Previous" : "Next"} on the board: ${to.name}, ranked ${to.rank}` : `No ${dir} player`;
  return (
    <button
      type="button"
      disabled={!to}
      onClick={() => to && onStep(to)}
      aria-label={label}
      title={label}
      className="inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-control px-2 text-[15px] lap:h-press lap:min-w-press lap:text-note text-soft hover:transition-colors hover:text-lit disabled:pointer-events-none disabled:opacity-40"
    >
      {dir === "previous" && <Icon name="chevronLeft" size={18} />}
      {to && (
        <span className="hidden max-w-[12rem] truncate md:inline">
          <span className="mr-1.5 text-mute">{to.rank}</span>
          {to.name}
        </span>
      )}
      {dir === "next" && <Icon name="chevronRight" size={18} />}
    </button>
  );
}

/**
 * Back to the board. When the board is the page this one was opened from --
 * it noted itself on the way out -- this is the browser's back, so the board
 * comes back exactly as it was left. Otherwise (a shared link, a new tab) it
 * is a plain link under this scoring: to an older season's board, or to this
 * week's.
 */
function BackToBoard({
  season,
  profileId,
  now,
}: {
  season: number | null;
  profileId: number | null;
  now: number;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const search = new URLSearchParams();
  if (season !== null && season !== now) search.set("season", String(season));
  if (profileId !== null) search.set("profileId", String(profileId));
  const query = search.toString();
  const href = `/rankings${query ? `?${query}` : ""}`;

  return (
    <Link
      href={href}
      onClick={(e) => {
        const saved = readBoardReturn();
        if (saved && saved.player === pathname && window.history.length > 1) {
          e.preventDefault();
          router.back();
        }
      }}
      className={BACK}
    >
      <Icon name="chevronLeft" size={18} />
      Rankings
    </Link>
  );
}
