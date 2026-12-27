package com.fantasykai.leagues;

import com.fantasykai.leagues.LeagueRepository.LeagueRow;
import com.fantasykai.scoring.StreamerRules;
import java.util.HashMap;
import java.util.Map;
import tools.jackson.databind.ObjectMapper;

/**
 * How a league scores kickers and defenses. Each side is the league's own when it pays anything for it, and Sleeper's
 * defaults when it does not, because a league with no kickers can still ask who the good ones are.
 *
 * @param kickersOwn whether {@code kickers} is the league's
 */
public record LeagueStreamerRules(StreamerRules kickers, boolean kickersOwn, StreamerRules defenses,
        boolean defensesOwn) {

    public static final LeagueStreamerRules DEFAULT =
            new LeagueStreamerRules(StreamerRules.SLEEPER_DEFAULT, false, StreamerRules.SLEEPER_DEFAULT, false);

    /** A stored league's, from {@code leagues.unmodeled_scoring}: it keeps every setting a ruleset has no place for. */
    static LeagueStreamerRules of(ObjectMapper json, LeagueRow league) {
        Map<String, Double> settings = new HashMap<>();
        json.readTree(league.unmodeled()).path("scoring").properties()
                .forEach(e -> settings.put(e.getKey(), e.getValue().asDouble(0)));
        return of(EspnLeagueProvider.PLATFORM.equals(league.platform())
                ? StreamerRules.fromEspn(settings) : StreamerRules.fromSleeper(settings));
    }

    /** Whether the settings of a league on this platform are scored from there, and so are not "not scored". */
    static boolean reads(String platform, String key) {
        return EspnLeagueProvider.PLATFORM.equals(platform) ? StreamerRules.readsEspn(key) : StreamerRules.reads(key);
    }

    static LeagueStreamerRules of(Map<String, Double> sleeperSettings) {
        return of(StreamerRules.fromSleeper(sleeperSettings));
    }

    static LeagueStreamerRules of(StreamerRules own) {
        return new LeagueStreamerRules(
                own.scoresKickers() ? own : StreamerRules.SLEEPER_DEFAULT, own.scoresKickers(),
                own.scoresDefenses() ? own : StreamerRules.SLEEPER_DEFAULT, own.scoresDefenses());
    }
}
