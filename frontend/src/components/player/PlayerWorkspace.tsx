"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useMemo, useOptimistic, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { ApiError } from "@/lib/api";
import { clearBoardReturn, readBoardReturn } from "@/lib/boardReturn";
import { boardSequenceSnapshot, neighbours, parseBoardSequence, type SequenceEntry } from "@/lib/boardSequence";
import { lastName, pickSeason } from "@/lib/player";
import { parseTab, seasonLamps, type PlayerTab } from "@/lib/playerView";
import { positionHue, positionPlural } from "@/lib/positions";
import { profileLabel } from "@/lib/profiles";
import { useCareer, useCareers, useGamelog, useOverallRank, usePlayer, useSelectedProfile } from "@/lib/queries";
import { FIRST_SEASON, currentSeason } from "@/lib/season";
import type { ScoringProfile } from "@/lib/types";
import { BUTTON_ICON } from "../ui/buttons";
import { Icon } from "../ui/Icon";
import { SeasonSelect } from "../ui/SeasonSelect";
import { Section } from "../ui/Section";
import { Segmented } from "../ui/Segmented";
import { Select } from "../ui/Select";
import { Skeleton, StatusMessage } from "../ui/StatusMessage";
import { WeekLamps } from "../ui/WeekLamps";
import { PerformanceChart } from "./PerformanceChart";
import { PlayerHead, ScoringPanel, SeasonFigures, type SeasonAnswer } from "./PlayerOverview";
import { CareerError, CareerTable, GameLog, HeatLegend, TableSkeleton, type CareerMode } from "./PlayerTables";
import { ScoringCompare } from "./ScoringCompare";

const RANKED = ["QB", "RB", "WR", "TE"];

/** The pinned bar's height, and how far below it a section counts as the one being read. */
const BAR = 56;
const READING = 90;

/** The sequence only changes when the board writes it, before this view mounts. */
const noSubscription = () => () => {};

function int(raw: string | null): number | null {
  return raw !== null && /^[1-9][0-9]{0,9}$/.test(raw) ? Number(raw) : null;
}

