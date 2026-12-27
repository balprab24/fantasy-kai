package com.fantasykai.ingest;

import static org.assertj.core.api.Assertions.assertThat;

import com.fantasykai.projections.ProjectionDatabase;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

class SleeperCrosswalkTests {
    private final ObjectMapper json = new ObjectMapper();
    private ProjectionDatabase db;
    private SleeperCrosswalk crosswalk;

    @BeforeEach void setup() {
        db = ProjectionDatabase.get();
        db.reset();
        crosswalk = new SleeperCrosswalk(json, db.jdbc);
    }

    @Test void attachesBothIdsAndKeepsOtherIdsOnRepeat() throws Exception {
        long id = db.player("Josh Palmer", "WR", null);
        db.jdbc.update("UPDATE players SET external_ids = '{\"espn\":\"123\"}'::jsonb WHERE id = ?", id);
        var snapshot = json.readTree("""
                {"77":{"full_name":"Joshua Palmer Jr.","position":"WR","yahoo_id":1234}}
                """);
        for (int i = 0; i < 2; i++) {
            assertThat(crosswalk.attach(snapshot).rowsUpserted()).isEqualTo(1);
            var ids = json.readTree(db.jdbc.queryForObject("SELECT external_ids::text FROM players WHERE id = ?", String.class, id));
            assertThat(ids.path("sleeper").asString()).isEqualTo("77");
            assertThat(ids.path("yahoo").asString()).isEqualTo("1234");
            assertThat(ids.path("espn").asString()).isEqualTo("123");
        }
    }

    @Test void rejectsTwoProviderRecordsForOnePlayer() throws Exception {
        db.player("Josh Palmer", "WR", null);
        var snapshot = json.readTree("""
                {"77":{"full_name":"Josh Palmer","position":"WR"},
                 "78":{"full_name":"Joshua Palmer","position":"WR"}}
                """);
        assertThat(crosswalk.attach(snapshot).rowsUpserted()).isZero();
    }

    @Test void twoRecordsForOnePlayerTakeOffTheIdHeHad() throws Exception {
        long id = player("Josh Palmer", "WR", null, "{'sleeper':'77','espn':'123'}");
        attach("""
                {"77":{"full_name":"Josh Palmer","position":"WR"},
                 "78":{"full_name":"Joshua Palmer","position":"WR"}}
                """);
        assertThat(ids(id)).isEqualTo(Map.of("espn", "123"));
    }

    /** The matcher used to refuse this and leave it to the morning pull, which wiped every id. */
    @Test void anIdThatChangesReplacesTheOldOne() throws Exception {
        long id = player("Josh Palmer", "WR", null, "{'sleeper':'77','yahoo':'500','espn':'123'}");
        assertThat(attach("""
                {"78":{"full_name":"Josh Palmer","position":"WR","yahoo_id":501}}
                """)).isEqualTo(1);
        assertThat(ids(id)).isEqualTo(Map.of("sleeper", "78", "yahoo", "501", "espn", "123"));
    }

    /** The old record is still in the file, under his name. The one with his ESPN id is him. */
    @Test void aNewRecordReplacesAnOldOneThatIsStillInTheFile() throws Exception {
        long id = player("Zion Logue", "DT", LocalDate.of(2001, 7, 13), "{'sleeper':'77','espn':'123'}");
        attach("""
                {"77":{"full_name":"Zion Logue","position":"DL","birth_date":"2002-07-13"},
                 "78":{"full_name":"Zion Logue","position":"DT","espn_id":123}}
                """);
        assertThat(ids(id)).isEqualTo(Map.of("sleeper", "78", "espn", "123"));
    }

    /** By name alone 77 was the receiver's. Then nflverse listed the man it really is, and the ESPN id says so. */
    @Test void anIdThatMovesComesOffThePlayerWhoHadIt() throws Exception {
        long wrong = player("Mike Williams", "WR", null, "{'sleeper':'77','yahoo':'500','espn':'1'}");
        long right = player("Mike Williams", "TE", null, "{'espn':'2'}");
        assertThat(attach("""
                {"77":{"full_name":"Mike Williams","position":"WR","espn_id":2,"yahoo_id":500}}
                """)).isEqualTo(1);
        assertThat(ids(wrong)).isEqualTo(Map.of("espn", "1"));
        assertThat(ids(right)).isEqualTo(Map.of("espn", "2", "sleeper", "77", "yahoo", "500"));
    }

    @Test void twoPlayersWithEachOthersIdsAreSwappedBack() throws Exception {
        long one = player("Mike Williams", "WR", LocalDate.of(1994, 10, 4), "{'sleeper':'2','yahoo':'20'}");
        long two = player("Mike Williams", "WR", LocalDate.of(1999, 1, 1), "{'sleeper':'1','yahoo':'10'}");
        attach("""
                {"1":{"full_name":"Mike Williams","position":"WR","birth_date":"1994-10-04","yahoo_id":10},
                 "2":{"full_name":"Mike Williams","position":"WR","birth_date":"1999-01-01","yahoo_id":20}}
                """);
        assertThat(ids(one)).isEqualTo(Map.of("sleeper", "1", "yahoo", "10"));
        assertThat(ids(two)).isEqualTo(Map.of("sleeper", "2", "yahoo", "20"));
    }

