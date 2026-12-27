package com.fantasykai.streamers;

import static com.fantasykai.scoring.StreamerStat.*;

import com.fantasykai.scoring.StreamerRules;
import com.fantasykai.scoring.StreamerScore;
import com.fantasykai.scoring.StreamerStat;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.UnaryOperator;
import tools.jackson.databind.json.JsonMapper;

/**
 * Projects a kicker's or a defense's raw line from one game's inputs. Every number in it is fitted by
 * {@code scripts/backtest.sh} (docs/perf/streamers.md) and nobody edits one by hand. A stored projection names the
 * model it came from, so a new fit is a new file and a new id.
 *
 * @param halfLife       games until a past game counts half as much
 * @param defense        a fit for each stat that has one, on {@link #DEFENSE_INPUTS}
 * @param tdPerTakeaway  defensive touchdowns for each interception or fumble recovered
 * @param average        the league's average game, for the stats nothing predicts
 * @param pointsMisses   actual points allowed less projected, sorted: the spread a tier table is averaged over
 * @param yardsMisses    the same for yards
 * @param tries          field goal tries, on {@link #KICKER_INPUTS}
 * @param pats           extra point tries
 * @param made           of every try, the share made from each distance, in {@link StreamerStat}'s order
 * @param missed         the share missed from each distance; with {@code made} it adds up to 1
 * @param patMade        the share of extra points made
 * @param yards          yards of made field goals for each try, and the part past 30
 * @param defenseTypical the average of each input, which stands in for one that is not known, such as a line not out
 *                       yet. Null in {@code streamers-v1}, which was never given an unknown
 * @param kickerTypical  the same. Its wind is the average outdoors. A defense's is over every game, 0 indoors: the few
 *                       miles an hour between them are worth under a tenth of a point
 */
