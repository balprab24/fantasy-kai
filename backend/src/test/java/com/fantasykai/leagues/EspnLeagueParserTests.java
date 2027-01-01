package com.fantasykai.leagues;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fantasykai.leagues.LeagueProvider.Bracket;
import com.fantasykai.leagues.LeagueProvider.Pairing;
import com.fantasykai.leagues.LeagueProvider.Reading;
import com.fantasykai.leagues.LeagueProvider.Schedule;
import com.fantasykai.leagues.LeagueSnapshot.LeagueType;
import com.fantasykai.leagues.LeagueSnapshot.RosterEntry;
import com.fantasykai.leagues.LeagueSnapshot.Team;
import com.fantasykai.leagues.LeagueSnapshot.Totals;
import com.fantasykai.scoring.RulesetValidator;
import com.fantasykai.scoring.StatKey;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Consumer;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/** The whole way from bytes to a league, with no network and no database: what is kept, and what is refused. */
class EspnLeagueParserTests {

    private final EspnLeagueParser parser = new EspnLeagueParser(new EspnScoringMapper(new RulesetValidator()));

    private Reading read(Object json) {
        return parser.parse(EspnJson.league(EspnFixtures.stream(json)));
    }

    private Reading readChanged(Consumer<ObjectNode> change) {
        ObjectNode league = EspnFixtures.league();
        change.accept(league);
        return read(league);
    }

    private static ObjectNode object(JsonNode node, String... path) {
        for (String field : path) {
            node = field.matches("\\d+") ? node.get(Integer.parseInt(field)) : node.get(field);
        }
        return (ObjectNode) node;
    }

    @Test
    void aLeagueIsReadInOurTerms() {
        LeagueSnapshot league = read(EspnFixtures.league()).snapshot();

        assertThat(league.externalLeagueId()).isEqualTo("1234567");
        assertThat(league.name()).isEqualTo("Fixture Sunday League");
        assertThat(league.season()).isEqualTo(2026);
        assertThat(league.numTeams()).isEqualTo(4);
        assertThat(league.type()).isEqualTo(LeagueType.REDRAFT);
        assertThat(league.playoffTeams()).isEqualTo(3);
        assertThat(league.teams()).extracting(Team::name).as("ESPN had a location and a nickname before a name")
                .containsExactly("Fixture Falcons", "Second Stringers", "Third Time Lucky", "Team Lanternhook");
        assertThat(league.teams().get(2)).isEqualTo(new Team("3", "Third Time Lucky", null, Set.of(), 5, 5, 1,
                Totals.of(1177.3, 1180.08, null)));
        assertThat(league.teams()).extracting(team -> team.totals().streak()).as("won, lost and tied")
                .containsExactly(3, -1, null, -4);
        assertThat(league.scoring().ruleset().positionOverrides()).isEqualTo(Map.of("TE", Map.of(StatKey.REC, 1.5)));
        assertThat(league.scoring().ruleset().bonuses()).hasSize(2);
    }

    /** {@code upload.json} is what our site makes of {@code league.json} before it sends it (frontend/tests/espn.test.ts). */
    @Test
    void whatTheSiteSendsIsTheSameLeagueWithoutAnybodysName() {
        JsonNode sent = EspnJson.upload(EspnFixtures.bytes(EspnFixtures.file("upload.json")));
        Reading cut = parser.parse(sent.path("league"));
        Reading whole = readChanged(l -> object(l, "teams", "3").put("name", "Team 4"));

        assertThat(sent.path("myTeamExternalId").asString()).isEqualTo("1");
        assertThat(cut.snapshot()).isEqualTo(whole.snapshot());
        assertThat(cut.schedule().apply(Set.of())).isEqualTo(whole.schedule().apply(Set.of()));
        assertThat(cut.rewritten()).isEqualTo(whole.rewritten());
        assertThat(sent.path("league").toString()).as("and nothing in it is skipped here")
                .isEqualTo(EspnFixtures.file("upload.json").path("league").toString());
    }

