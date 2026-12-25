package com.fantasykai.projection;

import static com.fantasykai.projection.StreamerData.n;
import static com.fantasykai.projection.StreamerData.today;

import com.fantasykai.projection.StreamerData.Slot;
import com.fantasykai.projections.AvailabilityRules;
import com.fantasykai.projections.AvailabilityStatus;
import com.fantasykai.signals.WeekSignals;
import java.io.IOException;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Who was known to be out before each game, from the week's roster and injury report. */
final class StreamerAbsences {

    static final double STARTER = .5;

    private record Man(String id, int season, int week) {}

    private record Listed(String team, String status) {

        boolean active() {
            return "ACT".equals(status) || "INA".equals(status);
        }
    }

    private final Map<Man, Listed> rosters = new HashMap<>();
    private final Map<Man, AvailabilityStatus> reports = new HashMap<>();
    private final Map<Slot, String> threwMost = new HashMap<>();
    private final Map<Slot, Double> mostPasses = new HashMap<>();
    /** The share of the defense's snaps each man played. */
    private final Map<Slot, Map<String, Double>> defenders = new HashMap<>();

    /** Reads through {@code data}, so the report fingerprints these files too. */
    static StreamerAbsences load(StreamerData data, Path cache, int from, int to) throws IOException {
        StreamerAbsences out = new StreamerAbsences();
        Map<String, String> ids = new HashMap<>();
        data.each(cache.resolve("players.csv"), r -> {
            if (!r.get("pfr_id").isBlank()) {
                ids.put(r.get("pfr_id"), r.get("gsis_id"));
            }
        });
        for (int season = StreamerData.HISTORY; season <= to; season++) {
            int of = season;
            data.each(cache.resolve("stats_player_week_" + season + ".csv"), r -> {
                if ("REG".equals(r.get("season_type")) && "QB".equals(r.get("position")) && n(r, "attempts") > 0) {
                    Slot slot = new Slot(of, (int) n(r, "week"), today(r.get("team")));
                    if (n(r, "attempts") > mostPasses(out, slot)) {
                        out.mostPasses.put(slot, n(r, "attempts"));
                        out.threwMost.put(slot, r.get("player_id"));
                    }
                }
            });
            data.each(cache.resolve("snap_counts_" + season + ".csv"), r -> {
                String id = ids.get(r.get("pfr_player_id"));
                if ("REG".equals(r.get("game_type")) && id != null && n(r, "defense_pct") > 0) {
                    out.defenders.computeIfAbsent(new Slot(of, (int) n(r, "week"), today(r.get("team"))),
                            s -> new HashMap<>()).put(id, n(r, "defense_pct"));
                }
            });
        }
        for (int season = from; season <= to; season++) {
            int of = season;
            data.each(cache.resolve("roster_weekly_" + season + ".csv"), r -> {
                if ("REG".equals(r.get("game_type"))) {
                    String team = today(InjuryData.TEAM_2015.getOrDefault(r.get("team"), r.get("team")));
                    out.rosters.merge(new Man(r.get("gsis_id"), of, (int) n(r, "week")), new Listed(team, r.get("status")),
                            (first, second) -> first.active() && !second.active() ? first : second);
                }
            });
            data.each(cache.resolve("injuries_" + season + ".csv"), r -> {
                if ("REG".equals(r.get("game_type"))) {
                    out.reports.merge(new Man(r.get("gsis_id"), of, (int) n(r, "week")),
                            AvailabilityRules.classify("ACT", r.get("report_status")),
                            (a, b) -> a.compareTo(b) >= 0 ? a : b);
                }
            });
        }
        return out;
    }

    private static double mostPasses(StreamerAbsences out, Slot slot) {
        return out.mostPasses.getOrDefault(slot, 0.0);
    }

    private boolean out(String player, Slot game) {
        Man man = new Man(player, game.season(), game.week());
        Listed listed = rosters.get(man);
        if (listed == null || !listed.team().equals(game.team())) {
            return false;
        }
        String roster = SignalData.RESERVE_BEFORE_2021.contains(listed.status()) ? "RES" : listed.status();
        AvailabilityStatus status = AvailabilityRules.classify(roster, null);
        return WeekSignals.out(status == AvailabilityStatus.AVAILABLE ? reports.getOrDefault(man, status) : status);
    }

    /** @param before the team's games before this one, newest first */
    boolean quarterbackOut(Slot game, List<Slot> before) {
        return WeekSignals.regularQuarterback(before.stream().map(threwMost::get).toList())
                .filter(regular -> out(regular, game)).isPresent();
    }

    int startersOut(Slot game, List<Slot> before) {
        List<Slot> last = before.stream().limit(WeekSignals.REGULAR_FROM_GAMES).toList();
        Map<String, Double> share = new HashMap<>();
        last.forEach(slot -> defenders.getOrDefault(slot, Map.of()).forEach((man, pct) -> share.merge(man, pct, Double::sum)));
        return (int) share.entrySet().stream().filter(e -> e.getValue() / last.size() >= STARTER)
                .filter(e -> out(e.getKey(), game)).count();
    }
}
