/**
 * Mirrors the Java records in `com.fantasykai.api`. Kept hand-written rather
 * than generated: the API is small, and a generator would be a build step
 * nobody runs. If these drift, `npm run build` will not notice -- the contract
 * tests are on the backend side.
 */

export type Position = "QB" | "RB" | "WR" | "TE";
export type Scope = "season" | "per_game" | "last4";

/** `PageResponse<T>` -- note it is `total`/`page`, not Spring Data's envelope. */
export interface Page<T> {
  content: T[];
  page: number;
  size: number;
  total: number;
  totalPages: number;
}

export interface RankingRow {
  rank: number;
  playerId: number;
  name: string;
  position: Position;
  team: string | null;
  gamesPlayed: number;
  points: number;
  pointsPerGame: number;
  /** Digits only, or null. The one input a headshot needs (`lib/headshot.ts`). */
  espnId: string | null;
}

/** BoardController.Row: ranks and recent metrics over the full eligible population. */
export interface MemberBoardRow extends RankingRow {
  posRank: number | null;
  ppgPosRank: number | null;
  recentPpg: number | null;
  form: number | null;
  recentWeeks: { week: number; points: number | null }[];
  /** Null only while the production API has not deployed the board route. */
  dataThrough: number | null;
  usage: Usage | null;
}

export interface PlayerSummary {
  id: number;
  name: string;
  position: string;
  team: string | null;
  status: string | null;
}

export interface PlayerDetail extends PlayerSummary {
  gsisId: string | null;
  espnId: string | null;
  /** ISO `YYYY-MM-DD`; null where nflverse has none. */
  birthDate: string | null;
  /** The current team's full name; null for a free agent. */
  teamName: string | null;
  /** An https URL (the API guarantees the scheme) or null. */
  teamLogo: string | null;
}

/** The 13 `StatKey` columns, keyed exactly as the API spells them. */
export type StatKey =
  | "pass_yd" | "pass_td" | "pass_int" | "pass_2pt"
  | "rush_yd" | "rush_td" | "rush_2pt"
  | "rec" | "rec_yd" | "rec_td" | "rec_2pt"
  | "fum_lost" | "ret_td";

/** Volume -- how often a player got the ball. Never scored, so never a `StatKey`. */
export interface Usage {
  passAtt: number;
  passCmp: number;
  rushAtt: number;
  targets: number;
}

/**
 * nflverse's `game_type`: `REG`, or the playoff round -- `WC`, `DIV`, `CON`,
 * `SB`. Never "POST" (measured, 2026-09-28), so test for `REG`, not for a
 * postseason value.
 */
export type SeasonType = string;

export interface GamelogWeek {
  season: number;
  week: number;
  seasonType: SeasonType;
  /** The player's team that week. */
  team: string;
  opponent: string | null;
  /** Designated home side; null when the data cannot say. */
  home: boolean | null;
  snapPct: number | null;
  usage: Usage;
  stats: Record<StatKey, number>;
  points: number;
}

export interface GamelogResponse {
  playerId: number;
  name: string;
  position: string;
  profileId: number;
  season: number;
  gamesPlayed: number;
  totalPoints: number;
  weeks: GamelogWeek[];
}

/** One regular-season game inside a career season. */
export interface CareerWeek {
  week: number;
  opponent: string | null;
  home: boolean | null;
  points: number;
  /** Place among every player at his position that week; ties share. */
  posRank: number | null;
}

/**
 * One regular season, scored under one profile. The same three numbers the
 * board shows for this player and season -- points, per game, games -- and the
 * positional rank the board derives on a season board.
 */
export interface CareerSeason {
  season: number;
  teams: string[];
  age: number | null;
  gamesPlayed: number;
  points: number;
  pointsPerGame: number;
  posRank: number | null;
  stats: Record<StatKey, number>;
  usage: Usage;
  weeks: CareerWeek[];
}

export interface CareerResponse {
  playerId: number;
  profileId: number;
  /** Regular seasons, newest first. */
  seasons: CareerSeason[];
  /** Every season with any game, playoffs included, newest first -- a superset of `seasons`. */
  seasonsPlayed: number[];
}

