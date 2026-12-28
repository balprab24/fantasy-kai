package com.fantasykai.leagues;

import com.fantasykai.ingest.IngestProperties;
import com.fantasykai.leagues.LeagueRepository.LeagueRow;
import com.fantasykai.leagues.LeagueRepository.RosterRow;
import com.fantasykai.leagues.LeagueRepository.TeamRow;
import com.fantasykai.leagues.RestOfSeason.Outlook;
import com.fantasykai.leagues.RestOfSeason.Projection;
import com.fantasykai.leagues.WeekPlayed.Game;
import com.fantasykai.projections.CurrentTargetWeek;
import com.fantasykai.projections.SeasonWeek;
import com.fantasykai.projections.TargetWeek;
import com.fantasykai.projections.TargetWeekResolver;
import com.fantasykai.scoring.ResolvedRuleset;
import com.fantasykai.scoring.ScoringProfiles;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** Reads a member's league and everybody's points under its rules. The one way to a {@link LeagueNow}. */
@Component
class LeagueLoader {

    /** The league, and the rules its points are under. */
    record Loaded(LeagueNow league, ResolvedRuleset rules, LeagueStreamerRules kdst) {}

    private final LeagueRepository leagues;
    private final RestOfSeason restOfSeason;
    private final RankedPlayers rankings;
    private final ScoringProfiles profiles;
    private final CurrentTargetWeek targets;
    private final TargetWeekResolver resolver;
    private final WeekPlayed played;
    private final JdbcTemplate jdbc;
    private final ObjectMapper json;
    private final Clock clock;

    LeagueLoader(LeagueRepository leagues, RestOfSeason restOfSeason, RankedPlayers rankings, ScoringProfiles profiles,
            CurrentTargetWeek targets, TargetWeekResolver resolver, WeekPlayed played, JdbcTemplate jdbc, ObjectMapper json, Clock clock) {
        this.leagues = leagues;
        this.restOfSeason = restOfSeason;
        this.rankings = rankings;
        this.profiles = profiles;
        this.targets = targets;
        this.resolver = resolver;
        this.played = played;
        this.jdbc = jdbc;
        this.json = json;
        this.clock = clock;
    }

    /**
     * @throws LeagueNotFoundException  when there is none, or it is somebody else's: the same answer
     * @throws LeagueNotScoredException when it has no ruleset: nothing is projected under a guessed one
     */
    Loaded load(long userId, long leagueId) {
        LeagueRow league = leagues.find(leagueId, userId)
                .orElseThrow(() -> new LeagueNotFoundException("No league with id " + leagueId + "."));
        if (league.scoringProfileId() == null) {
            throw new LeagueNotScoredException(league.scoringNote() != null ? league.scoringNote()
                    : "This league has no ruleset to project with. Sync it to rebuild one.");
        }
        // Through the ownership filter, like every profile read.
        ResolvedRuleset rules = profiles.byId(league.scoringProfileId(), userId);
        LeagueStreamerRules kdst = LeagueStreamerRules.of(json, league);
        List<TeamRow> teams = leagues.teams(leagueId, userId);
        Map<String, List<RosterRow>> rosters = new LinkedHashMap<>();
        // A team with nobody on it still fields empty spots worth nothing.
        teams.forEach(team -> rosters.put(team.externalTeamId(), new ArrayList<>()));
        leagues.roster(leagueId, userId)
                .forEach(spot -> rosters.computeIfAbsent(spot.externalTeamId(), id -> new ArrayList<>()).add(spot));
        List<Long> rostered = rosters.values().stream().flatMap(List::stream).map(RosterRow::candidate)
                .filter(id -> id != null).distinct().toList();

        Instant now = clock.instant();
        LeagueWeeks weeks = weeks(league, now);
        Projection projection = switch (weeks.phase()) {
            case NOT_STARTED -> new Projection(Map.of(), Set.of("K", TeamDefense.POSITION));
            case PLAYING -> restOfSeason.project(league.season(), weeks, rostered, rules, kdst, rankings.week(
                    new SeasonWeek(league.season(), weeks.week()), league.scoringProfileId(), userId));
            case FINISHED -> restOfSeason.scored(league.season(), rostered, kdst,
                    rankings.season(league.season(), league.scoringProfileId(), userId));
        };
        Map<Integer, Game> games = weeks.playing() ? played.games(league.season(), weeks.week()) : Map.of();

        Map<RosterSlot, Integer> slots = new EnumMap<>(RosterSlot.class);
        Map<RosterSlot, Integer> uncounted = new EnumMap<>(RosterSlot.class);
        slots(league.rosterSlots()).forEach((slot, count) -> {
            if (!slot.starts() || count <= 0) {
                return;
            }
            if (slot.eligible().stream().allMatch(position -> streams(position)
                    && !everyTeamHas(position, rosters.values(), projection))) {
                uncounted.put(slot, count);
            } else {
                slots.put(slot, count);
            }
        });
        List<String> notCounted = Stream.concat(uncounted.keySet().stream().map(LeagueNow.LABELS::get),
                unmodeledSlots(league).keySet().stream()).toList();
        return new Loaded(new LeagueNow(league, now, weeks, slots, uncounted, notCounted, teams, rosters,
                projection.players(), games, leagues.matchups(leagueId, userId), leagues.byes(leagueId, userId)),
                rules, kdst);
    }

