package com.fantasykai.streamers;

import static com.fantasykai.scoring.StreamerStat.*;

import com.fantasykai.scoring.StreamerRules;
import com.fantasykai.scoring.StreamerStat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.ToDoubleFunction;
import java.util.stream.Collectors;
import java.util.stream.DoubleStream;

/**
 * Every defense's and kicker's recent games, and the model's inputs made from them. The backtest and the job both feed
 * it, a week at a time and oldest first, so what is fitted and what is served are worked out by the same code.
 *
 * @param <K> what a kicker is known by
 */
public final class StreamerForm<K> {

    /** A kicker's form is his own from this many games on, and his team's until then. */
    private static final int OWN_FORM_FROM = 3;

    private static final StreamerRules DEFAULT = StreamerRules.SLEEPER_DEFAULT;

    /** Degrees in Fahrenheit under this are cold. */
    private static final double COLD = 40;

    /** A starter plays at least this share of his defense's snaps, in percent... */
    private static final double STARTER_SNAPS = 50;
    /** ...over its last games, one he missed counting as none. */
    private static final int STARTER_GAMES = 8;

    /** What one offense did, from play-by-play: {@code PlayCounter} says what each is. */
    public record Plays(double dropbacks, double pressured, double gaps, double seconds) {}

    /**
     * One team's side of a game that is over: its defense's line, and what its offense gave away.
     *
     * @param plays null when no play-by-play is stored for the game
     */
    public record TeamGame(double[] defense, double sacksTaken, double interceptionsThrown, double passNet,
            double passPlays, Plays plays) {

        /** Adjusted net passing: yards after sacks, 20 for a touchdown, 45 off for an interception. */
        public static TeamGame of(double[] defense, double sacksTaken, double interceptions, double netPassYards,
                double passTouchdowns, double attempts) {
            return new TeamGame(defense, sacksTaken, interceptions,
                    netPassYards + 20 * passTouchdowns - 45 * interceptions, attempts + sacksTaken, null);
        }

        public TeamGame with(Plays of) {
            return new TeamGame(defense, sacksTaken, interceptionsThrown, passNet, passPlays, of);
        }
    }

    /**
     * What is known beforehand about one team's game. NaN is not known, never 0.
     *
     * @param spread points this team is favored by
     * @param wind   miles an hour; ignored indoors, as are the next two
     * @param temp   Fahrenheit
     * @param rain   the chance of rain or snow, 0 to 1
     */
    public record Matchup(boolean home, double spread, double total, boolean indoors, double wind, double temp,
            double rain) {

        public Matchup(boolean home, double spread, double total, boolean indoors, double wind) {
            this(home, spread, total, indoors, wind, Double.NaN, Double.NaN);
        }

        double expected() {
            return total / 2 + spread / 2;
        }

        double opponentExpected() {
            return total / 2 - spread / 2;
        }
    }

    /** @param kicker whether kicking is his position, and not a punter filling in */
    public record Kicks<K>(K who, boolean kicker, double[] line) {}

    private final double halfLife;
    private final Map<String, List<TeamGame>> games = new HashMap<>();
    private final Map<String, List<double[]>> teamKicks = new HashMap<>();
    private final Map<K, List<double[]>> ownKicks = new HashMap<>();
    private final Map<String, K> lastKicker = new HashMap<>();

    public StreamerForm(double halfLife) {
        this.halfLife = halfLife;
    }

    public void played(String team, TeamGame game) {
        games.computeIfAbsent(team, t -> new ArrayList<>()).addFirst(game);
    }

    public void kicked(String team, Kicks<K> kicks) {
        lastKicker.put(team, kicks.who());
        teamKicks.computeIfAbsent(team, t -> new ArrayList<>()).addFirst(kicks.line());
        ownKicks.computeIfAbsent(kicks.who(), k -> new ArrayList<>()).addFirst(kicks.line());
    }

    /**
     * Whose game it was: the kicker with the most kicks, or, when nobody kicked at all, the last one, who then scored
     * nothing. Null when only a punter filled in, which says nothing about a kicker, or no kicker is known yet.
     */
    public Kicks<K> kickerOf(String team, List<Kicks<K>> all) {
        if (all.isEmpty()) {
            K last = lastKicker.get(team);
            return last == null ? null : new Kicks<>(last, true, new double[StreamerStat.COUNT]);
        }
        return all.stream().filter(Kicks::kicker)
                .max(Comparator.comparingDouble(k -> tries(k.line()) + extra(k.line()))).orElse(null);
    }

