package com.fantasykai.leagues;

import com.fantasykai.leagues.LeagueDtos.DiscoveredLeague;
import com.fantasykai.leagues.LeagueDtos.Discovery;
import com.fantasykai.leagues.LeagueDtos.LeaguePreview;
import com.fantasykai.leagues.LeagueDtos.LeagueSummaryView;
import com.fantasykai.leagues.LeagueDtos.LeagueView;
import com.fantasykai.leagues.LeagueDtos.PreviewTeam;
import com.fantasykai.leagues.LeagueDtos.RosterView;
import com.fantasykai.leagues.LeagueDtos.TeamView;
import com.fantasykai.leagues.LeagueDtos.WeekView;
import com.fantasykai.leagues.LeagueProvider.Account;
import com.fantasykai.leagues.LeagueProvider.LeagueSummary;
import com.fantasykai.leagues.LeagueProvider.Pairing;
import com.fantasykai.leagues.LeagueProvider.Reading;
import com.fantasykai.leagues.LeagueRepository.LeagueFields;
import com.fantasykai.leagues.LeagueRepository.LeagueRow;
import com.fantasykai.leagues.LeagueRepository.RosterRow;
import com.fantasykai.leagues.LeagueRepository.TeamRow;
import com.fantasykai.leagues.LeagueSnapshot.RosterEntry;
import com.fantasykai.leagues.LeagueSnapshot.Team;
import com.fantasykai.query.ScoringProfileWriteRepository;
import com.fantasykai.scoring.RulesetJson;
import com.fantasykai.scoring.ScoringProfiles;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.stream.Collectors;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.core.JacksonException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

/**
 * Import, sync, read and delete a member's leagues (plan S1).
 *
 * <p>The shape of every write: <strong>network first, outside any
 * transaction; then one transaction</strong> that replaces the snapshot,
 * writes the scoring profile and adds the schedule. A platform that times out
 * halfway leaves the previous snapshot exactly as it was, and no database
 * connection is held open across a ten-second HTTP call.
 *
 * <p>Ownership is in every statement ({@link LeagueRepository}), and it is
 * checked <em>before</em> a sync claims its cooldown: otherwise another
 * member could spend a league's sync slot just by knowing its id.
 */
@Service
public class LeagueService {

    private static final int PROFILE_NAME_MAX = 64;

    /**
     * The connection of a league read without anybody's account, in place of an account id: the platform shows it to
     * everybody, or a member sent us a file. Neither can be one of Sleeper's ids, which are digits.
     */
    private static final String PUBLIC = "public";
    private static final String FILE = "file";
    /** Anybody can make a file up, so what one member can store of them ends. Refreshing one they have never does. */
    static final int MAX_FILE_LEAGUES = 50;

    private final Map<String, LeagueProvider> providers;
    private final LeagueRepository leagues;
    private final LeagueLimits limits;
    private final ScoringProfileWriteRepository profiles;
    private final ScoringProfiles compiled;
    private final RulesetJson rulesetJson;
    private final ObjectMapper json;
    private final TransactionTemplate transaction;
    private final Clock clock;

    public LeagueService(List<LeagueProvider> providers, LeagueRepository leagues, LeagueLimits limits,
            ScoringProfileWriteRepository profiles, ScoringProfiles compiled, RulesetJson rulesetJson,
            ObjectMapper json, PlatformTransactionManager transactions) {
        this.providers = providers.stream()
                .collect(Collectors.toUnmodifiableMap(LeagueProvider::platform, p -> p));
        this.leagues = leagues;
        this.limits = limits;
        this.profiles = profiles;
        this.compiled = compiled;
        this.rulesetJson = rulesetJson;
        this.json = json;
        this.transaction = new TransactionTemplate(transactions);
        this.clock = Clock.systemUTC();
    }

    /** An account's leagues for a season. Reads the platform, writes nothing. */
    public Discovery discover(long userId, String platform, String username, int season) {
        LeagueProvider.WithAccounts provider = withAccounts(platform);
        Account account = provider.account(username);
        Map<String, Long> imported = leagues.importedIds(userId, platform, season);
        List<DiscoveredLeague> found = provider.leagues(account, season).stream()
                .map(l -> new DiscoveredLeague(l.externalLeagueId(), l.name(), l.season(),
                        l.numTeams(), imported.get(l.externalLeagueId())))
                .toList();
        return new Discovery(account.externalUserId(), account.displayName(), found);
    }