    /** Nobody's name, account id or stats get past the reader, whatever happens to the league later. */
    @Test
    void nothingAboutPeopleOrTheirPlayersPointsIsKept() {
        String kept = EspnJson.league(EspnFixtures.stream(EspnFixtures.league())).toString();

        assertThat(kept).contains("Fixture Falcons", "9000001").doesNotContain(EspnFixtures.PRIVATE)
                .doesNotContain("members", "owners", "primaryOwner", "playerPoolEntry", "stats", "totalPoints", "fullName");
        assertThat(read(EspnFixtures.league()).toString()).doesNotContain(EspnFixtures.PRIVATE);
    }

    @Test
    void everyLineupSlotIsOursOrReported() {
        Map<Integer, String> slots = Map.ofEntries(Map.entry(0, "QB"), Map.entry(2, "RB"), Map.entry(3, "FLEX_WR"),
                Map.entry(4, "WR"), Map.entry(5, "FLEX_WT"), Map.entry(6, "TE"), Map.entry(7, "SUPERFLEX"),
                Map.entry(16, "DST"), Map.entry(17, "K"), Map.entry(20, "BENCH"), Map.entry(21, "IR"), Map.entry(23, "FLEX_RWT"));
        Map<Integer, String> others = Map.ofEntries(Map.entry(1, "TQB"), Map.entry(8, "DT"), Map.entry(9, "DE"),
                Map.entry(10, "LB"), Map.entry(11, "DL"), Map.entry(12, "CB"), Map.entry(13, "S"), Map.entry(14, "DB"),
                Map.entry(15, "DP"), Map.entry(18, "P"), Map.entry(19, "HC"), Map.entry(22, "slot 22"),
                Map.entry(24, "ER"), Map.entry(25, "Rookie"), Map.entry(40, "slot 40"));
        for (int slot = 0; slot <= 40; slot++) {
            int number = slot;
            LeagueSnapshot league = readChanged(l -> {
                object(l, "settings", "rosterSettings").putObject("lineupSlotCounts").put(String.valueOf(number), 2);
                object(l, "teams", "0", "roster", "entries", "0").put("lineupSlotId", number);
            }).snapshot();
            String started = league.roster().getFirst().slot();
            if (slots.containsKey(slot)) {
                assertThat(league.slots()).as("slot %d", slot).isEqualTo(Map.of(RosterSlot.valueOf(slots.get(slot)), 2));
                assertThat(league.unmodeledSlots()).isEmpty();
                assertThat(started).isEqualTo(slots.get(slot));
            } else {
                assertThat(league.slots()).as("slot %d", slot).isEmpty();
                assertThat(league.unmodeledSlots()).isEqualTo(Map.of(others.getOrDefault(slot, "slot " + slot), 2));
                assertThat(started).isEqualTo("UNMODELED");
            }
        }
    }

    @Test
    void slotsALeagueHasNoneOfAreLeftOut() {
        LeagueSnapshot league = read(EspnFixtures.league()).snapshot();

        assertThat(league.slots()).isEqualTo(Map.of(RosterSlot.QB, 1, RosterSlot.RB, 2, RosterSlot.WR, 2, RosterSlot.TE, 1,
                RosterSlot.FLEX_RWT, 1, RosterSlot.SUPERFLEX, 1, RosterSlot.K, 1, RosterSlot.DST, 1, RosterSlot.BENCH, 5,
                RosterSlot.IR, 1));
        assertThat(league.unmodeledSlots()).isEqualTo(Map.of("LB", 1));
    }