    public K lastKicker(String team) {
        return lastKicker.get(team);
    }

    /**
     * In {@link StreamerModel#DEFENSE_INPUTS}' order. Null when either team has no game yet.
     *
     * @param startersOut how many of {@link #starters} are known to be out; NaN when nobody can say
     */
    public double[] defense(String team, String opponent, Matchup game, double startersOut) {
        double[] known = defense(team, opponent, game);
        if (known == null) {
            return null;
        }
        List<TeamGame> own = games.get(team);
        List<TeamGame> them = games.get(opponent);
        double[] more = {rate(them, Plays::pressured, Plays::dropbacks), rate(them, Plays::seconds, Plays::gaps),
            rate(own, Plays::seconds, Plays::gaps), game.indoors() ? 1 : 0, game.indoors() ? 0 : game.wind(),
            game.indoors() ? 0 : Math.max(0, COLD - game.temp()), game.indoors() ? 0 : game.rain(), startersOut};
        return DoubleStream.concat(Arrays.stream(known), Arrays.stream(more)).toArray();
    }

    /** The first nine of them, which is all {@code streamers-v1} and {@code v2} knew. */
    public double[] defense(String team, String opponent, Matchup game) {
        List<TeamGame> own = games.get(team);
        List<TeamGame> them = games.get(opponent);
        if (own == null || them == null) {
            return null;
        }
        return new double[] {game.opponentExpected(), game.spread(), game.home() ? 1 : 0,
                form(them, TeamGame::sacksTaken), form(them, TeamGame::interceptionsThrown),
                form(them, TeamGame::passNet) / form(them, TeamGame::passPlays),
                form(own, g -> g.defense()[SACKS.ordinal()]), form(own, g -> g.defense()[INTERCEPTIONS.ordinal()]),
                form(own, g -> DEFAULT.defense(g.defense()).total())};
    }

    /** In {@link StreamerModel#KICKER_INPUTS}' order. Null when neither he nor his team has kicked yet. */
    public double[] kicker(String team, K kicker, Matchup game) {
        List<double[]> his = ownKicks.getOrDefault(kicker, List.of());
        List<double[]> form = his.size() >= OWN_FORM_FROM ? his : teamKicks.getOrDefault(team, List.of());
        if (form.isEmpty()) {
            return null;
        }
        return new double[] {game.expected(), game.total(), game.indoors() ? 1 : 0, game.indoors() ? 0 : game.wind(),
                game.home() ? 1 : 0, form(form, StreamerForm::tries), form(form, line -> DEFAULT.kicker(line).total())};
    }

    public static double tries(double[] line) {
        double tries = 0;
        for (int d = 0; d < DISTANCES; d++) {
            tries += line[madeFrom(d).ordinal()] + line[missedFrom(d).ordinal()];
        }
        return tries;
    }

    public static double extra(double[] line) {
        return line[PAT_MADE.ordinal()] + line[PAT_MISSED.ordinal()];
    }

    /**
     * A defense's starters, from who played in its last games.
     *
     * @param newestFirst each man's share of the snaps, in percent; a game nobody has the snaps of is skipped
     */
    public static <T> Set<T> starters(List<Map<T, Double>> newestFirst) {
        List<Map<T, Double>> last = newestFirst.stream().limit(STARTER_GAMES).filter(game -> !game.isEmpty()).toList();
        Map<T, Double> shares = new HashMap<>();
        last.forEach(game -> game.forEach((man, share) -> shares.merge(man, share, Double::sum)));
        return shares.entrySet().stream().filter(e -> e.getValue() / last.size() >= STARTER_SNAPS).map(Map.Entry::getKey)
                .collect(Collectors.toSet());
    }

    /** One count over another across the same games as {@link #form}. NaN when none of them has its plays stored. */
    private double rate(List<TeamGame> past, ToDoubleFunction<Plays> top, ToDoubleFunction<Plays> bottom) {
        double a = 0;
        double b = 0;
        for (int age = 0; age < Math.min(past.size(), StreamerModel.FORM_GAMES); age++) {
            Plays plays = past.get(age).plays();
            if (plays != null) {
                double weight = Math.pow(0.5, age / halfLife);
                a += weight * top.applyAsDouble(plays);
                b += weight * bottom.applyAsDouble(plays);
            }
        }
        return b == 0 ? Double.NaN : a / b;
    }

    private <T> double form(List<T> past, ToDoubleFunction<T> stat) {
        return StreamerModel.form(past.stream().limit(StreamerModel.FORM_GAMES).map(stat::applyAsDouble).toList(),
                halfLife);
    }
}