    /**
     * Imports a league the account belongs to. Membership is checked against
     * the account's own league list: the API is public, so without it any
     * league id would import under any username.
     */
    public LeagueView importLeague(long userId, String platform, String username,
            String externalLeagueId, int season) {
        LeagueProvider.WithAccounts provider = withAccounts(platform);
        Account account = provider.account(username);
        boolean member = provider.leagues(account, season).stream()
                .map(LeagueSummary::externalLeagueId).anyMatch(externalLeagueId::equals);
        if (!member) {
            throw new LeagueNotFoundException(
                    "That league is not one of " + username + "'s " + season + " leagues.");
        }
        Reading reading = provider.read(externalLeagueId, season);
        if (reading.snapshot().season() != season) {
            throw new LeagueNotFoundException("That league is not a " + season + " league.");
        }
        String myTeam = reading.snapshot().teams().stream()
                .filter(team -> team.ownerIds().contains(account.externalUserId()))
                .map(Team::externalTeamId).findFirst().orElse(null);
        return view(userId, insert(userId, provider, account.externalUserId(), reading, myTeam));
    }

    /** A league anybody can read, with its teams to choose from. Reads the platform, writes nothing. */
    public LeaguePreview preview(long userId, String platform, String externalLeagueId, int season) {
        return preview(userId, platform, provider(platform).read(externalLeagueId, season));
    }

    /** The same for a league somebody sent us. */
    public LeaguePreview preview(long userId, String platform, Reading reading) {
        LeagueSnapshot league = reading.snapshot();
        return new LeaguePreview(league.externalLeagueId(), league.name(), league.season(), league.numTeams(),
                leagues.importedIds(userId, platform, league.season()).get(league.externalLeagueId()),
                league.teams().stream().map(team -> new PreviewTeam(team.externalTeamId(), team.name(), team.wins(),
                        team.losses(), team.ties())).toList());
    }

    /** Imports a league anybody can read. No account says which team is the member's, so the member does. */
    public LeagueView importPublic(long userId, String platform, String externalLeagueId, int season, String myTeam) {
        LeagueProvider provider = provider(platform);
        Reading reading = provider.read(externalLeagueId, season);
        return view(userId, insert(userId, provider, PUBLIC, reading, chosenTeam(reading, myTeam)));
    }

    /**
     * Imports a league a member sent us, or refreshes the copy they have, however they first got it. From then on it
     * is a file league: what they sent may be what the platform will not show us.
     *
     * @param myTeam needed the first time; after that, null keeps the team they chose
     */
    public LeagueView importFile(long userId, String platform, Reading reading, String myTeam) {
        LeagueProvider provider = provider(platform);
        LeagueSnapshot snapshot = reading.snapshot();
        Long existing = leagues.importedIds(userId, platform, snapshot.season()).get(snapshot.externalLeagueId());
        try {
            if (existing == null) {
                if (leagues.countThrough(userId, platform, FILE) >= MAX_FILE_LEAGUES) {
                    throw new IllegalArgumentException("You have " + MAX_FILE_LEAGUES
                            + " leagues from files, which is the most there can be. Remove one to add another.");
                }
                return view(userId, insert(userId, provider, FILE, reading, chosenTeam(reading, myTeam)));
            }
            LeagueRow row = leagues.find(existing, userId).orElseThrow(() -> notFound(existing));
            update(userId, row, FILE, reading, myTeam == null ? stillThere(row, snapshot) : chosenTeam(reading, myTeam));
        } catch (DataIntegrityViolationException e) {
            // Every value was checked before this. Without the cause: the database's message quotes the row.
            throw LeagueFileException.unreadable("That file has something in it we can't store.");
        }
        return view(userId, existing);
    }

    public LeagueView sync(long userId, long leagueId) {
        LeagueRow row = leagues.find(leagueId, userId).orElseThrow(() -> notFound(leagueId));
        if (FILE.equals(row.externalUserId())) {
            throw new LeagueFromFileException();
        }
        limits.sync(leagueId);
        Reading reading = provider(row.platform()).read(row.externalLeagueId(), row.season());
        update(userId, row, row.externalUserId(), reading, stillThere(row, reading.snapshot()));
        return view(userId, leagueId);
    }