    /** All 32, as ESPN's schedule numbers them. Two of our abbreviations are not ESPN's: LA and WAS. */
    static final Map<Integer, String> DEFENSES = Map.ofEntries(
            Map.entry(1, "ATL"), Map.entry(2, "BUF"), Map.entry(3, "CHI"), Map.entry(4, "CIN"), Map.entry(5, "CLE"),
            Map.entry(6, "DAL"), Map.entry(7, "DEN"), Map.entry(8, "DET"), Map.entry(9, "GB"), Map.entry(10, "TEN"),
            Map.entry(11, "IND"), Map.entry(12, "KC"), Map.entry(13, "LV"), Map.entry(14, "LA"), Map.entry(15, "MIA"),
            Map.entry(16, "MIN"), Map.entry(17, "NE"), Map.entry(18, "NO"), Map.entry(19, "NYG"), Map.entry(20, "NYJ"),
            Map.entry(21, "PHI"), Map.entry(22, "ARI"), Map.entry(23, "PIT"), Map.entry(24, "LAC"), Map.entry(25, "SF"),
            Map.entry(26, "SEA"), Map.entry(27, "TB"), Map.entry(28, "WAS"), Map.entry(29, "CAR"), Map.entry(30, "JAX"),
            Map.entry(33, "BAL"), Map.entry(34, "HOU"));

    @Test
    void everyDefenseIsOneOfOurTeams() {
        assertThat(DEFENSES).hasSize(32);
        for (int team = 0; team <= 40; team++) {
            int id = -16_000 - team;
            RosterEntry spot = readChanged(l -> {
                l.get("teams").forEach(t -> object(t, "roster").putArray("entries"));
                object(l, "teams", "3", "roster").putArray("entries").addObject().put("playerId", id).put("lineupSlotId", 16);
            }).snapshot().roster().getFirst();
            assertThat(spot.externalPlayerId()).as("defense %d", id).isEqualTo(DEFENSES.getOrDefault(team, String.valueOf(id)));
            assertThat(TeamDefense.isOne(spot.externalPlayerId())).isEqualTo(DEFENSES.containsKey(team));
        }
    }

    /** Ten matchups of one week, then two of two: weeks 11 and 12 are one matchup, and so are 13 and 14. */
    @Test
    void aTwoWeekMatchupIsAGameInBothWeeks() {
        Reading reading = read(EspnFixtures.league());
        Map<Integer, List<Pairing>> pairings = reading.schedule().apply(Set.of()).games();

        assertThat(reading.snapshot().remainingWeeks()).as("from this week, the matchup's second").containsExactly(12, 13, 14);
        assertThat(reading.snapshot().playoffWeekStart()).isEqualTo(15);
        assertThat(pairings).containsOnlyKeys(12, 13, 14);
        assertThat(pairings.get(12)).containsExactlyInAnyOrder(new Pairing("1", "3"), new Pairing("3", "1"),
                new Pairing("2", "4"), new Pairing("4", "2"));
        assertThat(pairings.get(13)).contains(new Pairing("1", "4")).isEqualTo(pairings.get(14));
        assertThat(reading.rewritten()).as("a commissioner can move a game, and a bracket fills in")
                .containsExactlyInAnyOrder(12, 13, 14, 15, 16, 17);
        assertThat(reading.schedule().apply(Set.of(12, 13, 14)).games()).as("so stored weeks are written again")
                .isEqualTo(pairings);
    }

    /** Three teams, so two rounds: the first lasts weeks 15 and 16, and the final is week 17. */
    @Test
    void aLeagueEndsWithItsFinal() {
        assertThat(read(EspnFixtures.league()).snapshot().lastWeek()).isEqualTo(17);
        assertThat(readChanged(l -> object(l, "settings", "scheduleSettings").put("playoffTeamCount", 2)).snapshot().lastWeek())
                .as("one round, of two weeks").isEqualTo(16);
        assertThat(readChanged(l -> object(l, "settings", "scheduleSettings").put("playoffTeamCount", 0)).snapshot().lastWeek())
                .as("no playoffs, whatever weeks ESPN lists after them").isEqualTo(14);
    }