export interface ScoringProfile {
  id: number;
  name: string;
  preset: boolean;
}

export interface TokenResponse {
  accessToken: string;
  tokenType: string;
  expiresInSeconds: number;
}

/** RFC 7807. The API returns `problem+json` for every error path. */
export interface Problem {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
}

/** `LeagueDtos` in the API (league plan S1). */
export type UnmodeledGroup = "OFFENSE" | "KICKING" | "TEAM_DEFENSE" | "DEFENSIVE_PLAYERS" | "ROSTER";

export interface UnmodeledItem {
  key: string;
  label: string;
  value: number | null;
  group: UnmodeledGroup;
}

export interface DiscoveredLeague {
  externalLeagueId: string;
  name: string;
  season: number;
  numTeams: number;
  /** The member's own copy, when they already imported it. */
  importedLeagueId: number | null;
}

export interface Discovery {
  externalUserId: string;
  displayName: string;
  leagues: DiscoveredLeague[];
}

export interface LeagueSummary {
  id: number;
  platform: string;
  externalLeagueId: string;
  season: number;
  name: string;
  numTeams: number;
  myTeamName: string | null;
  syncedAt: string;
}

export interface RosterSpot {
  externalPlayerId: string;
  /** A RosterSlot name for a starter, or BENCH, IR, TAXI or UNMODELED. */
  slot: string;
  kind: "PLAYER" | "TEAM_DEFENSE" | "UNMATCHED";
  playerId: number | null;
  name: string | null;
  position: string | null;
  team: string | null;
  espnId: string | null;
}

export interface LeagueTeam {
  externalTeamId: string;
  name: string;
  managerName: string | null;
  wins: number;
  losses: number;
  ties: number;
  mine: boolean;
  roster: RosterSpot[];
}

export interface LeagueWeek {
  week: number;
  opponentExternalTeamId: string;
  opponentName: string | null;
}

export interface League {
  id: number;
  platform: string;
  externalLeagueId: string;
  season: number;
  name: string;
  numTeams: number;
  leagueType: "REDRAFT" | "KEEPER" | "DYNASTY" | "UNKNOWN";
  scoringProfileId: number | null;
  scoringNote: string | null;
  approximations: string[];
  rosterSlots: Record<string, number>;
  unmodeled: UnmodeledItem[];
  playoffTeams: number | null;
  playoffWeekStart: number | null;
  tradeDeadline: number | null;
  myTeamExternalId: string | null;
  syncedAt: string;
  teams: LeagueTeam[];
  schedule: LeagueWeek[];
  unmatched: number;
}

/** `TeamNeeds.View` in the API (league plan S2). Points rounded once, by the server. */
export interface SlotNeed {
  slot: string;
  label: string;
  /** False for IDP slots, and for K and D/ST until their first projections: listed, never scored. */
  modeled: boolean;
  mine: number | null;
  median: number | null;
  diff: number | null;
  /** Null for a defense, which has a name and no player page. */
  starterPlayerId: number | null;
  starterName: string | null;
}

export interface PlayerOutlook {
  externalPlayerId: string;
  playerId: number | null;
  status: "PROJECTED" | "NO_PROJECTION" | "NOT_MODELED";
  availability: string;
  /** Mean over the remaining weeks, byes and absences counted as 0. */
  perWeek: number | null;
  perGame: number | null;
  /** `parts` is empty for a kicker or a defense, whose line changes every week. */
  weeks: { week: number; points: number }[];
  parts: { stat: string; value: number; rate: number; points: number }[];
  bonusPoints: number | null;
}

export interface TeamNeedsView {
  season: number;
  weeks: number[];
  myTeamExternalId: string | null;
  slots: SlotNeed[];
  players: PlayerOutlook[];
  noProjection: number;
}

// ---- Weekly projections: `GET /api/v1/projections` (ProjectionController) ----------------------

/**
 * `ProjectionBoard.state`. READY; STALE (the rows are for an earlier week than the one being
 * played, or every game of theirs is at least 48 hours old); UNAVAILABLE (a week to project and
 * nothing stored for it); NO_UPCOMING_WEEK (the schedule has none left; no rows are served).
 */