    private long insert(long userId, LeagueProvider provider, String externalUserId, Reading reading, String myTeam) {
        LeagueSnapshot snapshot = reading.snapshot();
        Map<Integer, List<Pairing>> schedule = reading.pairings().apply(Set.of());
        Map<String, Long> playerIds = leagues.resolvePlayerIds(provider.platform(), playerIds(snapshot));
        return transaction.execute(status -> {
            long connection = leagues.upsertConnection(userId, provider.platform(), externalUserId);
            Long profile = writeProfile(userId, null, snapshot, provider.label());
            long id = leagues.insertLeague(userId, connection, provider.platform(), snapshot.externalLeagueId(),
                    snapshot.season(), fields(snapshot, profile, myTeam));
            leagues.replaceSnapshot(id, userId, snapshot.teams(), snapshot.roster(), playerIds);
            leagues.addMatchups(id, userId, schedule);
            return id;
        });
    }

    private void update(long userId, LeagueRow row, String externalUserId, Reading reading, String myTeam) {
        LeagueProvider provider = provider(row.platform());
        LeagueSnapshot snapshot = reading.snapshot();
        Map<Integer, List<Pairing>> schedule = reading.pairings().apply(leagues.storedWeeks(row.id(), userId));
        Map<String, Long> playerIds = leagues.resolvePlayerIds(provider.platform(), playerIds(snapshot));
        transaction.executeWithoutResult(status -> {
            Long profile = writeProfile(userId, row.scoringProfileId(), snapshot, provider.label());
            if (!leagues.updateLeague(row.id(), userId, fields(snapshot, profile, myTeam))) {
                throw notFound(row.id()); // deleted while the platform was answering
            }
            if (!externalUserId.equals(row.externalUserId())) {
                leagues.reconnect(row.id(), userId, leagues.upsertConnection(userId, provider.platform(), externalUserId));
            }
            leagues.replaceSnapshot(row.id(), userId, snapshot.teams(), snapshot.roster(), playerIds);
            if (reading.pairingsChange()) {
                leagues.removeMatchups(row.id(), userId, snapshot.remainingWeeks());
            }
            leagues.addMatchups(row.id(), userId, schedule);
        });
    }

    /** A team that left the league takes the member's choice with it. */
    private static String stillThere(LeagueRow row, LeagueSnapshot snapshot) {
        return hasTeam(snapshot, row.myTeamExternalId()) ? row.myTeamExternalId() : null;
    }

    private static String chosenTeam(Reading reading, String externalTeamId) {
        if (!hasTeam(reading.snapshot(), externalTeamId)) {
            throw new IllegalArgumentException("Choose which of the league's teams is yours.");
        }
        return externalTeamId;
    }

    private static boolean hasTeam(LeagueSnapshot snapshot, String externalTeamId) {
        return snapshot.teams().stream().anyMatch(team -> team.externalTeamId().equals(externalTeamId));
    }

    public List<LeagueSummaryView> list(long userId) {
        List<LeagueSummaryView> result = new ArrayList<>();
        for (LeagueRow row : leagues.findAll(userId)) {
            String myTeam = row.myTeamExternalId() == null ? null : leagues.teams(row.id(), userId).stream()
                    .filter(t -> t.externalTeamId().equals(row.myTeamExternalId()))
                    .map(TeamRow::name).findFirst().orElse(null);
            result.add(new LeagueSummaryView(row.id(), row.platform(), row.externalLeagueId(),
                    row.season(), row.name(), row.numTeams(), myTeam, row.syncedAt()));
        }
        return result;
    }

