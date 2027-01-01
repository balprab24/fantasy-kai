package com.fantasykai.leagues;

import java.net.URI;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

/**
 * ESPN's public leagues, through the read-only API its own site uses. No sign-in is sent and none is asked for, so a
 * private league stays private: its member saves it to a file instead ({@link EspnUpload}).
 *
 * <p>An import or a sync is one call, and spends one unit of the shared budget in {@link LeagueLimits}.
 */
@Component
public class EspnLeagueProvider implements LeagueProvider {

    public static final String PLATFORM = "espn";

    /** A page of ESPN's with the league in its address, on any of its fantasy hosts. */
    private static final Pattern PAGE = Pattern.compile("(?:https?://)?(?:[a-z0-9-]+\\.){0,4}espn\\.com/\\S*",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern ID_IN_PAGE =
            Pattern.compile("(?:[?&#]leagueId=|/leagues/)(\\d+)(?![^&#/?])", Pattern.CASE_INSENSITIVE);
    private static final Pattern ID = Pattern.compile("\\d{1,10}");

    private static final String LEAGUE = "/apis/v3/games/ffl/seasons/%d/segments/0/leagues/%s"
            + "?view=mSettings&view=mTeam&view=mRoster&view=mMatchup&view=mStatus";

    private final LeagueHttp http;
    private final LeagueLimits limits;
    private final EspnLeagueParser parser;
    private final LeagueProperties props;

    public EspnLeagueProvider(LeagueHttp http, LeagueLimits limits, EspnLeagueParser parser, LeagueProperties props) {
        this.http = http;
        this.limits = limits;
        this.parser = parser;
        this.props = props;
    }

    @Override
    public String platform() {
        return PLATFORM;
    }

    @Override
    public String label() {
        return "ESPN";
    }

    /**
     * The league id a member meant. The link itself is never requested: only its digits leave here, in an address of
     * our own.
     *
     * @throws IllegalArgumentException when there is no id in it that ESPN could have given out
     */
    static String leagueId(String linkOrId) {
        String text = linkOrId == null ? "" : linkOrId.strip();
        if (PAGE.matcher(text).matches()) {
            Matcher id = ID_IN_PAGE.matcher(text);
            text = id.find() ? id.group(1) : "";
        }
        if (ID.matcher(text).matches()) {
            long id = Long.parseLong(text);
            if (id >= 1 && id <= EspnLeagueParser.MAX_ID) {
                return String.valueOf(id);
            }
        }
        throw new IllegalArgumentException("That is not an ESPN league. Paste the link to your league's page, or its number.");
    }

    @Override
    public Reading read(String externalLeagueId, int season) {
        String id = leagueId(externalLeagueId);
        limits.espnCall();
        JsonNode league;
        try {
            league = http.get(URI.create(props.espnBaseUrl() + LEAGUE.formatted(season, id)), props.espnMaxBodyBytes(),
                    EspnJson::league);
        } catch (LeagueStatusException e) {
            if (e.status() == 401) {
                throw new LeaguePrivateException();
            }
            throw e;
        }
        if (league.isNull()) {
            throw new LeagueNotFoundException("ESPN has no " + season + " football league with the number " + id + ".");
        }
        Reading reading;
        try {
            reading = parser.parse(league);
        } catch (LeagueDataException e) {
            throw new LeagueDataException("We couldn't read ESPN's answer for this league. " + e.getMessage(), e);
        }
        if (!reading.snapshot().externalLeagueId().equals(id) || reading.snapshot().season() != season) {
            throw new LeagueDataException("ESPN answered with another league.");
        }
        return reading;
    }
}