/**
 * A player, as a fantasy asset: who he is, what his season is worth under your
 * scoring, how it went week by week, how every ruleset you can use prices the
 * same games, and every season before it.
 *
 * Two shapes, one component. `page` is `/players/[id]` opened directly -- a
 * shared link, a refresh -- with a way back to the board. `overlay` is the same
 * URL opened from the board (an intercepted route, `PlayerOverlay`), shown over
 * the board without leaving it, with the previous and next player on the
 * board one step away.
 *
 * One column, top to bottom. His name and the season's points lead; under them
 * a bar of section links that stays at the top of the screen and follows the
 * scroll. Then his season -- four numbers, the panel with the two choices
 * behind every number on the page (ruleset and season), a lamp for each week
 * -- and the evidence: the game log, his games charted, his career, and the
 * same season under every ruleset. Once his name has scrolled away the bar
 * carries it, and once the panel has, the bar carries its two choices too.
 *
 * Requests: the player (a primary-key read); the career under the chosen
 * ruleset (feeds the season, the chart and the career); the season's game
 * log; the board's first page for his overall rank (shared with the board's
 * cache); and, only once the Scoring panel is near the screen, the career
 * under every other ruleset. Season, scoring and section live in the URL,
 * replaced rather than pushed: a refresh or a shared link opens the same view,
 * and back goes to wherever you came from rather than through every season
 * you tried. In the overlay the writes go through `router.replace` with
 * `scroll: false`: after a bare `replaceState` there, Next scrolled the view
 * back to its top (measured: a section link clicked halfway down landed at 2px
 * instead of on the career). On a page they go to history directly, because a
 * router navigation to this URL is intercepted (see `write`).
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
  const sectionsId = useId();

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
  const overall = useOverallRank(playerId, profileId, season, ranked && !!player.data);
  const allProfiles = profiles.data ?? [];
  // The same season under every ruleset: fetched once the Scoring panel comes
  // near the screen (or the URL opens on it), not for every player opened.
  const [scoringNear, setScoringNear] = useState(tab === "scoring");
  const careers = useCareers(
    playerId,
    allProfiles.map((p) => p.id),
    scoringNear && ranked,
  );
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
  const setTab = (t: PlayerTab) => write({ tab: t === "overview" ? null : t });

  // The section links follow the scroll: the current section is the last one
  // whose top has passed just under the pinned bar. The same pass notes when
  // his name and the panel have scrolled away (the bar then carries them) and
  // when the Scoring section is near (its requests go out then). Measured on the
  // overlay's own scroll, or the window's on a page.
  const viewRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<PlayerTab>(tab);
  const [pastName, setPastName] = useState(false);
  const [pastPanel, setPastPanel] = useState(false);
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const dialog = view.closest("dialog");
    const scroller: HTMLElement | Window = dialog ?? window;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const top = dialog ? dialog.getBoundingClientRect().top : 0;
      const height = dialog ? dialog.clientHeight : window.innerHeight;
      let current: PlayerTab = "overview";
      for (const key of ["log", "performance", "career", "scoring"] as const) {
        const el = document.getElementById(`${sectionsId}-${key}`);
        if (el && el.getBoundingClientRect().top <= top + READING) current = key;
      }
      setActive(current);
      const gone = (el: HTMLElement | null) => !!el && el.getBoundingClientRect().bottom < top + BAR;
      setPastName(gone(headRef.current));
      setPastPanel(gone(panelRef.current));
      const scoring = document.getElementById(`${sectionsId}-scoring`);
      if (scoring && scoring.getBoundingClientRect().top < top + height + 480) setScoringNear(true);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    scroller.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      scroller.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [sectionsId, career.data, gamelog.data]);

  // Straight there, never a glide: a scroll takes as long as the browser likes.
  const pick = (key: PlayerTab) => {
    setTab(key);
    if (key === "scoring") setScoringNear(true);
    if (key === "overview") (viewRef.current?.closest("dialog") ?? window).scrollTo({ top: 0 });
    else document.getElementById(`${sectionsId}-${key}`)?.scrollIntoView({ block: "start" });
  };

  // A link that names a section opens scrolled to it, once its parts have
  // something in them to scroll to.
  const opened = useRef(false);
  const ready = !!career.data && (season === null || !!gamelog.data);
  useEffect(() => {
    if (opened.current || !ready) return;
    opened.current = true;
    if (tab !== "overview") document.getElementById(`${sectionsId}-${tab}`)?.scrollIntoView({ block: "start" });
  }, [ready, tab, sectionsId]);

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
        <div className="mt-6">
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
        <div className="mt-6">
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

  const sections = [
    { key: "overview" as const, label: "Season" },
    { key: "log" as const, label: "Game log" },
    ...(ranked ? [{ key: "performance" as const, label: "Performance" }] : []),
    { key: "career" as const, label: "Career" },
    ...(ranked ? [{ key: "scoring" as const, label: "Scoring" }] : []),
  ];
  const answer: SeasonAnswer = {
    season,
    line: selected,
    loading: career.isLoading || (profileId === null && !career.data),
    failed: !!career.error && !career.data,
    stale: careerStale,
  };
  const onProfile = (id: number) => write({ profileId: String(id) });
  const onSeason = (s: number) => write({ season: String(s) });

  return (
    <Frame variant={variant}>
      {chrome}

      <div ref={viewRef}>
        <div ref={headRef}>
          {player.data ? (
            <PlayerHead player={player.data} answer={answer} scoringLabel={scoringLabel} scored={ranked} current={now} />
          ) : (
            <Skeleton className="mt-2 mb-6 h-[184px] md:mt-7 md:mb-9 md:h-[122px]" />
          )}
        </div>

        <SectionNav
          id={sectionsId}
          sections={sections}
          active={active}
          onPick={pick}
          name={pastName && player.data ? player.data.name : null}
          choices={
            pastPanel && profiles.data ? (
              <Choices
                profiles={profiles.data}
                profileId={profileId}
                onProfile={onProfile}
                seasons={played}
                season={season}
                onSeason={onSeason}
              />
            ) : null
          }
        />

        {!ranked && player.data && (
          <p className="mt-6 max-w-[44em] text-soft">
            We score quarterbacks, running backs, wide receivers and tight ends. His numbers are here as recorded,
            without points or places.
          </p>
        )}

        <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-12 md:mt-11 md:gap-16">
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-[clamp(40px,6vw,88px)] gap-y-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
            <SeasonFigures position={position} answer={answer} scored={ranked} overall={overall} />
            <div ref={panelRef}>
              <ScoringPanel
                profiles={profiles.data}
                profileId={profileId}
                onProfile={onProfile}
                seasons={played}
                season={season}
                onSeason={onSeason}
              />
            </div>
          </div>

          {ranked && selected && (
            <Section title="Week by week" note={`Points each week, and where they ranked among ${positionPlural(position)}`}>
              <div className={`pt-4 transition-opacity ${careerStale ? "opacity-60" : ""}`}>
                <WeekLamps
                  weeks={seasonLamps(selected, position)}
                  hue={positionHue(position)}
                  label={`Points by week, ${selected.season} regular season`}
                />
              </div>
            </Section>
          )}

          <div id={`${sectionsId}-log`} className="scroll-mt-20">
            <Section title="Game log" note={season === null ? undefined : `${season}, every game, playoffs included`}>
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
            </Section>
          </div>

          {ranked && (
            <div id={`${sectionsId}-performance`} className="scroll-mt-20">
              <Section title="Performance" note={`Fantasy points by game, ${scoringLabel}`}>
                {career.error ? (
                  <CareerError error={career.error} onRetry={() => void career.refetch()} />
                ) : !career.data ? (
                  <Skeleton className="mt-5 h-[380px]" />
                ) : (
                  <PerformanceChart
                    key={`${playerId}-${profileId}`}
                    seasons={seasons}
                    position={position}
                    scoringLabel={scoringLabel}
                    stale={careerStale}
                  />
                )}
              </Section>
            </div>
          )}

          <div id={`${sectionsId}-career`} className="scroll-mt-20">
            <Section
              title="Career"
              note="Regular season, newest first"
              action={
                <Segmented
                  legend="Career figures"
                  options={[
                    { value: "game", label: "Per game" },
                    { value: "total", label: "Totals" },
                  ]}
                  value={careerMode}
                  onChange={(v) => setCareerMode(v as CareerMode)}
                />
              }
            >
              {career.error ? (
                <CareerError error={career.error} onRetry={() => void career.refetch()} />
              ) : !career.data ? (
                <TableSkeleton rows={4} />
              ) : seasons.length === 0 ? (
                <p className="py-5 text-soft">No regular-season games on record.</p>
              ) : (
                <>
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
              )}
            </Section>
          </div>

          {ranked && season !== null && (
            <div id={`${sectionsId}-scoring`} className="scroll-mt-20">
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
          )}
        </div>
      </div>
    </Frame>
  );
}

/**
 * The bar of section links: links, not tabs -- everything is on the page, and
 * a link goes to its part and names it in the URL. It stays at the top of the
 * screen, and picks up what has scrolled away: his name, so a long scroll never
 * loses whose page it is, and on a wide screen the two choices from the panel.
 */