    public LeagueView view(long userId, long leagueId) {
        LeagueRow row = leagues.find(leagueId, userId).orElseThrow(() -> notFound(leagueId));
        Stored stored = read(row.unmodeled());

        Map<String, List<RosterView>> rosters = new HashMap<>();
        int unmatched = 0;
        for (RosterRow spot : leagues.roster(leagueId, userId)) {
            RosterView view = rosterView(spot);
            if ("UNMATCHED".equals(view.kind())) {
                unmatched++;
            }
            rosters.computeIfAbsent(spot.externalTeamId(), ignored -> new ArrayList<>()).add(view);
        }
        List<TeamView> teams = new ArrayList<>();
        Map<String, String> names = new HashMap<>();
        for (TeamRow team : leagues.teams(leagueId, userId)) {
            names.put(team.externalTeamId(), team.name());
            List<RosterView> roster = rosters.getOrDefault(team.externalTeamId(), List.of()).stream()
                    .sorted((a, b) -> Integer.compare(slotOrder(a.slot()), slotOrder(b.slot())))
                    .toList();
            teams.add(new TeamView(team.externalTeamId(), team.name(), team.managerName(),
                    team.wins(), team.losses(), team.ties(),
                    team.externalTeamId().equals(row.myTeamExternalId()), roster));
        }
        List<WeekView> schedule = row.myTeamExternalId() == null ? List.of()
                : leagues.matchups(leagueId, userId).stream()
                        .filter(m -> m.externalTeamId().equals(row.myTeamExternalId()))
                        .map(m -> new WeekView(m.week(), m.opponentExternalTeamId(),
                                names.get(m.opponentExternalTeamId())))
                        .toList();

        return new LeagueView(row.id(), row.platform(), row.externalLeagueId(), row.season(), row.name(),
                row.numTeams(), row.leagueType(), row.scoringProfileId(), row.scoringNote(),
                stored.approximations(), readSlots(row.rosterSlots()),
                Unmodeled.describe(notScored(row.platform(), stored.scoring()), stored.slots()), row.playoffTeams(),
                row.playoffWeekStart(), row.tradeDeadline(), row.myTeamExternalId(), row.syncedAt(),
                FILE.equals(row.externalUserId()), teams, schedule, unmatched);
    }

    public LeagueView setMyTeam(long userId, long leagueId, String externalTeamId) {
        if (!leagues.setMyTeam(leagueId, userId, externalTeamId)) {
            // Not yours and no such team are deliberately the same answer.
            throw new LeagueNotFoundException("No such team in league " + leagueId + ".");
        }
        return view(userId, leagueId);
    }

    /** Removes the league and the scoring profile its import created. */
    public void delete(long userId, long leagueId) {
        Long profile = transaction.execute(status -> {
            LeagueRepository.Deleted deleted = leagues.delete(leagueId, userId)
                    .orElseThrow(() -> notFound(leagueId));
            if (deleted.scoringProfileId() != null) {
                profiles.delete(deleted.scoringProfileId(), userId);
            }
            return deleted.scoringProfileId();
        });
        if (profile != null) {
            compiled.evict(profile);
        }
    }

    /**
     * The league's profile: updated in place on a sync, created on import or
     * when the member deleted it. Null when the league's scoring does not
     * validate -- the reason is kept in {@code scoring_note}.
     */
    private Long writeProfile(long userId, Long existing, LeagueSnapshot snapshot, String platform) {
        if (snapshot.scoring().ruleset() == null) {
            return existing;
        }
        String rules = rulesetJson.write(snapshot.scoring().ruleset());
        if (existing != null) {
            String name = profiles.findOwnName(existing, userId).orElse(null);
            if (name != null && profiles.update(existing, userId, name, rules)) {
                compiled.evict(existing);
                return existing;
            }
        }
        return profiles.create(userId, freeProfileName(userId, snapshot.name(), " (" + platform + ")"), rules);
    }

    /**
     * {@code "<league> (Sleeper)"}, by its platform and numbered on a clash, within V1's 64
     * characters. Picked before the insert rather than retried after a
     * unique violation, which in Postgres aborts the surrounding transaction.
     */
    private String freeProfileName(long userId, String leagueName, String platform) {
        Set<String> taken = new HashSet<>(profiles.namesOwnedBy(userId));
        for (int n = 1; ; n++) {
            String suffix = n == 1 ? platform : platform + " " + n;
            String base = leagueName.strip();
            if (base.length() + suffix.length() > PROFILE_NAME_MAX) {
                base = base.substring(0, PROFILE_NAME_MAX - suffix.length()).strip();
            }
            if (!taken.contains(base + suffix)) {
                return base + suffix;
            }
        }
    }

