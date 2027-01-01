package com.fantasykai.leagues;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/** The files in {@code src/test/resources/espn/}, whole: every one is made up or ESPN's own defaults. */
final class EspnFixtures {

    static final String LEAGUE = "1234567";

    /** Everything about people and points in {@code league.json}. None of it may be stored, sent back or logged. */
    static final String[] PRIVATE = {"Quillfeather", "Brackenmoor", "Thistlewood", "fixture_person", "00000000-0000-4000-8000",
        "Fixture Nobody We Know", "212.4", "1203.4", "3011"};

    private EspnFixtures() {}

    /** A fresh copy every time, to change one thing in. */
    static ObjectNode file(String name) {
        try (InputStream in = EspnFixtures.class.getResourceAsStream("/espn/" + name)) {
            return (ObjectNode) JsonMapper.shared().readTree(in);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    static ObjectNode league() {
        return file("league.json");
    }

    static InputStream stream(Object json) {
        return new ByteArrayInputStream(bytes(json));
    }

    static byte[] bytes(Object json) {
        return json.toString().getBytes(StandardCharsets.UTF_8);
    }
}