    @Test
    void aTwoWeekRoundIsAGameInBothWeeksAndTheTopTeamRests() {
        ObjectNode league = EspnFixtures.league().put("scoringPeriodId", 16);
        ArrayNode schedule = (ArrayNode) league.get("schedule");
        game(schedule, 13, 2, 3).put("playoffTierType", "WINNERS_BRACKET");
        schedule.addObject().put("matchupPeriodId", 13).put("playoffTierType", "LOSERS_CONSOLATION_LADDER")
                .putObject("home").put("teamId", 4);
        game(schedule, 14, 1, 2).put("playoffTierType", "WINNERS_BRACKET");

        Schedule playoffs = read(league).schedule().apply(Set.of());

        assertThat(playoffs.games()).as("the final is not known while its first round is on").containsOnlyKeys(15, 16);
        assertThat(playoffs.games().get(15)).containsExactly(new Pairing("2", "3", Bracket.TITLE),
                new Pairing("3", "2", Bracket.TITLE)).isEqualTo(playoffs.games().get(16));
        assertThat(playoffs.byes()).as("team 4 has no game either, but nothing to wait for")
                .isEqualTo(Map.of(15, Set.of("1"), 16, Set.of("1")));

        Schedule last = read(league.put("scoringPeriodId", 17)).schedule().apply(Set.of());
        assertThat(last.games()).containsOnlyKeys(15, 16, 17);
        assertThat(last.byes()).containsOnlyKeys(15, 16);
    }

    @Test
    void aGameForNothingIsNotOneForTheTitle() {
        for (String tier : List.of("WINNERS_CONSOLATION_LADDER", "LOSERS_CONSOLATION_LADDER")) {
            Reading reading = readChanged(l -> game((ArrayNode) l.put("scoringPeriodId", 15).get("schedule"), 13, 2, 3)
                    .put("playoffTierType", tier));
            assertThat(reading.schedule().apply(Set.of()).games().get(15)).as(tier)
                    .contains(new Pairing("2", "3", Bracket.CONSOLATION));
        }
        assertThat(readChanged(l -> game((ArrayNode) l.put("scoringPeriodId", 15).get("schedule"), 13, 2, 3)
                .put("playoffTierType", "A NEW KIND")).schedule().apply(Set.of()).games().get(15))
                .as("we do not guess which").contains(new Pairing("2", "3", null));
    }

    /** They are only shown, so a strange one costs that figure and never the league. */
    @Test
    void aTeamsOwnPointsAndStreakAreOptional() {
        LeagueSnapshot league = readChanged(l -> {
            object(l, "teams", "0", "record", "overall").put("pointsFor", "a lot").put("streakType", "WON");
            object(l, "teams", "1", "record", "overall").put("pointsAgainst", 1e300).put("streakLength", 1_000_000);
            object(l, "teams", "2", "record", "overall").removeAll();
        }).snapshot();

        assertThat(league.teams().get(0).totals()).isEqualTo(Totals.of(null, 1140.02, null));
        assertThat(league.teams().get(1).totals()).isEqualTo(Totals.of(1190.5, null, null));
        assertThat(league.teams().get(2).totals()).isEqualTo(Totals.UNKNOWN);
    }

    @Test
    void theWeeksLeftFollowTheSeason() {
        assertThat(readChanged(l -> l.put("scoringPeriodId", 0)).snapshot().remainingWeeks()).hasSize(14).startsWith(1);
        assertThat(readChanged(l -> l.put("scoringPeriodId", 14)).snapshot().remainingWeeks()).containsExactly(14);
        assertThat(readChanged(l -> l.put("scoringPeriodId", 15)).snapshot().remainingWeeks()).as("the playoffs").isEmpty();
        assertThat(readChanged(l -> l.put("scoringPeriodId", 19)).snapshot().remainingWeeks()).isEmpty();
    }