    private LeagueFields fields(LeagueSnapshot snapshot, Long profile, String myTeam) {
        Map<String, Integer> slots = new LinkedHashMap<>();
        snapshot.slots().entrySet().stream().sorted(Map.Entry.comparingByKey())
                .forEach(e -> slots.put(e.getKey().name(), e.getValue()));
        Stored stored = new Stored(new TreeMap<>(snapshot.scoring().unmodeled()),
                new TreeMap<>(snapshot.unmodeledSlots()), snapshot.scoring().approximations());
        return new LeagueFields(snapshot.name(), snapshot.numTeams(), snapshot.type().name(), profile,
                snapshot.scoring().error() == null ? null
                        : "This league's scoring could not become a profile: " + snapshot.scoring().error(),
                write(slots), snapshot.playoffTeams(), snapshot.playoffWeekStart(),
                snapshot.tradeDeadline(), myTeam, write(stored), Instant.now(clock));
    }

    /** {@code leagues.unmodeled_scoring}: what the ruleset has no place for, kicking and defense included. */
    record Stored(Map<String, Double> scoring, Map<String, Integer> slots, List<String> approximations) {}

    private Stored read(String text) {
        try {
            Stored stored = json.readValue(text, Stored.class);
            return new Stored(stored.scoring() == null ? Map.of() : stored.scoring(),
                    stored.slots() == null ? Map.of() : stored.slots(),
                    stored.approximations() == null ? List.of() : stored.approximations());
        } catch (JacksonException e) {
            throw new IllegalStateException("unreadable leagues.unmodeled_scoring", e);
        }
    }

    /** Kicking and defense are kept with the settings we do not score, and scored from there (P9). */
    private static Map<String, Double> notScored(String platform, Map<String, Double> settings) {
        Map<String, Double> left = new TreeMap<>(settings);
        left.keySet().removeIf(key -> LeagueStreamerRules.reads(platform, key));
        return left;
    }

    private Map<String, Integer> readSlots(String text) {
        try {
            Map<String, Integer> slots = json.readValue(text, new TypeReference<LinkedHashMap<String, Integer>>() {});
            Map<String, Integer> ordered = new LinkedHashMap<>();
            slots.entrySet().stream()
                    .sorted((a, b) -> Integer.compare(slotOrder(a.getKey()), slotOrder(b.getKey())))
                    .forEach(e -> ordered.put(e.getKey(), e.getValue()));
            return ordered;
        } catch (JacksonException e) {
            throw new IllegalStateException("unreadable leagues.roster_slots", e);
        }
    }

    private String write(Object value) {
        try {
            return json.writeValueAsString(value);
        } catch (JacksonException e) {
            throw new IllegalStateException("could not serialise league data", e);
        }
    }

    private static RosterView rosterView(RosterRow spot) {
        if (spot.playerId() != null) {
            return new RosterView(spot.externalPlayerId(), spot.slot(), "PLAYER", spot.playerId(),
                    spot.name(), spot.position(), spot.team(), spot.espnId());
        }
        if (TeamDefense.isOne(spot.externalPlayerId())) {
            return new RosterView(spot.externalPlayerId(), spot.slot(), "TEAM_DEFENSE", null,
                    TeamDefense.name(spot.externalPlayerId()), TeamDefense.POSITION, spot.externalPlayerId(), null);
        }
        return new RosterView(spot.externalPlayerId(), spot.slot(), "UNMATCHED", null, null, null,
                null, null);
    }

    /** Lineup order: RosterSlot's own order, then TAXI and anything unmodelled. */
    private static int slotOrder(String slot) {
        try {
            return RosterSlot.valueOf(slot).ordinal();
        } catch (IllegalArgumentException e) {
            return RosterSlot.values().length + ("TAXI".equals(slot) ? 0 : 1);
        }
    }

    private static Set<String> playerIds(LeagueSnapshot snapshot) {
        return snapshot.roster().stream().map(RosterEntry::externalPlayerId).collect(Collectors.toSet());
    }

    private LeagueProvider provider(String platform) {
        LeagueProvider provider = providers.get(platform);
        if (provider == null) {
            throw new IllegalArgumentException("not a supported league platform: " + platform);
        }
        return provider;
    }

    private LeagueProvider.WithAccounts withAccounts(String platform) {
        if (provider(platform) instanceof LeagueProvider.WithAccounts provider) {
            return provider;
        }
        throw new IllegalArgumentException("not a platform with accounts to look up: " + platform);
    }

    private static LeagueNotFoundException notFound(long leagueId) {
        return new LeagueNotFoundException("No league with id " + leagueId + ".");
    }
}
