package com.fantasykai.ingest;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Set;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.OptionalLong;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Attaches independently matched Sleeper and Yahoo identities, from the player file
 * {@link SleeperIngestor} fetched. Makes no request of its own.
 *
 * <p><strong>Every record is matched from the start, every time.</strong> A stored Sleeper id is not
 * evidence for itself: {@link PlayerIngestor} keeps these ids from one day to the next, so a wrong one
 * looked up first would match itself again every evening and never be put right.
 *
 * <p>A player whose record is found gets the ids on it. A stored id comes off him when the file says it is
 * somebody else's: the record is another player's, or has another name, or has a name two of ours share, or
 * is one of two that both claim to be him. An id the file does not list stays, because nothing says it is
 * wrong, and half a file must not cost the other half of the players their ids.
 */
@Component
public class SleeperCrosswalk {

    private static final Logger log = LoggerFactory.getLogger(SleeperCrosswalk.class);

    /** Both ids as they should now be; a null takes that one off. Everybody else's ids are left alone. */
    private static final String SET_IDS = """
            UPDATE players
               SET external_ids = (external_ids - 'sleeper' - 'yahoo') || jsonb_strip_nulls(
                       jsonb_build_object('sleeper', CAST(? AS text), 'yahoo', CAST(? AS text))),
                   updated_at = now()
             WHERE id = ?
            """;

    private final ObjectMapper json;
    private final JdbcTemplate jdbc;

    public SleeperCrosswalk(ObjectMapper json, JdbcTemplate jdbc) {
        this.json = json;
        this.jdbc = jdbc;
    }