    /** One without playoffs still ends where it ends, or its last weeks would be projected past it. */
    @Test
    void aLeagueWithoutPlayoffsOrASchedule() {
        LeagueSnapshot none = readChanged(l -> object(l, "settings", "scheduleSettings").put("playoffTeamCount", 0)
                .put("matchupPeriodCount", 14)).snapshot();
        assertThat(none.playoffTeams()).isZero();
        assertThat(none.playoffWeekStart()).isEqualTo(18);

        Reading points = readChanged(l -> {
            object(l, "settings").remove("scheduleSettings");
            l.remove("schedule");
        });
        assertThat(points.snapshot().playoffWeekStart()).isNull();
        assertThat(points.snapshot().remainingWeeks()).isEmpty();
        assertThat(points.snapshot().lastWeek()).isNull();
        assertThat(points.schedule().apply(Set.of())).isEqualTo(new Schedule(Map.of(), Map.of()));
    }

    @Test
    void aGameWithoutTwoTeamsOfTheLeagueIsNoGame() {
        Reading reading = readChanged(l -> {
            ArrayNode schedule = l.putArray("schedule");
            schedule.addObject().put("matchupPeriodId", 12).putObject("home").put("teamId", 1);
            game(schedule, 12, 2, 2);
            game(schedule, 12, 2, 77);
            game(schedule, 99, 2, 3);
            game(schedule, 13, 2, 3);
        });
        assertThat(reading.schedule().apply(Set.of())).isEqualTo(new Schedule(Map.of(), Map.of()));
    }

    private static ObjectNode game(ArrayNode schedule, int period, int home, int away) {
        ObjectNode game = schedule.addObject().put("matchupPeriodId", period);
        game.putObject("home").put("teamId", home);
        game.putObject("away").put("teamId", away);
        return game;
    }

    @Test
    void aLeagueThatKeepsPlayersIsAKeeperLeague() {
        assertThat(readChanged(l -> object(l, "settings", "draftSettings").put("keeperCount", 3)).snapshot().type())
                .isEqualTo(LeagueType.KEEPER);
        assertThat(readChanged(l -> object(l, "settings").remove("draftSettings")).snapshot().type()).isEqualTo(LeagueType.REDRAFT);
    }

    @Test
    void scoringTypesThatAreNotPointsHaveNoRuleset() {
        for (String type : List.of("H2H_POINTS", "TOTAL_SEASON_POINTS")) {
            assertThat(readChanged(l -> object(l, "settings", "scoringSettings").put("scoringType", type)).snapshot()
                    .scoring().ruleset()).as(type).isNotNull();
        }
        for (String type : List.of("H2H_CATEGORY", "ROTO", "SOMETHING_NEW")) {
            LeagueScoring scoring = readChanged(l -> object(l, "settings", "scoringSettings").put("scoringType", type)).snapshot().scoring();
            assertThat(scoring.ruleset()).as(type).isNull();
            assertThat(scoring.error()).contains("category");
        }
    }

    /** A name is text and nothing else: no zero byte Postgres refuses, no half of an emoji, nothing that turns a line around. */
    @Test
    void namesAreCleanedAndCutBetweenCharacters() {
        ObjectNode changed = EspnFixtures.league();
        Consumer<ObjectNode> names = l -> {
            object(l, "settings").put("name", "  Sun\u0000day\u202E HALF ");
            object(l, "teams", "0").put("name", "\uD83C\uDFC8".repeat(200));
            object(l, "teams", "1").put("name", "\u0000\u0007").put("location", "").put("nickname", " ");
            object(l, "teams", "2").put("name", "<script>alert(1)</script>'; DROP TABLE leagues; --");
        };
        names.accept(changed);
        // Written as JSON writes it: half of an emoji has no bytes of its own.
        LeagueSnapshot league = read(changed.toString().replace("HALF", "\\uD83C")).snapshot();

        assertThat(league.name()).isEqualTo("Sunday");
        assertThat(league.teams().get(0).name()).isEqualTo("\uD83C\uDFC8".repeat(128));
        assertThat(league.teams().get(1).name()).isEqualTo("Team 2");
        assertThat(league.teams().get(2).name()).as("it is only text").startsWith("<script>");
    }

    // ---- What is refused ---------------------------------------------------------------------------------------