export type ProjectionBoardState = "READY" | "STALE" | "UNAVAILABLE" | "NO_UPCOMING_WEEK";

/** `AvailabilityStatus`. The board ranks every status but OUT, RESERVE and NOT_ON_ROSTER. */
export type AvailabilityStatus =
  | "AVAILABLE"
  | "QUESTIONABLE"
  | "DOUBTFUL"
  | "OUT"
  | "RESERVE"
  | "NOT_ON_ROSTER"
  | "UNKNOWN";

export interface SeasonWeek {
  season: number;
  week: number;
}

/** `projections.Availability`: what decided a player's status, every source nullable. */
export interface Availability {
  week: SeasonWeek;
  status: AvailabilityStatus;
  rosterStatus: string | null;
  rosterDetail: string | null;
  rosterWeek: number | null;
  teamId: number | null;
  reportStatus: string | null;
  rosterAsOf: string | null;
  reportAsOf: string | null;
}

/** One measurement behind a typical-error figure: a season, or some of its weeks ("1-4"). */
export interface ErrorMeasurement {
  season: number;
  weeks: string | null;
  mae: number;
  n: number | null;
}

/**
 * IF_HE_PLAYS is "about 5.5 if he plays"; BEFORE_KICKOFF counts every player who then sat as a
 * zero (docs/projections-slice-6-plan.md D6.1). Both are PPR figures.
 */
export interface ErrorFigure {
  kind: "IF_HE_PLAYS" | "BEFORE_KICKOFF";
  value: number;
  population: string;
  measured: ErrorMeasurement[];
}

/** `ProjectionSource`: the method, in a member's words, and how far off it has been. */
export interface ProjectionSource {
  id: string;
  label: string;
  summary: string;
  typicalError: { metric: string; figures: ErrorFigure[] };
}

/**
 * Projected volume: fractional expectations (12.5 carries), never scored. Its own type on purpose:
 * the season board's `Usage` requires `passCmp` and holds whole counts.
 */
export interface ProjectionUsage {
  passAtt: number;
  rushAtt: number;
  targets: number;
}

/** `ExplainedScore.Part`: one stat as value x rate = points, unrounded. */
export interface ScorePart {
  stat: string;
  value: number;
  rate: number;
  points: number;
}

/** `ExplainedScore.BonusLine`. On a projection a bonus is all-or-nothing at the line's mean. */
export interface BonusLine {
  stat: string;
  gte: number;
  value: number;
  points: number;
  triggered: boolean;
}

/**
 * `ProjectionRow`: a projected line, scored under the member's ruleset. `rank` follows the
 * unrounded total, so two rows that both read 10.0 can differ by a place: never infer a tie from
 * equal points. `rank` and `positionRank` are null for a line the board does not rank.
 */
export interface ProjectionRow {
  playerId: number;
  name: string;
  position: Position;
  team: string;
  opponent: string;
  home: boolean;
  /** ISO-8601 instant in UTC; null when the schedule has no time yet. */
  kickoff: string | null;
  locked: boolean;
  points: number;
  gamesUsed: number;
  history: "LIMITED" | "ESTABLISHED";
  availability: Availability;
  espnId: string | null;
  generatedAt: string;
  parts: ScorePart[];
  bonuses: BonusLine[];
  season: number;
  week: number;
  rank: number | null;
  positionRank: number | null;
  usage: ProjectionUsage;
}

/**
 * Who the board left out, so no player disappears uncounted. `unavailable` is always known; the
 * other three are null unless the board is READY, and a null must never be shown as 0 (D6.7).
 */
export interface ProjectionExcluded {
  unavailable: number;
  noHistory: number | null;
  bye: number | null;
  notProjected: number | null;
}

/** `ProjectionBoard`: the week's ranked rows (one page) and what the rows alone cannot say. */
export interface ProjectionBoard {
  state: ProjectionBoardState;
  season: number | null;
  week: number | null;
  rowsWeek: number | null;
  source: ProjectionSource;
  dataThrough: SeasonWeek | null;
  generatedAt: string | null;
  availabilityAsOf: string | null;
  excluded: ProjectionExcluded;
  page: Page<ProjectionRow>;
}
