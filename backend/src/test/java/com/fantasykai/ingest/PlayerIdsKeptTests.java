package com.fantasykai.ingest;

import static org.assertj.core.api.Assertions.assertThat;

import com.fantasykai.projections.ProjectionDatabase;
import java.io.IOException;
import java.io.StringReader;
import java.net.URI;
import java.time.Duration;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * The morning's player pull and the evening's Sleeper pull write the same column. These run both, in the
 * order a day does, because each was right by itself while the pair lost every Sleeper id from 6:00 AM to
 * 8:00 PM.
 */
class PlayerIdsKeptTests {

    private static final String CHASE = "00-0036900";
    private static final String ROOKIE = "00-0040001";

    private final ObjectMapper json = new ObjectMapper();
    private final ProjectionDatabase db = ProjectionDatabase.get();
    private final SleeperCrosswalk sleeper = new SleeperCrosswalk(json, db.jdbc);
    private String file;

    private final PlayerIngestor nflverse = new PlayerIngestor(new NflverseClient(new IngestProperties(
            "https://nflverse.invalid", null, null, 2024, "-", false, false, false, Duration.ofMinutes(3))) {
        @Override
        public <T> List<T> read(String baseUrl, String release, String asset, Set<String> required,
                Function<CSVRecord, T> mapper) {
            try (CSVParser parser = CSVFormat.DEFAULT.builder().setHeader().setSkipHeaderRecord(true).get()
                    .parse(new StringReader(file))) {
                verifyHeader(URI.create("test:" + asset), parser.getHeaderMap().keySet(), required);
                return parser.stream().map(mapper).filter(Objects::nonNull).toList();
            } catch (IOException e) {
                throw new IngestException(asset, e);
            }
        }
    }, db.jdbc, json);

    @BeforeEach
    void reset() {
        db.reset();
    }

    @Test
    void theMorningPullKeepsTheSleeperAndYahooIds() {
        morning(CHASE + ",Ja'Marr Chase,WR,CIN,ACT,2000-03-01,4362628,ChasJa00,53434,CHA694469");
        evening("""
                {"7564":{"full_name":"Ja'Marr Chase","position":"WR","espn_id":4362628,"yahoo_id":33393}}
                """);
        String all = """
                {"espn":"4362628","pfr":"ChasJa00","nfl":"53434","esb":"CHA694469","sleeper":"7564","yahoo":"33393"}""";
        assertThat(ids(CHASE)).isEqualTo(json.readTree(all));

        morning(CHASE + ",Ja'Marr Chase,WR,CIN,ACT,2000-03-01,4362628,ChasJa00,53434,CHA694469");
        assertThat(ids(CHASE)).isEqualTo(json.readTree(all));
    }

    /** Its own ids are still nflverse's to change, and one it stops sending goes, as it always did. */
    @Test
    void theMorningPullStillReplacesAndRemovesItsOwnIds() {
        morning(CHASE + ",Ja'Marr Chase,WR,CIN,ACT,2000-03-01,4362628,ChasJa00,53434,CHA694469");
        evening("""
                {"7564":{"full_name":"Ja'Marr Chase","position":"WR"}}
                """);

        morning(CHASE + ",Ja'Marr Chase,WR,CIN,ACT,2000-03-01,999,ChasJa00,,");
        assertThat(ids(CHASE)).isEqualTo(json.readTree("""
                {"espn":"999","pfr":"ChasJa00","sleeper":"7564"}"""));
    }

    /**
     * A wrong match has to be put right without the wipe that used to do it. Only one Josh Allen was in
     * nflverse's file on the first day, so the name gave him the other one's id.
     */
    @Test
    void aWrongMatchKeptOvernightIsCorrectedTheNextEvening() {
        String rookies = """
                {"9001":{"full_name":"Josh Allen","position":"WR","birth_date":"2004-05-05","yahoo_id":1}}
                """;
        morning(CHASE + ",Josh Allen,WR,CIN,ACT,2000-03-01,,,,");
        evening(rookies);
        assertThat(ids(CHASE).path("sleeper").asString()).isEqualTo("9001");

        morning(CHASE + ",Josh Allen,WR,CIN,ACT,2000-03-01,,,,\n" + ROOKIE + ",Josh Allen,WR,BUF,ACT,2004-05-05,,,,");
        assertThat(ids(CHASE).path("sleeper").asString()).as("kept overnight, right or wrong").isEqualTo("9001");
        evening(rookies);
        assertThat(ids(CHASE)).isEqualTo(json.readTree("{}"));
        assertThat(ids(ROOKIE)).isEqualTo(json.readTree("{\"sleeper\":\"9001\",\"yahoo\":\"1\"}"));
    }

    private void morning(String rows) {
        file = "gsis_id,display_name,position,latest_team,status,birth_date,espn_id,pfr_id,nfl_id,esb_id\n" + rows + "\n";
        nflverse.ingest(2026);
    }

    private void evening(String players) {
        sleeper.attach(json.readTree(players));
    }

    private JsonNode ids(String gsis) {
        return json.readTree(db.jdbc.queryForObject(
                "SELECT external_ids::text FROM players WHERE gsis_id = ?", String.class, gsis));
    }
}