    private void refused(String why, Consumer<ObjectNode> change) {
        assertThatThrownBy(() -> readChanged(change)).as(why).isInstanceOf(LeagueDataException.class)
                .satisfies(e -> assertThat(e.getMessage()).as("the message says what, never whose")
                        .doesNotContain("Fixture", "1234567").doesNotContain(EspnFixtures.PRIVATE));
    }

    @Test
    void aLeagueWithAPieceMissingIsRefused() {
        for (String field : List.of("settings", "teams", "id", "seasonId", "scoringPeriodId")) {
            refused("no " + field, l -> l.remove(field));
            refused(field + " of the wrong kind", l -> l.put(field, "{}"));
            refused("a null " + field, l -> l.putNull(field));
        }
        refused("no lineup", l -> object(l, "settings").remove("rosterSettings"));
        refused("no scoring", l -> object(l, "settings").remove("scoringSettings"));
        refused("no teams", l -> l.putArray("teams"));
        refused("a page without rosters", l -> l.get("teams").forEach(team -> ((ObjectNode) team).remove("roster")));
        assertThatCode(() -> readChanged(l -> l.get("teams").forEach(team ->
                object(team, "roster").putArray("entries")))).as("before a draft").doesNotThrowAnyException();
    }

    @Test
    void anotherSportIsRefused() {
        refused("baseball", l -> l.put("gameId", 2));
        assertThatCode(() -> readChanged(l -> l.remove("gameId"))).doesNotThrowAnyException();
    }

    /** Each of these would be a broken constraint, and Postgres prints the row it refuses. */
    @Test
    void numbersTheDatabaseWouldRefuseNeverGetThere() {
        refused("a season before ours", l -> l.put("seasonId", 1999));
        refused("a season far off", l -> l.put("seasonId", 2101));
        refused("league 0", l -> l.put("id", 0));
        refused("an id past ESPN's", l -> l.put("id", 2147483648L));
        refused("one team", l -> {
            l.set("teams", l.putArray("teams").add(EspnFixtures.league().get("teams").get(0)));
            object(l, "settings").put("size", 1);
        });
        refused("33 teams by its size", l -> object(l, "settings").put("size", 33));
        refused("two teams with one id", l -> object(l, "teams", "1").put("id", 1));
        refused("one player on two teams", l -> object(l, "teams", "1", "roster", "entries", "0").put("playerId", 9000001));
        refused("40,000 wins", l -> object(l, "teams", "0", "record", "overall").put("wins", 40_000));
        refused("a loss of -1", l -> object(l, "teams", "0", "record", "overall").put("losses", -1));
        refused("half a win", l -> object(l, "teams", "0", "record", "overall").put("wins", 0.5));
        refused("no player in a spot", l -> object(l, "teams", "0", "roster", "entries", "0").remove("playerId"));
        refused("a player's id past ESPN's", l -> object(l, "teams", "0", "roster", "entries", "0").put("playerId", 99999999999L));
        refused("week 23", l -> object(l, "settings", "scheduleSettings", "matchupPeriods").putArray("3").add(23));
        refused("week 0", l -> object(l, "settings", "scheduleSettings", "matchupPeriods").putArray("3").add(0));
        refused("a slot that is no number", l -> object(l, "settings", "rosterSettings", "lineupSlotCounts").put("QB'; --", 1));
        refused("a million slots", l -> object(l, "settings", "rosterSettings", "lineupSlotCounts").put("0", 1_000_000));
    }

    @Test
    void aPriceThatIsNoPriceIsRefusedAndNotRead() {
        for (String price : List.of("\"6\"", "null", "{}", "1e400", "-1e400", "1e999999999", "10001", "9".repeat(400), "true")) {
            String json = EspnFixtures.league().toString()
                    .replace("{\"statId\":4,\"points\":4.0,", "{\"statId\":4,\"points\":" + price + ",");
            assertThat(json).contains(":" + price + ",");
            assertThatThrownBy(() -> read(json)).as(price).isInstanceOf(LeagueDataException.class);
        }
        refused("no price", l -> ((ObjectNode) l.path("settings").path("scoringSettings").path("scoringItems").get(0)).remove("points"));
        refused("one stat twice", l -> ((ObjectNode) l.path("settings").path("scoringSettings").path("scoringItems").get(0)).put("statId", 4));
        refused("a position that is no number", l -> ((ObjectNode) l.path("settings").path("scoringSettings").path("scoringItems")
                .get(0)).putObject("pointsOverrides").put("TE", 1));
    }