    @Test void anIdWhoseRecordHasAnotherNameComesOff() throws Exception {
        long id = player("Josh Palmer", "WR", null, "{'sleeper':'77','yahoo':'500','espn':'123'}");
        attach("""
                {"77":{"full_name":"Somebody Else","position":"WR","yahoo_id":500}}
                """);
        assertThat(ids(id)).isEqualTo(Map.of("espn", "123"));
    }

    /** One player had the name when 77 was matched. Now two do, and nothing on the record says which. */
    @Test void anIdWhoseNameTwoPlayersNowShareComesOff() throws Exception {
        long id = player("Josh Palmer", "WR", null, "{'sleeper':'77'}");
        long other = player("Joshua Palmer", "WR", LocalDate.of(2003, 1, 1), "{}");
        attach("""
                {"77":{"full_name":"Josh Palmer","position":"WR"}}
                """);
        assertThat(ids(id)).isEmpty();
        assertThat(ids(other)).isEmpty();
    }

    /** Zion Logue in the real files of 2026-12-27: Sleeper has DL and born 2002, nflverse has DT and born 2001. */
    @Test void anIdStaysWhenOnlyThePositionAndBirthDateDisagree() throws Exception {
        long id = player("Zion Logue", "DT", LocalDate.of(2001, 7, 13), "{'sleeper':'11798','yahoo':'500'}");
        assertThat(attach("""
                {"11798":{"full_name":"Zion Logue","position":"DL","birth_date":"2002-07-13","yahoo_id":501}}
                """)).isEqualTo(1);
        assertThat(ids(id)).isEqualTo(Map.of("sleeper", "11798", "yahoo", "501"));
    }

    /** Half a file, or one whose name fields were renamed, is not news about anybody. */
    @Test void idsTheFileSaysNothingAboutStay() throws Exception {
        long absent = player("Josh Palmer", "WR", null, "{'sleeper':'77','yahoo':'500'}");
        long unnamed = player("Mike Williams", "WR", null, "{'sleeper':'78','yahoo':'501'}");
        attach("""
                {"78":{"nameOfPlayer":"Mike Williams","position":"WR"}}
                """);
        assertThat(ids(absent)).isEqualTo(Map.of("sleeper", "77", "yahoo", "500"));
        assertThat(ids(unnamed)).isEqualTo(Map.of("sleeper", "78", "yahoo", "501"));
    }

    @Test void aReviewedOverrideTakesTheIdOffWhoeverHasIt() throws Exception {
        long right = player("Zonovan Knight", "RB", null, "{}");
        long wrong = player("Bam Knight", "RB", null, "{'sleeper':'77','yahoo':'55'}");
        db.jdbc.update("INSERT INTO player_id_overrides VALUES ('sleeper', '77', ?, 'Known nickname')", right);
        assertThat(attach("""
                {"77":{"full_name":"Bam Knight","position":"RB","yahoo_id":"55"}}
                """)).isEqualTo(1);
        assertThat(ids(right)).isEqualTo(Map.of("sleeper", "77", "yahoo", "55"));
        assertThat(ids(wrong)).isEmpty();
    }

    @Test void aYahooIdOnTwoPlayersRecordsIsNeithers() throws Exception {
        long one = player("Josh Palmer", "WR", null, "{'sleeper':'77','yahoo':'500'}");
        long two = player("Mike Williams", "WR", null, "{}");
        attach("""
                {"77":{"full_name":"Josh Palmer","position":"WR","yahoo_id":500},
                 "78":{"full_name":"Mike Williams","position":"WR","yahoo_id":500}}
                """);
        assertThat(ids(one)).isEqualTo(Map.of("sleeper", "77"));
        assertThat(ids(two)).isEqualTo(Map.of("sleeper", "78"));
    }

    private int attach(String file) throws Exception {
        return crosswalk.attach(json.readTree(file)).rowsUpserted();
    }

    /** @param ids his stored ids as JSON, with single quotes for double ones */
    private long player(String name, String position, LocalDate born, String ids) {
        return db.jdbc.queryForObject("""
                INSERT INTO players (gsis_id, full_name, position, birth_date, external_ids)
                VALUES ('00-' || (SELECT count(*) FROM players), ?, ?, ?, CAST(? AS jsonb)) RETURNING id
                """, Long.class, name, position, born, ids.replace('\'', '"'));
    }

    private Map<String, String> ids(long player) throws Exception {
        Map<String, String> ids = new HashMap<>();
        json.readTree(db.jdbc.queryForObject("SELECT external_ids::text FROM players WHERE id = ?", String.class, player))
                .properties().forEach(id -> ids.put(id.getKey(), id.getValue().asString()));
        return ids;
    }
}