    private static boolean streams(String position) {
        return "K".equals(position) || TeamDefense.POSITION.equals(position);
    }

    /**
     * Whether a position can be in every team's total. A team with none at all has an empty spot, which is worth
     * nothing. One whose only kicker has no number, or who could be the man we did not recognize, would be ranked low
     * for what we do not know.
     */
    private static boolean everyTeamHas(String position, Collection<List<RosterRow>> rosters, Projection projection) {
        if (projection.notProjected().contains(position)) {
            return false;
        }
        for (List<RosterRow> roster : rosters) {
            List<Outlook> his = roster.stream().filter(spot -> spot.candidate() != null)
                    .map(spot -> projection.players().get(spot.candidate()))
                    .filter(player -> player != null && position.equals(player.position())).toList();
            boolean known = his.stream().anyMatch(player -> player.status() == RestOfSeason.Status.PROJECTED);
            boolean unmatched = roster.stream().anyMatch(spot -> spot.candidate() == null && couldBe(position, spot));
            if (!known && (unmatched || !his.isEmpty())) {
                return false;
            }
        }
        return true;
    }

    /** Whether a spot we could match to nobody might hold a kicker, or a defense. Only a player's id is a number. */
    private static boolean couldBe(String position, RosterRow spot) {
        if (TeamDefense.POSITION.equals(position)) {
            return !spot.externalPlayerId().matches("\\d+");
        }
        return List.of("K", "BENCH", "IR", "TAXI").contains(spot.slot());
    }

    private LeagueWeeks weeks(LeagueRow league, Instant now) {
        int season = IngestProperties.seasonFor(IngestProperties.today(clock));
        int last = LeagueWeeks.last(league);
        if (league.season() < season) {
            return LeagueWeeks.finished(last);
        }
        // The kept answer is about one season at a time, so a league from another year may not push out Rankings' own.
        Optional<TargetWeek> target = league.season() > season ? resolver.resolve(league.season(), now)
                : targets.resolve(season, now);
        return target.map(week -> LeagueWeeks.at(week, last, now))
                .orElseGet(() -> hasBeenPlayed(league.season()) ? LeagueWeeks.finished(last) : LeagueWeeks.NOT_STARTED);
    }

    /** With no week left to play, a season with games is over and one without has no schedule yet. */
    private boolean hasBeenPlayed(int season) {
        return Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM games WHERE season = ? AND home_score IS NOT NULL)", Boolean.class, season));
    }

    Map<RosterSlot, Integer> slots(String text) {
        try {
            Map<String, Integer> raw = json.readValue(text, new TypeReference<LinkedHashMap<String, Integer>>() {});
            Map<RosterSlot, Integer> slots = new EnumMap<>(RosterSlot.class);
            raw.forEach((name, count) -> slots.put(RosterSlot.valueOf(name), count));
            return slots;
        } catch (JacksonException e) {
            throw new IllegalStateException("unreadable leagues.roster_slots", e);
        }
    }

    /** {@code leagues.unmodeled_scoring.slots}: lineup slots the league starts that we do not model. */
    Map<String, Integer> unmodeledSlots(LeagueRow league) {
        try {
            JsonNode slots = json.readTree(league.unmodeled()).path("slots");
            return slots.properties().stream().collect(Collectors.toMap(Map.Entry::getKey,
                    slot -> slot.getValue().asInt(0), (a, b) -> a, TreeMap::new));
        } catch (JacksonException e) {
            throw new IllegalStateException("unreadable leagues.unmodeled_scoring", e);
        }
    }

    /** How many can be on a team without injured reserve and taxi squads. */
    int rosterSize(LeagueRow league) {
        return slots(league.rosterSlots()).entrySet().stream().filter(slot -> slot.getKey() != RosterSlot.IR)
                .mapToInt(Map.Entry::getValue).sum()
                + unmodeledSlots(league).values().stream().mapToInt(Integer::intValue).sum();
    }
}
