package com.fantasykai.streamers;

import static com.fantasykai.scoring.StreamerStat.*;

import com.fantasykai.scoring.StreamerStat;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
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
 * @param kickerTypical  the same. Its wind is the average outdoors
 */
public record StreamerModel(String id, List<Integer> seasons, double halfLife, double penalty,
        Map<StreamerStat, Fit> defense, double tdPerTakeaway, Map<StreamerStat, Double> average,
        double[] pointsMisses, double[] yardsMisses, Fit tries, Fit pats, double[] made, double[] missed,
        double patMade, double[] yards, double[] defenseTypical, double[] kickerTypical) {

    /** The one production uses. */
    public static final String CURRENT = "streamers-v2";

    /** From the defense's side. Its opponent's numbers are what that offense gives up. */
    public static final List<String> DEFENSE_INPUTS = List.of("opponentPoints", "spread", "home",
            "sacksGivenUp", "interceptionsThrown", "opponentPassing", "sacks", "interceptions", "points");

    public static final List<String> KICKER_INPUTS =
            List.of("teamPoints", "total", "indoors", "wind", "home", "tries", "points");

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

    /** Read once and kept: an old projection is still explained by the model it came from. */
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