public record StreamerModel(String id, List<Integer> seasons, double halfLife, double penalty,
        Map<StreamerStat, Fit> defense, double tdPerTakeaway, Map<StreamerStat, Double> average,
        double[] pointsMisses, double[] yardsMisses, Fit tries, Fit pats, double[] made, double[] missed,
        double patMade, double[] yards, double[] defenseTypical, double[] kickerTypical) {

    /** The one production uses. */
    public static final String CURRENT = "streamers-v3";

    /** From the defense's side. Its opponent's numbers are what that offense gives up. */
    public static final List<String> DEFENSE_INPUTS = List.of("opponentPoints", "spread", "home",
            "sacksGivenUp", "interceptionsThrown", "opponentPassing", "sacks", "interceptions", "points",
            "pressureAllowed", "opponentPace", "ownPace", "indoors", "wind", "cold", "rain", "startersOut");

    public static final List<String> KICKER_INPUTS =
            List.of("teamPoints", "total", "indoors", "wind", "home", "tries", "points");

    /** What moves a projection off the average, in the order it is told. */
    public enum Reason {
        /** What the betting line says each side scores, and playing at home. */
        LINE,
        /** The sacks and interceptions the offense across from a defense gives up, and how well it passes. */
        OPPONENT,
        /** How often the opponent's quarterback has been hit or sacked. */
        PRESSURE,
        /** How long both offenses let the clock run between snaps. */
        PACE,
        /** The roof and the wind, and for a defense the cold and the rain too. */
        WEATHER,
        /** A defense's own starters who are known to be out. */
        STARTERS_OUT,
        /** His, or its, own recent games. */
        FORM
    }

    /** Which inputs each reason is, by place. Every input is in one. */
    private static final Map<Reason, int[]> DEFENSE_REASONS = new EnumMap<>(Map.of(
            Reason.LINE, new int[] {0, 1, 2}, Reason.OPPONENT, new int[] {3, 4, 5}, Reason.PRESSURE, new int[] {9},
            Reason.PACE, new int[] {10, 11}, Reason.WEATHER, new int[] {12, 13, 14, 15}, Reason.STARTERS_OUT, new int[] {16},
            Reason.FORM, new int[] {6, 7, 8}));
    private static final Map<Reason, int[]> KICKER_REASONS = new EnumMap<>(Map.of(
            Reason.LINE, new int[] {0, 1, 4}, Reason.WEATHER, new int[] {2, 3}, Reason.FORM, new int[] {5, 6}));

    /** Where {@link #KICKER_INPUTS} has them. */
    private static final int INDOORS = 2;
    private static final int WIND = 3;

    /** How many past games recent form looks at. */
    public static final int FORM_GAMES = 34;

    private static final Map<String, StreamerModel> LOADED = new ConcurrentHashMap<>();

    /** A line: {@code start + sum of weight x input}. */
    public record Fit(double start, double[] weights) {

        public double at(double[] inputs) {
            if (inputs.length != weights.length) {
                throw new IllegalArgumentException(inputs.length + " inputs for " + weights.length + " weights");
            }
            double value = start;
            for (int i = 0; i < weights.length; i++) {
                value += weights[i] * inputs[i];
            }
            return Math.max(0, value);
        }
    }

    /**
     * A frozen file by its id. A game that kicked off under an older model keeps that model's row, and is scored with that
     * model's own spread, so its file stays.
     */
    public static StreamerModel load(String id) {
        return LOADED.computeIfAbsent(id, StreamerModel::read);
    }

    private static StreamerModel read(String id) {
        String file = "/streamers/" + id + ".json";
        try (InputStream in = StreamerModel.class.getResourceAsStream(file)) {
            if (in == null) {
                throw new IllegalStateException("no " + file + " on the classpath");
            }
            StreamerModel model = JsonMapper.shared().readValue(in, StreamerModel.class);
            if (!model.id().equals(id) || model.defenseTypical() == null || model.kickerTypical() == null) {
                throw new IllegalStateException(file + " is not a whole " + id);
            }
            return model;
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** @param inputs in {@link #DEFENSE_INPUTS}' order; NaN is not known */
    public double[] defenseLine(double[] inputs) {
        double[] known = known(inputs, defenseTypical);
        double[] line = new double[StreamerStat.COUNT];
        average.forEach((stat, value) -> line[stat.ordinal()] = value);
        defense.forEach((stat, fit) -> line[stat.ordinal()] = fit.at(known));
        line[DEFENSE_TD.ordinal()] =
                tdPerTakeaway * (line[INTERCEPTIONS.ordinal()] + line[FUMBLES_RECOVERED.ordinal()]);
        return line;
    }

    /** @param inputs in {@link #KICKER_INPUTS}' order; NaN is not known */
    public double[] kickerLine(double[] inputs) {
        double[] known = known(inputs, kickerTypical);
        double[] line = new double[StreamerStat.COUNT];
        double kicks = tries.at(known);
        for (int d = 0; d < DISTANCES; d++) {
            line[madeFrom(d).ordinal()] = kicks * made[d];
            line[missedFrom(d).ordinal()] = kicks * missed[d];
        }
        line[FG_YARDS.ordinal()] = kicks * yards[0];
        line[FG_YARDS_OVER_30.ordinal()] = kicks * yards[1];
        double extra = pats.at(known);
        line[PAT_MADE.ordinal()] = extra * patMade;
        line[PAT_MISSED.ordinal()] = extra * (1 - patMade);
        return line;
    }

    /** A projected defense under a league's rules, its tables averaged over this model's own spread. Unrounded. */
    public StreamerScore scoreDefense(StreamerRules rules, double[] line) {
        return rules.defense(line, pointsMisses, yardsMisses);
    }

    /** What this line would be with only the reasons up to and including {@code reason}: the average first. */
    public record Step(Reason reason, double[] line) {}

    /** The average defense's line, under no reason, then the line after each one. The last is the projection. */
    public List<Step> defenseSteps(double[] inputs) {
        return steps(defenseTypical, known(inputs, defenseTypical), DEFENSE_REASONS, this::defenseLine);
    }

    public List<Step> kickerSteps(double[] inputs) {
        double[] average = kickerTypical.clone();
        // The typical wind is the average outdoors, and an average game is partly indoors.
        average[WIND] *= 1 - average[INDOORS];
        return steps(average, known(inputs, kickerTypical), KICKER_REASONS, this::kickerLine);
    }

    private static List<Step> steps(double[] average, double[] inputs, Map<Reason, int[]> reasons,
            UnaryOperator<double[]> line) {
        List<Step> steps = new ArrayList<>();
        double[] so = average.clone();
        steps.add(new Step(null, line.apply(so)));
        reasons.forEach((reason, places) -> {
            for (int place : places) {
                so[place] = inputs[place];
            }
            steps.add(new Step(reason, line.apply(so)));
        });
        return steps;
    }

    /** The inputs with the typical value wherever one is not known. */
    public static double[] known(double[] inputs, double[] typical) {
        double[] known = inputs.clone();
        for (int i = 0; i < known.length; i++) {
            if (Double.isNaN(known[i])) {
                if (typical == null) {
                    throw new IllegalArgumentException("input " + i + " is not known, and this model has no typical one");
                }
                known[i] = typical[i];
            }
        }
        return known;
    }

    /**
     * Recent form: a weighted average of the newest {@link #FORM_GAMES} values, each half as heavy as the one
     * {@code halfLife} games after it.
     *
     * @param values newest first
     */
    public static double form(List<Double> values, double halfLife) {
        double sum = 0;
        double weights = 0;
        for (int age = 0; age < Math.min(values.size(), FORM_GAMES); age++) {
            double weight = Math.pow(0.5, age / halfLife);
            sum += weight * values.get(age);
            weights += weight;
        }
        if (weights == 0) {
            throw new IllegalArgumentException("no games to take form from");
        }
        return sum / weights;
    }
}
