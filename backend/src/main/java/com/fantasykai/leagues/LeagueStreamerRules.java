package com.fantasykai.leagues;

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

    /** @param unmodeled {@code leagues.unmodeled_scoring}, which keeps every setting a ruleset has no place for */
    static LeagueStreamerRules of(ObjectMapper json, String unmodeled) {
        Map<String, Double> settings = new HashMap<>();
        json.readTree(unmodeled).path("scoring").properties()
                .forEach(e -> settings.put(e.getKey(), e.getValue().asDouble(0)));
        return of(settings);
    }

    static LeagueStreamerRules of(Map<String, Double> settings) {
        StreamerRules own = StreamerRules.fromSleeper(settings);
        return new LeagueStreamerRules(
                own.scoresKickers() ? own : StreamerRules.SLEEPER_DEFAULT, own.scoresKickers(),
                own.scoresDefenses() ? own : StreamerRules.SLEEPER_DEFAULT, own.scoresDefenses());
    }
}