    /** @param snapshot Sleeper's whole player file; the caller supplies the transaction */
    IngestResult attach(JsonNode snapshot) {
        if (!snapshot.isObject()) throw new IngestException("Sleeper player response is not an object");
        List<PlayerMatcher.Player> players = jdbc.query(
                "SELECT id, gsis_id, full_name, position, birth_date, external_ids::text FROM players",
                (rs, n) -> {
                    Map<String, String> ids = new HashMap<>();
                    try {
                        json.readTree(rs.getString("external_ids")).properties().forEach(entry -> {
                            if (!entry.getValue().isNull()) ids.put(entry.getKey(), entry.getValue().asString(""));
                        });
                    } catch (JacksonException e) {
                        throw new IngestException("Invalid stored player identities", e);
                    }
                    return new PlayerMatcher.Player(rs.getLong("id"), rs.getString("gsis_id"),
                            rs.getString("full_name"), rs.getString("position"),
                            rs.getObject("birth_date", LocalDate.class), ids);
                });
        // Stable GSIS keys make the reviewed exceptions portable across databases.
        seedOverride("11068", "00-0038839", "Mitchell/Mitch Tinsley; WR and birth date agree");
        seedOverride("8122", "00-0037157", "Bam/Zonovan Knight; RB and birth date agree");
        seedOverride("8489", "00-0037292", "Andrew/Drew Ogletree; TE and birth date agree");
        seedOverride("13324", "00-0040879", "Matthew/Matt Hibner; TE and birth date agree");
        Map<String, Long> overrides = new HashMap<>();
        jdbc.query("SELECT platform, external_id, player_id FROM player_id_overrides", rs -> {
            overrides.put(rs.getString("platform") + ":" + rs.getString("external_id"), rs.getLong("player_id"));
        });
        PlayerMatcher matcher = new PlayerMatcher(
                players.stream().map(SleeperCrosswalk::withoutSleeperId).toList(), overrides);
        Map<Long, List<Map.Entry<String, JsonNode>>> matches = new HashMap<>();
        Set<String> matched = new HashSet<>();
        snapshot.properties().forEach(entry -> {
            JsonNode data = entry.getValue();
            var hit = matcher.match(new PlayerMatcher.Identity("sleeper", entry.getKey(),
                    value(data, "gsis_id"), value(data, "espn_id"), name(data),
                    value(data, "position"), date(value(data, "birth_date"))));
            if (hit.isPresent()) {
                matches.computeIfAbsent(hit.getAsLong(), ignored -> new ArrayList<>()).add(entry);
                matched.add(entry.getKey());
            }
        });
        // Never let iteration order choose between two provider records for one player.
        Map<Long, Map.Entry<String, JsonNode>> records = new HashMap<>();
        matches.forEach((id, entries) -> {
            if (entries.size() == 1) records.put(id, entries.getFirst());
        });
        // A record nobody matched today is still his while it has his name and no other player of ours does. On
        // 2026-12-27 Sleeper had another position and another birth date for two players, and both were right.
        for (var player : players) {
            String stored = player.externalIds().get("sleeper");
            if (stored == null || matched.contains(stored) || matches.containsKey(player.id())) continue;
            JsonNode data = snapshot.get(stored);
            if (data == null) continue;
            // No name at all is a file we can't read, not somebody else.
            if (name(data).isEmpty() || matcher.onlyOneNamed(name(data)).equals(OptionalLong.of(player.id()))) {
                records.put(player.id(), Map.entry(stored, data));
            }
        }
        Map<String, Integer> yahooOwners = new HashMap<>();
        records.values().forEach(entry -> {
            String yahoo = value(entry.getValue(), "yahoo_id");
            if (yahoo != null) yahooOwners.merge(yahoo, 1, Integer::sum);
        });
        Set<String> listedYahoo = new HashSet<>();
        snapshot.forEach(data -> listedYahoo.add(value(data, "yahoo_id")));

        List<Object[]> updates = new ArrayList<>();
        int removed = 0;
        for (var player : players) {
            var entry = records.get(player.id());
            String storedSleeper = player.externalIds().get("sleeper");
            String storedYahoo = player.externalIds().get("yahoo");
            String sleeper = entry != null ? entry.getKey()
                    : storedSleeper != null && snapshot.has(storedSleeper) ? null : storedSleeper;
            String yahoo = entry == null ? null : value(entry.getValue(), "yahoo_id");
            if (yahoo != null) {
                if (yahooOwners.get(yahoo) != 1) yahoo = null; // two players' records claim it
            } else if (!listedYahoo.contains(storedYahoo)) {
                yahoo = storedYahoo;
            }
            if (Objects.equals(sleeper, storedSleeper) && Objects.equals(yahoo, storedYahoo)) continue;
            updates.add(new Object[] {sleeper, yahoo, player.id()});
            if (sleeper == null && storedSleeper != null) removed++;
        }
        jdbc.batchUpdate(SET_IDS, updates);
        log.info("sleeper crosswalk: {} read, {} matched; {} players' ids changed, {} of them left without a Sleeper id",
                snapshot.size(), records.size(), updates.size(), removed);
        return new IngestResult(SleeperIngestor.SOURCE, snapshot.size(), records.size(), snapshot.size() - records.size());
    }

    private static PlayerMatcher.Player withoutSleeperId(PlayerMatcher.Player player) {
        Map<String, String> ids = new HashMap<>(player.externalIds());
        ids.remove("sleeper");
        return new PlayerMatcher.Player(player.id(), player.gsisId(), player.name(), player.position(),
                player.birthDate(), ids);
    }

    private void seedOverride(String sleeper, String gsis, String reason) {
        jdbc.update("""
                INSERT INTO player_id_overrides (platform, external_id, player_id, reason)
                SELECT 'sleeper', ?, id, ? FROM players WHERE gsis_id = ?
                ON CONFLICT DO NOTHING
                """, sleeper, reason, gsis);
    }

    private static String name(JsonNode data) {
        String name = value(data, "full_name");
        return name != null ? name
                : (data.path("first_name").asString("") + " " + data.path("last_name").asString("")).trim();
    }

    private static String value(JsonNode data, String key) {
        JsonNode value = data.get(key);
        return value == null || value.asString("").isBlank() ? null : value.asString("").trim();
    }

    private static LocalDate date(String value) {
        if (value == null) return null;
        try { return LocalDate.parse(value); }
        catch (DateTimeParseException e) { return null; }
    }
}