function SectionNav({
  id,
  sections,
  active,
  onPick,
  name,
  choices,
}: {
  id: string;
  sections: { key: PlayerTab; label: string }[];
  active: PlayerTab;
  onPick: (key: PlayerTab) => void;
  name: string | null;
  choices: React.ReactNode;
}) {
  return (
    <div className="sticky top-0 z-20 -mx-5 flex h-14 items-center gap-4 border-b border-bar bg-night px-5 md:mx-0 md:gap-7 md:px-0">
      {name && (
        <span title={name} className="max-w-[38%] shrink-0 truncate font-semibold md:max-w-[20rem]">
          <span className="md:hidden">{lastName(name)}</span>
          <span className="max-md:hidden">{name}</span>
        </span>
      )}
      <nav aria-label="Player sections" className="flex min-w-0 gap-5 self-stretch overflow-x-auto [scrollbar-width:none] max-md:-mr-5 max-md:pr-5 md:gap-7">
        {sections.map((sec) => {
          const current = sec.key === active;
          return (
            // No colour transition: the current one changes as the page scrolls, and nothing animates on a scroll.
            <a
              key={sec.key}
              href={sec.key === "overview" ? "#player-name" : `#${id}-${sec.key}`}
              aria-current={current ? "location" : undefined}
              onClick={(e) => {
                e.preventDefault();
                onPick(sec.key);
              }}
              className={`relative flex shrink-0 items-center text-[15.5px] whitespace-nowrap hover:text-lit focus-visible:-outline-offset-2 ${
                current ? "font-semibold" : "text-soft"
              }`}
            >
              {sec.label}
              {current && <span aria-hidden className="absolute bottom-1.5 left-1/2 h-[3px] w-[18px] -translate-x-1/2 rounded-full bg-lit" />}
            </a>
          );
        })}
      </nav>
      {choices}
    </div>
  );
}

/** The panel's two choices, at the size of the bar. */
function Choices({
  profiles,
  profileId,
  onProfile,
  seasons,
  season,
  onSeason,
}: {
  profiles: ScoringProfile[];
  profileId: number | null;
  onProfile: (id: number) => void;
  seasons: number[];
  season: number | null;
  onSeason: (season: number) => void;
}) {
  return (
    <div className="ml-auto flex shrink-0 gap-2.5 max-lg:hidden">
      <Select label="Scoring" className="w-44" value={profileId ?? ""} onChange={(e) => onProfile(Number(e.target.value))}>
        {profiles.map((p) => (
          <option key={p.id} value={p.id}>
            {profileLabel(p)}
          </option>
        ))}
      </Select>
      {season !== null && seasons.length > 0 && <SeasonSelect value={season} options={seasons} onChange={onSeason} />}
    </div>
  );
}

/** A quiet way back, tall enough for a thumb, its mark in line with the page's edge. */
const BACK = "-ml-1 inline-flex h-11 items-center gap-1.5 pr-3 text-[16px] text-soft hover:transition-colors hover:text-lit";

/** The page's own width, in both shapes: the overlay is a page over the page. */
function Frame({ variant, children }: { variant: "page" | "overlay"; children: React.ReactNode }) {
  return <div className={variant === "page" ? "page-width md:pt-4" : "page-width pt-1.5 pb-14 md:pt-3"}>{children}</div>;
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
    <div className="flex min-h-12 items-center justify-between gap-3">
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
      className="inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-control px-2 text-[15px] text-soft hover:transition-colors hover:text-lit disabled:pointer-events-none disabled:opacity-40"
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
 * is a plain link to the board for this season and scoring.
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
