package com.fantasykai.leagues;

import com.fantasykai.leagues.LeagueProvider.Reading;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;

/**
 * A league a member saved from ESPN and sent us, for a private one we cannot read ourselves.
 *
 * <p>Anybody can send anything, so it is read here and not by the framework: no more than the cap is ever taken in,
 * and only the fields we use become objects ({@link EspnJson}). Our own site takes the rest out, and the real names,
 * before it sends the file; a file that still has them is read the same way, and they go nowhere.
 */
@Component
class EspnUpload {

    static final int MAX_BYTES = 1_048_576;

    /** @param myTeamExternalId the team the member says is theirs; null when they did not */
    record File(Reading reading, String myTeamExternalId) {}

    private final EspnLeagueParser parser;

    EspnUpload(EspnLeagueParser parser) {
        this.parser = parser;
    }

    File read(HttpServletRequest request) {
        if (request.getContentLengthLong() > MAX_BYTES) {
            throw LeagueFileException.tooLarge(MAX_BYTES);
        }
        byte[] body;
        try {
            // One past the cap, for a request that did not say how long it is.
            body = request.getInputStream().readNBytes(MAX_BYTES + 1);
        } catch (IOException e) {
            throw LeagueFileException.unreadable("The file did not arrive in one piece. Try again.");
        }
        if (body.length > MAX_BYTES) {
            throw LeagueFileException.tooLarge(MAX_BYTES);
        }
        try {
            JsonNode upload = EspnJson.upload(body);
            JsonNode team = upload.path("myTeamExternalId");
            return new File(parser.parse(upload.path("league")), team.isString() ? team.asString() : null);
        } catch (LeagueDataException e) {
            throw LeagueFileException.unreadable("That file is not an ESPN league we can read. " + e.getMessage());
        } catch (JacksonException e) {
            throw LeagueFileException.unreadable("That file is not an ESPN league. It is not JSON.");
        }
    }
}
