package com.fantasykai.leagues;

import java.io.InputStream;
import java.util.Map;
import tools.jackson.core.JacksonException;
import tools.jackson.core.JsonParser;
import tools.jackson.core.JsonToken;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.JsonNodeFactory;
import tools.jackson.databind.node.NullNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * An ESPN league document, read down to the fields we use.
 *
 * <p>Two reasons, one for each way in. ESPN's own answer is mostly players' news, ranks and stats: 11 MB for a league
 * of 12, and 18 KB of it is ours. And a file can come from anybody. So the parser is told what to keep, and
 * <strong>everything else is skipped without becoming anything</strong>: the members and their real names, the owners'
 * account ids, stats, projections, and whatever else is in there. What is kept has a most it can be.
 *
 * <p>A value of the wrong kind is kept as a null, so "not there" and "not that" are one case for
 * {@link EspnLeagueParser}, which says what is missing.
 */
final class EspnJson {

    /** What to keep at one place in the document. */
    private sealed interface Shape {}

    /** These fields of an object. */
    private record Fields(Map<String, Shape> fields) implements Shape {}

    /** Every item of a list, up to {@code max} of them. */
    private record Items(int max, Shape item) implements Shape {}

    /** Every field of an object whose names are numbers: lineup slots, positions, weeks. */
    private record Numbered(int max, Shape item) implements Shape {}

    /** A number, a text or a yes or no. */
    private record Value() implements Shape {}

    private static final Shape VALUE = new Value();
    /** Longer than any name we store, which is cut at 128 characters. */
    private static final int MAX_TEXT = 1_000;

    private static final Shape SIDE = new Fields(Map.of("teamId", VALUE));

    private static final Fields LEAGUE = new Fields(Map.of(
            "gameId", VALUE, "id", VALUE, "seasonId", VALUE, "scoringPeriodId", VALUE,
            "settings", new Fields(Map.of(
                    "name", VALUE, "size", VALUE,
                    "draftSettings", new Fields(Map.of("keeperCount", VALUE)),
                    "rosterSettings", new Fields(Map.of("lineupSlotCounts", new Numbered(100, VALUE))),
                    "scheduleSettings", new Fields(Map.of("matchupPeriodCount", VALUE, "playoffTeamCount", VALUE,
                            "matchupPeriods", new Numbered(100, new Items(30, VALUE)))),
                    "scoringSettings", new Fields(Map.of("scoringType", VALUE,
                            "scoringItems", new Items(500, new Fields(Map.of("statId", VALUE, "points", VALUE,
                                    "pointsOverrides", new Numbered(100, VALUE)))))))),
            "teams", new Items(32, new Fields(Map.of("id", VALUE, "name", VALUE, "location", VALUE, "nickname", VALUE,
                    "record", new Fields(Map.of("overall", new Fields(Map.of("wins", VALUE, "losses", VALUE, "ties", VALUE,
                            "pointsFor", VALUE, "pointsAgainst", VALUE, "streakLength", VALUE, "streakType", VALUE)))),
                    "roster", new Fields(Map.of("entries",
                            new Items(100, new Fields(Map.of("playerId", VALUE, "lineupSlotId", VALUE)))))))),
            "schedule", new Items(1_000, new Fields(Map.of("matchupPeriodId", VALUE, "playoffTierType", VALUE,
                    "home", SIDE, "away", SIDE)))));

    /** What our own site sends: the league, and which of its teams is the member's. */
    private static final Fields UPLOAD = new Fields(Map.of("myTeamExternalId", VALUE, "league", LEAGUE));

    private static final JsonMapper JSON = JsonMapper.shared();
    private static final JsonNodeFactory NODES = JsonNodeFactory.instance;

    private EspnJson() {}

    /**
     * @return {@link NullNode} when the document is empty or not an object
     * @throws JacksonException when it is not JSON
     * @throws LeagueDataException when it is, with more of something than a league can have
     */
    static JsonNode league(InputStream body) {
        return read(JSON.createParser(body), LEAGUE);
    }

    static JsonNode upload(byte[] body) {
        return read(JSON.createParser(body), UPLOAD);
    }

    private static JsonNode read(JsonParser from, Shape shape) {
        try (JsonParser parser = from) {
            if (parser.nextToken() == null) {
                return NullNode.getInstance();
            }
            JsonNode kept = keep(parser, shape);
            if (parser.nextToken() != null) {
                throw new LeagueDataException("There is something after the end of the league.");
            }
            return kept;
        }
    }

    /** Leaves the parser on the last token of what it was on. */
    private static JsonNode keep(JsonParser parser, Shape shape) {
        JsonToken token = parser.currentToken();
        return switch (shape) {
            case Fields(Map<String, Shape> fields) when token == JsonToken.START_OBJECT -> {
                ObjectNode kept = NODES.objectNode();
                while (parser.nextToken() != JsonToken.END_OBJECT) {
                    String name = parser.currentName();
                    parser.nextToken();
                    Shape field = fields.get(name);
                    if (field == null) {
                        parser.skipChildren();
                    } else {
                        kept.set(name, keep(parser, field));
                    }
                }
                yield kept;
            }
            case Numbered(int max, Shape item) when token == JsonToken.START_OBJECT -> {
                ObjectNode kept = NODES.objectNode();
                while (parser.nextToken() != JsonToken.END_OBJECT) {
                    String name = parser.currentName();
                    parser.nextToken();
                    kept.set(name, keep(parser, item));
                    checkSize(kept.size(), max);
                }
                yield kept;
            }
            case Items(int max, Shape item) when token == JsonToken.START_ARRAY -> {
                ArrayNode kept = NODES.arrayNode();
                while (parser.nextToken() != JsonToken.END_ARRAY) {
                    kept.add(keep(parser, item));
                    checkSize(kept.size(), max);
                }
                yield kept;
            }
            case Value() -> value(parser, token);
            default -> {
                parser.skipChildren();
                yield NullNode.getInstance();
            }
        };
    }

    private static void checkSize(int size, int max) {
        if (size > max) {
            throw new LeagueDataException("It lists more than an ESPN league can have.");
        }
    }

    private static JsonNode value(JsonParser parser, JsonToken token) {
        return switch (token) {
            case VALUE_STRING -> {
                String text = parser.getString();
                yield NODES.stringNode(text.length() > MAX_TEXT ? text.substring(0, MAX_TEXT) : text);
            }
            // Never as a BigDecimal: writing "1e999999999" out in full is how a short text fills a machine.
            case VALUE_NUMBER_INT -> parser.getNumberType() == JsonParser.NumberType.BIG_INTEGER
                    ? NODES.numberNode(parser.getDoubleValue()) : NODES.numberNode(parser.getLongValue());
            case VALUE_NUMBER_FLOAT -> NODES.numberNode(parser.getDoubleValue());
            case VALUE_TRUE, VALUE_FALSE -> NODES.booleanNode(token == JsonToken.VALUE_TRUE);
            default -> {
                parser.skipChildren();
                yield NullNode.getInstance();
            }
        };
    }
}