    @Test
    void moreThanALeagueCanHaveIsRefusedBeforeItIsRead() {
        refused("33 teams", l -> repeat(l, "teams", 33, l.path("teams").get(3)));
        refused("1,001 games", l -> repeat(l, "schedule", 1_001, l.path("schedule").get(0)));
        refused("101 players on a team", l -> repeat(object(l, "teams", "0", "roster"), "entries", 101,
                l.path("teams").get(0).path("roster").path("entries").get(0)));
        refused("501 scoring settings", l -> repeat(object(l, "settings", "scoringSettings"), "scoringItems", 501,
                l.path("settings").path("scoringSettings").path("scoringItems").get(0)));
        refused("101 lineup slots", l -> {
            for (int i = 0; i < 101; i++) {
                object(l, "settings", "rosterSettings", "lineupSlotCounts").put(String.valueOf(1000 + i), 1);
            }
        });
    }

    private static void repeat(ObjectNode in, String field, int times, JsonNode item) {
        JsonNode copy = item.deepCopy();
        ArrayNode list = in.putArray(field);
        for (int i = 0; i < times; i++) {
            list.add(copy);
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"<html>Sign in</html>", "{\"id\":1", "{\"teams\":[}", "PK\u0003\u0004", "{\"a\":NaN}", "{'id':1}",
        "{\"id\":1}{\"id\":2}", "\u0000\u0001"})
    void whatIsNotJsonIsNotALeague(String text) {
        assertThatThrownBy(() -> parser.parse(EspnJson.league(EspnFixtures.stream(text))))
                .isInstanceOfAny(JacksonException.class, LeagueDataException.class);
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "null", "[]", "{}", "1", "\"league\"", "true", "[{\"id\":1}]"})
    void whatIsJsonAndNotALeagueIsRefused(String text) {
        assertThatThrownBy(() -> parser.parse(EspnJson.league(EspnFixtures.stream(text))))
                .isInstanceOf(LeagueDataException.class);
    }

    /** A page that says no, saved to a file: what a member gets who is not signed in to ESPN. */
    @Test
    void espnsRefusalSavedToAFileIsNotALeague() {
        assertThatThrownBy(() -> read("""
                {"messages":["You are not authorized to view this League."],"details":[{"type":"AUTH_LEAGUE_NOT_VISIBLE"}]}"""))
                .isInstanceOf(LeagueDataException.class);
    }

    /** Lists inside lists, 100,000 deep, in a place we would skip and in one we read. Refused, with the stack intact. */
    @Test
    void aDocumentWithoutABottomIsRefused() {
        String deep = "[".repeat(100_000);
        for (String at : List.of(deep, "{\"junk\":" + deep, "{\"teams\":" + deep, "{\"settings\":" + "{\"a\":".repeat(100_000))) {
            assertThatThrownBy(() -> EspnJson.league(EspnFixtures.stream(at))).isInstanceOf(JacksonException.class);
        }
    }

    /** ESPN's own rule and not ours: an unknown field anywhere is skipped, so a new one breaks nothing. */
    @Test
    void whatEspnAddsTomorrowIsSkipped() {
        ObjectNode league = EspnFixtures.league();
        league.putObject("brandNew").putArray("things").addObject().put("a", 1);
        object(league, "settings").put("brandNew", "x");
        object(league, "teams", "0").putArray("brandNew").add(1).addObject();
        assertThat(read(league).snapshot()).isEqualTo(read(EspnFixtures.league()).snapshot());
        assertThat(JsonMapper.shared().readTree(EspnFixtures.bytes(league)).has("brandNew")).isTrue();
    }
}
