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
  /** Digits only, or null. Nothing draws it: the product shows no photos (owner decision 2026-12-24). */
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
  /** An https URL (the API guarantees the scheme) or null. Nothing draws it either: no logos. */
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

/** An ESPN league before it is imported: nothing of it is stored yet. */
export interface LeaguePreview {
  externalLeagueId: string;
  name: string;
  season: number;
  numTeams: number;
  /** The member's own copy, when they already imported it. */
  importedLeagueId: number | null;
  teams: { externalTeamId: string; name: string; wins: number; losses: number; ties: number }[];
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
  /** From a file the member saved: only another file updates it, and a sync is a 409. */
  fromFile: boolean;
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

// ---- A league's four pages: `LeaguePageDtos` in the API -------------------------------------------

/** What a team does in a week. OUT: the playoffs go on without it. NOT_LOADED: we have none of that week's games. */
export type LeagueDoing = "PLAYING" | "BYE" | "OUT" | "NO_GAME" | "NOT_LOADED";

export interface LeagueStage {
  phase: "NOT_STARTED" | "PLAYING" | "FINISHED";
  /** The week being played; null unless PLAYING. */
  week: number | null;
  /** The league's last, its final included. */
  lastWeek: number;
  /** What "points a week" is over. Empty unless PLAYING. */
  weeks: number[];
  /** The member's own team. Null without one, and unless PLAYING. */
  mine: LeagueDoing | null;
  playoffs: boolean;
  /** Starting spots that are in nobody's total: "K", "D/ST", "LB". */
  notCounted: string[];
}

/** Why a player has nothing this week. The last two say why he has no numbers at all. */
export type Away = "BYE" | "OUT" | "RESERVE" | "NO_TEAM" | "BACKUP" | "NO_PROJECTION" | "NOT_MODELED";

export interface LeaguePlayer {
  /** Ours, and below zero for a team's defense. */
  id: number;
  /** Null for a defense, which has no page. */
  playerId: number | null;
  name: string;
  position: string;
  team: string | null;
  opponent: string | null;
  home: boolean | null;
  kickoff: string | null;
  started: boolean;
  /** The number Rankings has. */
  thisWeek: number | null;
  /** The one Injuries has. */
  usual: number | null;
  /** A week over the weeks that are left; the season's once it is over. */
  points: number | null;
  /** By `points`, at his position in the NFL. */
  rank: number | null;
  status: string;
  away: Away | null;
  /** Who starts instead of a backup quarterback. */
  instead: string | null;
}

export interface LeagueTeamLine {
  rank: number;
  externalTeamId: string;
  name: string;
  managerName: string | null;
  mine: boolean;
  wins: number;
  losses: number;
  ties: number;
  points: number;
  parts: { position: string; points: number; rank: number }[];
  /** What kickers and defenses add; null when neither counts. */
  others: number | null;
  /** What the platform says it scored, and what was scored against it. */
  pointsFor: number | null;
  pointsAgainst: number | null;
  /** Won in a row, or lost when below zero. */
  streak: number | null;
  out: boolean;
  players: LeaguePlayer[];
}

export interface LeagueTable {
  stage: LeagueStage;
  teams: LeagueTeamLine[];
  bestFree: LeaguePlayer[];
  unmatched: number;
}

export interface MatchupSide {
  externalTeamId: string;
  name: string;
  wins: number;
  losses: number;
  ties: number;
  total: number;
  scored: number;
  toPlay: number;
  /** Starters whose games have begun and whose points we don't have yet. */
  waiting: number;
}

export interface MatchupStarter {
  /** Null for somebody the platform has there whom we couldn't match. */
  player: LeaguePlayer | null;
  /** Null for a man with no number, in a spot that isn't counted. */
  points: number | null;
  scored: boolean;
}

export interface LeagueMatchup {
  stage: LeagueStage;
  week: number | null;
  doing: LeagueDoing | null;
  consolation: boolean;
  /** The other week of a two-week round. Its points are in none of these. */
  otherWeek: number | null;
  mine: MatchupSide | null;
  theirs: MatchupSide | null;
  /** `counted` is false for a spot that is in nobody's total: who starts there is shown all the same. */
  rows: { slot: string; label: string; mine: MatchupStarter | null; theirs: MatchupStarter | null; counted: boolean }[];
  others: { one: MatchupSide; two: MatchupSide; title: boolean }[];
  /** `opponent` is null for a week off in the playoffs. */
  later: { week: number; opponent: string | null; playoffs: boolean; consolation: boolean }[];
  pointsUpdatedAt: string | null;
}

export interface LeagueRosterLine {
  slot: string | null;
  label: string | null;
  player: LeaguePlayer | null;
  points: number | null;
  scored: boolean;
  /** False for a starting spot that is in nobody's total. */
  counted: boolean;
  /** `player` is null because we couldn't match whoever the platform has there. */
  unknown: boolean;
  /** BENCHED: he is in the best lineup, and on the bench in the league. STARTED: the other way around. */
  differs: "BENCHED" | "STARTED" | null;
  lastThree: number | null;
  snapShare: number | null;
  /** The chance he plays, 0 to 1, for somebody on the injury list. */
  odds: number | null;
}

export interface LeagueMove {
  kind: "REPLACE" | "START" | "BACKUP" | "PICKUP";
  /** Who starts and won't, or may not, play; who to start; or who to pick up. */
  player: LeaguePlayer;
  /** Who to use, to sit or to drop. Null for nobody, or an open spot. */
  other: LeaguePlayer | null;
  odds: number | null;
  /** The week `points` is about. For a pickup, the first he can play for the member. */
  week: number;
  points: { before: number; after: number } | null;
}

export interface LeagueRoster {
  stage: LeagueStage;
  total: number;
  /** The lineup set in the league; null once the season is over. */
  setTotal: number | null;
  opponent: MatchupSide | null;
  lineup: LeagueRosterLine[];
  bench: LeagueRosterLine[];
  reserve: LeagueRosterLine[];
  next: LeagueMove[];
  unmatched: number;
  pointsUpdatedAt: string | null;
}

/** A spot of one week's lineup; `counted` and `unknown` as on `LeagueRosterLine`. */
export interface LeagueLineupLine {
  slot: string;
  label: string;
  player: LeaguePlayer | null;
  points: number | null;
  scored: boolean;
  counted: boolean;
  unknown: boolean;
  added: boolean;
}

/** What Roster has beside a player's points, for one who is free. */
export interface LeagueLately {
  lastThree: number | null;
  snapShare: number | null;
}

export interface LeagueFreePlayer extends LeagueLately {
  player: LeaguePlayer;
  week: number | null;
  points: number | null;
}

export interface LeagueWaivers {
  stage: LeagueStage;
  /** The one the lineup is for: the first the member can still change and everybody being tried can play in. */
  week: number | null;
  /** That week's, with the moves being tried. */
  total: number;
  before: number;
  moves: { add: LeaguePlayer; drop: LeaguePlayer | null }[];
  lineup: LeagueLineupLine[];
  /** `week` is the first he can still play for the member, and `points` that week's lineup without him and with him. */
  best: ({ player: LeaguePlayer; drop: LeaguePlayer | null; week: number; points: { before: number; after: number } } & LeagueLately)[];
  positions: string[];
  /** The first week he can still play for the member and what he should score in it: both null with none left. */
  free: LeagueFreePlayer[];
  openSpot: boolean;
  unmatched: number;
  /** Free players left out, because one of them could be somebody on a roster we couldn't match. */
  hidden: number;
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
  /**
   * Sleeper has him out and nothing official does: on the day of his game, or on any day for a quarterback it
   * lists first. That can be left over from last week, so he is ranked until his team is on this week's injury
   * report, and has no `rank` after. An older API doesn't send it.
   */
  outOnSleeper?: boolean;
  /**
   * What the line was worth before the week was counted. An API from before that sends neither it nor
   * the reasons, and then `points` is the usual figure. `usual`, every reason and `other` make `points`.
   */
  usual?: number;
  /** Empty when nothing about the week moved him, or when he has played too little for us to say. */
  reasons?: Reason[];
  /** What rounding each part to a hundredth left over. */
  other?: number;
  /** For a quarterback who isn't expected to start: the one who is. */
  starter?: { playerId: number; name: string } | null;
}

/** Why a reason could not be worked out: `WeekSignal.Skipped`. */
export type ReasonSkipped =
  | "NO_LINE" | "NO_FORECAST" | "ROOF_UNKNOWN" | "LAST_GAME_UNKNOWN" | "INJURIES_UNKNOWN" | "GAMES_UNKNOWN";

/**
 * How he is being used, from his past games, the newest counting most: `SignalInputs.Role`. A null is one that
 * doesn't count at his position (a quarterback has only `chancesRatio`), or that nobody knows.
 */
export interface RoleInputs {
  /** His share of the offense's snaps, 0 to 1. */
  snapShare: number | null;
  /** What a player at his position with his usual points has. A straight line, so it can pass 1. */
  typicalSnapShare: number | null;
  /** His share in his last two games, less the games before them: 0.17 is up 17 percentage points. */
  snapChange: number | null;
  /** What an average player would have scored with his chances, over what he usually scores: 1.1 is 10% more. */
  chancesRatio: number | null;
}

/**
 * One thing about the week that moved him, and what it was worth: `WeekSignal`. Either `points` or
 * `skipped` is set. `inputs` is what it was made from, and is null for one that was skipped.
 */
export type Reason = { points: number | null; skipped: ReasonSkipped | null } & (
  | { signal: "LINE"; inputs: { teamPoints: number; recentTeamPoints: number } | null }
  | { signal: "WEATHER"; inputs: { temp: number | null; wind: number | null; rainChance: number | null; issuedAt: string } | null }
  | { signal: "BACK"; inputs: { missedWeek: number; status: AvailabilityStatus } | null }
  | { signal: "TEAMMATE"; inputs: { playerId: number; name: string; position: string; status: AvailabilityStatus } | null }
  | { signal: "ROLE"; inputs: RoleInputs | null }
  /** Expected points added on each play of his, and what a player at his position with his usual points has. */
  | { signal: "EPA"; inputs: { perPlay: number; typical: number } | null }
);

/**
 * `GET /api/v1/players/{id}/projection`. `projection` comes with PROJECTED and STALE; every other state
 * is a reason there is none.
 */
export interface PlayerProjection {
  state: "PROJECTED" | "STALE" | "UNAVAILABLE" | "NO_UPCOMING_WEEK" | "BYE" | "NO_HISTORY" | "NOT_ROSTERED";
  source: ProjectionSource;
  /** As on the board. */
  signalsAsOf?: string | null;
  projection: ProjectionRow | null;
}

/**
 * Who the board left out, so no player disappears uncounted. `unavailable` and `backups` are always
 * known; the other three are null unless the board is READY, and a null must never be shown as 0 (D6.7).
 */
export interface ProjectionExcluded {
  /** Out, on a reserve list or off the roster, and anybody but a quarterback who only Sleeper has out. */
  unavailable: number;
  /** Quarterbacks who aren't expected to start, hurt or not. One who is Out is in `unavailable`. */
  backups: number;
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
  /**
   * When the week was last counted: every signal in `Reason`. Null until it has been, and then every line
   * is the player's usual one.
   */
  signalsAsOf: string | null;
  excluded: ProjectionExcluded;
  page: Page<ProjectionRow>;
}

// ---- Games: `GET /api/v1/games` (GameController) ------------------------------------------------

export interface GameSide {
  /** nflverse's abbreviation. */
  team: string;
  /** The points the betting line expects of them, unrounded; null until there is a line. */
  expected: number | null;
  /** The final score; null until it is played. */
  score: number | null;
  /**
   * The healthy one highest on Sleeper's depth chart before the game; null when the chart does not
   * say. He may have no projection: a first start has no games to project from.
   */
  quarterback: { playerId: number; name: string } | null;
  /**
   * The team's regular one, healthy again with no game status, while the chart still has `quarterback`
   * above him: either could play. Null for nobody, which is nearly always. Missing from the landing
   * page's saved games.
   */
  returningQuarterback?: { playerId: number; name: string } | null;
}

export interface GameForecast {
  /** Fahrenheit, mph and percent, each null when weather.gov did not give it. */
  temp: number | null;
  wind: number | null;
  rainChance: number | null;
  shortText: string | null;
  issuedAt: string;
}

export interface Game {
  id: number;
  /** ISO-8601 instant in UTC; null when the schedule has no time yet. */
  kickoff: string | null;
  away: GameSide;
  home: GameSide;
  /** Points the home team is favoured by; negative when the visitors are. */
  spreadLine: number | null;
  totalLine: number | null;
  /** Null for a game abroad, whatever stadium it is filed under. */
  stadium: { id: string; name: string } | null;
  abroad: boolean;
  /** RETRACTABLE is a roof that moves and is not known open or closed yet. */
  roof: "OUTDOORS" | "INDOORS" | "RETRACTABLE" | null;
  /** Only for a game that is outdoors: no other game's weather counts. */
  forecast: GameForecast | null;
}

export interface GameWeek {
  season: number;
  /** Null when the season has no week left to play. */
  week: number | null;
  games: Game[];
}

// ---- Injuries: `GET /api/v1/injuries` (InjuryController) ---------------------------------------

/** What a team or a reserve list has said of him. */
export type InjuryStatus = "RESERVE" | "OUT" | "DOUBTFUL" | "QUESTIONABLE" | "CLEARED";

/**
 * What his odds rest on, or why he has none: a status, his last practice (PRACTICE), no practice
 * reported yet (NO_PRACTICE), or too few usual points for us to give any (LOW_USUAL).
 */
export type InjuryReason = InjuryStatus | "PRACTICE" | "NO_PRACTICE" | "LOW_USUAL";

/** One report, by the day we read it. It can still show the practice of the day before. */
export interface PracticeReading {
  /** "2026-12-24". */
  seenOn: string;
  injury: string | null;
  practice: "FULL" | "LIMITED" | "NONE" | null;
  status: string | null;
}

export interface PracticeOdds {
  /** 0 to 1. */
  odds: number;
  cases: number;
}

export interface InjuredPlayer {
  player: { id: number; name: string; position: string; team: string };
  /** Percent of Sleeper's leagues. Null is that Sleeper did not list him, never 0. */
  rosteredPct: number | null;
  opponent: string;
  home: boolean;
  kickoff: string | null;
  injury: string | null;
  status: InjuryStatus | null;
  /** 0 to 1; null when it is too early to say, or we give him none. */
  odds: number | null;
  reason: InjuryReason;
  /** The reason in words, only for LOW_USUAL. */
  note: string | null;
  cases: number;
  /** Null once a status has settled it, and for LOW_USUAL. */
  afterPractice: { full: PracticeOdds; limited: PracticeOdds; none: PracticeOdds } | null;
  practice: PracticeReading[];
  /** Null in the playoffs. `points` is null for LOW_USUAL. */
  ifHePlays: { usual: number; points: number | null } | null;
  /** Null when his team's depth chart does not say, and for LOW_USUAL. */
  nextMan: {
    player: { id: number; name: string; position: string; team: string };
    rosteredPct: number | null;
    usual: number | null;
    /**
     * Null for every receiver and tight end, for anyone who has played too little, and behind a starter who is
     * on reserve with no practice on the report.
     */
    ifHeSits: number | null;
    /** He is on the report himself. */
    hurt: boolean;
  } | null;
  reportUrl: string;
  updatedAt: string;
  /** Set once his game has kicked off: the call no longer changes. */
  lockedAt: string | null;
}

export interface InjuryWeek {
  season: number;
  /** Null when the season has no week left to show. */
  week: number | null;
  /** Null is that no calls have been made for the week, never that nobody is hurt. */
  updatedAt: string | null;
  players: InjuredPlayer[];
}

// ---- Kickers and defenses: `GET /api/v1/streamers` (StreamerController) -------------------------

/** What moved a projection off the average one, in the order the API works them out. */
export type StreamerReason = "LINE" | "OPPONENT" | "PRESSURE" | "PACE" | "WEATHER" | "STARTERS_OUT" | "FORM";

/** What both have: a place, a game, points under the league that asked, and where the points came from. */
export interface StreamerPick {
  rank: number;
  /** nflverse's abbreviation. */
  team: string;
  /** `home` is false on a neutral field. `lockedAt` can be null for hours after a game has begun. */
  game: { opponent: string; home: boolean; kickoff: string | null; lockedAt: string | null };
  points: number;
  /** What an average one is projected for under the same scoring, and what each thing moved it by. */
  why: { average: number; moved: { reason: StreamerReason; points: number }[] };
  /** Its projected line, a stat at a time: "sacks", 2.8 of them. The allowed points are paid by a table and are not here. */
  parts: { stat: string; value: number; points: number }[];
  /** Whose he is in the league that was asked about. Null when he is free, and without a league. */
  owner: { team: string; mine: boolean } | null;
}

export interface DefensePick extends StreamerPick {
  /** What the betting line says the opponent scores; null while there is no line. */
  opponentPoints: number | null;
  sacksGivenUp: number;
  interceptionsThrown: number;
  /** Null from here down is not known, never 0. The share of the opponent's dropbacks, 0 to 1. */
  pressureAllowed: number | null;
  /** Seconds of clock between snaps. */
  opponentPace: number | null;
  ownPace: number | null;
  indoors: boolean | null;
  wind: number | null;
  temp: number | null;
  rainChance: number | null;
  startersOut: number | null;
  /** True, and in neither the points nor `why`. */
  notCounted: {
    /** The opponent's regular quarterback is listed Out or Doubtful, or is on a reserve list. False is that nobody has said so. */
    opponentBackupQuarterback: boolean | null;
  };
}

export interface KickerPick extends StreamerPick {
  playerId: number;
  name: string;
  /** Percent of Sleeper's leagues. Null is that Sleeper did not list him, never 0. */
  rosteredPct: number | null;
  /** What the betting line says his own team scores; null while there is no line. */
  teamPoints: number | null;
  /** True too for a roof that moves and that nobody has called yet. */
  indoors: boolean;
  wind: number | null;
  /** True, and in neither the points nor `why`. */
  notCounted: {
    /** Of his team's fourth downs at the other team's 37 or closer lately, the share it ran or passed on, 0 to 1. */
    goesForIt: number | null;
    /** What the league goes for in the same situations. */
    goesForItNormal: number | null;
    /** His last 100 games, nearest first, only the distances he has tried. Empty for a man who has tried none. */
    accuracy: KicksFrom[] | null;
  };
}

export interface KicksFrom {
  /** "0-19", "40-49", "60+". */
  distance: string;
  made: number;
  tries: number;
  /** The share kickers make from there, 0 to 1. */
  normal: number;
}

export interface StreamerWeek {
  season: number;
  /** Null when the season has no week left to show. */
  week: number | null;
  updatedAt: string | null;
  /** Null without a league: then the points are Sleeper's default scoring, and nobody has an owner. */
  league: {
    id: number;
    /** False when the league pays nothing for them, and the points are Sleeper's defaults. */
    ownDefenseScoring: boolean;
    ownKickerScoring: boolean;
    /** Roster spots we could not match to anybody. One may be a kicker who then looks free. */
    unmatched: number;
  } | null;
  defenses: DefensePick[];
  kickers: KickerPick[];
}
