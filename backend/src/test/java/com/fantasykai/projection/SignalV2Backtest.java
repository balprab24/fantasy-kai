package com.fantasykai.projection;

import com.fantasykai.injuries.InjuryRates;
import com.fantasykai.projection.SignalBacktest.Column;
import com.fantasykai.projection.SignalBacktest.Said;
import com.fantasykai.projection.SignalData.Case;
import com.fantasykai.query.ScoringPosition;
import com.fantasykai.signals.RecentRole;
import com.fantasykai.signals.SignalRates;
import com.fantasykai.signals.SignalRates.Effects;
import com.fantasykai.signals.SignalRates.Measure;
import com.fantasykai.signals.WeekSignal;
import com.fantasykai.signals.WeekSignals;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.IdentityHashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Random;
import java.util.Set;
import java.util.TreeMap;
import java.util.concurrent.ForkJoinPool;
import java.util.function.Predicate;
import java.util.function.ToDoubleFunction;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import tools.jackson.databind.MapperFeature;
import tools.jackson.databind.SerializationFeature;
import tools.jackson.databind.json.JsonMapper;

/**
 * {@code scripts/backtest.sh signals-v2-choose}, {@code -test} and {@code -worth}: a role signal, the betting line's raises
 * and cuts apart, and four more things to know about a player's week. The bar and the rules are docs/perf/week-signals-v2.md,
 * committed before this was written.
 *
 * <p>choose grades every season from 2018 to 2025 with effects fitted on the seasons before it, keeps the pieces that pass,
 * fits those on 2015 to 2025, writes the file production loads ({@link SignalRates#CURRENT}) and makes sure that
 * {@link WeekSignals} says the same from it. test reads 2026 through that file, and {@code backtest.sh} refuses to run it until
 * the file is committed. worth came after both, and decides nothing.
 */
final class SignalV2Backtest {

    static final String ID = "week-signals-v2";
    static final Path RATES = Path.of("src", "main", "resources", "signals", ID + ".json");

    /** The bar: this much smaller an average miss than the current signals, and no position worse. */
    private static final double MIN_CUT = 0.01;

    static final int FIRST = InjuryBacktest.FIRST;
    static final int GRADED_FROM = 2018;
    static final int LAST = InjuryBacktest.VALIDATION;
    /** The seasons ffopportunity's model was not trained on. */
    private static final int UNSEEN_FROM = 2021;

    private static final double SMALLEST = 0.1;
    private static final int COPIES = 200;
    private static final long SEED = 7;
    /** Leaves half of an eight-core machine alone. */
    private static final int THREADS = 4;

    private static final JsonMapper JSON = JsonMapper.builder().enable(SerializationFeature.INDENT_OUTPUT)
            .disable(MapperFeature.SORT_PROPERTIES_ALPHABETICALLY).build();

    /** A signal, in the order they are applied. */
    enum Step {
        LINE, WEATHER, BACK, TEAMMATE, ROLE, EPA, OPPONENT_EPA, OPPONENT_POINTS, OPPONENT_TO_POSITION, FIRST_READS;

        /** About the job he has had. The next man's number is already about another one. */
        private boolean hisOldJob() {
            return this == ROLE || this == EPA || this == FIRST_READS;
        }
    }

    /** One column of the regression. */
    enum Input {
        RAISE("Line, raises", Step.LINE, true),
        CUT("Line, cuts", Step.LINE, true),
        WIND10("Wind 10-14", Step.WEATHER, false),
        WIND15("Wind 15+", Step.WEATHER, false),
        COLD("Under 25°", Step.WEATHER, false),
        WET("Rain or snow", Step.WEATHER, false),
        BACK("First game back", Step.BACK, false),
        QUARTERBACK_OUT("Quarterback out", Step.TEAMMATE, false),
        SNAPS("Snap share", Step.ROLE, true),
        SNAP_CHANGE("Its change", Step.ROLE, true),
        TARGETS("Target share", Step.ROLE, true),
        AIR_YARDS("Air yards share", Step.ROLE, true),
        CHANCES("Expected points", Step.ROLE, true),
        EPA("His own EPA", Step.EPA, true),
        OPPONENT_EPA("Opponent EPA", Step.OPPONENT_EPA, true),
        OPPONENT_POINTS("Points the opponent allows", Step.OPPONENT_POINTS, true),
        OPPONENT_TO_POSITION("Points the opponent allows his position", Step.OPPONENT_TO_POSITION, true),
        FIRST_READS("First-read share", Step.FIRST_READS, true);

        /** Measured against what is typical at his usual points. */
        private static final Set<Input> TYPICAL = EnumSet.of(SNAPS, TARGETS, AIR_YARDS, EPA, FIRST_READS);
        private static final Set<Input> NOT_FOR_QUARTERBACKS =
                EnumSet.of(QUARTERBACK_OUT, TARGETS, AIR_YARDS, FIRST_READS);
        /** In {@code week-signals-v1} as they are. */
        private static final Set<Input> OLD = EnumSet.range(WIND10, QUARTERBACK_OUT);
        private static final Set<Input> ROLE = EnumSet.range(SNAPS, CHANCES);
        private static final Set<Input> MORE = EnumSet.range(EPA, FIRST_READS);

        private final String title;
        private final Step step;
        /** More of it can only help him. If not, only cost him. */
        private final boolean helps;

        Input(String title, Step step, boolean helps) {
            this.title = title;
            this.step = step;
            this.helps = helps;
        }
    }

    // ---- the frozen file -------------------------------------------------------------

    private static final Measure NONE = new Measure(0, 0, 0, 0, 0);

    /** One with nothing typical to measure against. */
    private static Measure plain(double effect) {
        return new Measure(effect, 0, 0, Double.NEGATIVE_INFINITY, Double.POSITIVE_INFINITY);
    }

    /** NaN is an input nobody knows, and moves nothing. */
    private static double change(Measure measure, double input, double usual) {
        return Double.isNaN(input) ? 0 : measure.change(input, usual);
    }

    private static SignalRates rates(Map<String, Map<Input, Measure>> fitted) {
        Map<String, Effects> positions = new TreeMap<>();
        fitted.forEach((position, of) -> {
            Set<Input> held = EnumSet.range(Input.RAISE, Input.SNAP_CHANGE);
            held.addAll(Set.of(Input.CHANCES, Input.EPA));
            if (!held.containsAll(of.keySet())) {
                throw new IllegalStateException("the frozen file has no place for one of " + of.keySet());
            }
            positions.put(position, new Effects(effect(of, Input.RAISE), effect(of, Input.CUT), effect(of, Input.WIND10),
                    effect(of, Input.WIND15), effect(of, Input.COLD), effect(of, Input.WET), effect(of, Input.BACK),
                    effect(of, Input.QUARTERBACK_OUT), of.getOrDefault(Input.SNAPS, NONE),
                    of.getOrDefault(Input.SNAP_CHANGE, NONE), of.getOrDefault(Input.CHANCES, NONE),
                    of.getOrDefault(Input.EPA, NONE)));
        });
        return new SignalRates(ID, IntStream.rangeClosed(FIRST, LAST).boxed().toList(), SignalData.MIN_USUAL, SMALLEST, positions);
    }

    private static double effect(Map<Input, Measure> of, Input input) {
        return of.containsKey(input) ? of.get(input).effect() : 0;
    }

    private static Map<Input, Measure> fitted(Effects of) {
        Map<Input, Measure> all = new EnumMap<>(Input.class);
        Map.of(Input.RAISE, of.raise(), Input.CUT, of.cut(), Input.WIND10, of.wind10(), Input.WIND15, of.wind15(),
                Input.COLD, of.cold(), Input.WET, of.wet(), Input.BACK, of.back(),
                Input.QUARTERBACK_OUT, of.quarterbackOut()).forEach((input, effect) -> all.put(input, plain(effect)));
        all.putAll(Map.of(Input.SNAPS, of.snaps(), Input.SNAP_CHANGE, of.snapChange(), Input.CHANCES, of.chances(),
                Input.EPA, of.epa()));
        all.values().removeIf(measure -> measure.effect() == 0);
        return all;
    }

    // ---- the games, in columns -------------------------------------------------------

    /**
     * One position's games.
     *
     * @param next  what the next man's number multiplies him by; 1 for everybody else
     * @param input by {@link Input}, then by game. NaN is one nobody knows
     */
    record Games(String position, List<Case> cases, int[] season, double[] usual, double[] points, double[] next,
            double[][] input) {

        int size() {
            return usual.length;
        }

        int[] in(int from, int to) {
            return IntStream.range(0, size()).filter(i -> season[i] >= from && season[i] <= to).toArray();
        }

        /** The same games with one input handed around among the players of a season. */
        Games dealt(Input which, Random random) {
            double[] column = input[which.ordinal()].clone();
            Arrays.stream(season).distinct().sorted().forEach(year -> {
                int[] of = in(year, year);
                List<Double> values = new ArrayList<>(Arrays.stream(of).mapToObj(i -> column[i]).toList());
                Collections.shuffle(values, random);
                IntStream.range(0, of.length).forEach(i -> column[of[i]] = values.get(i));
            });
            double[][] all = input.clone();
            all[which.ordinal()] = column;
            return new Games(position, cases, season, usual, points, next, all);
        }
    }

    /** @param injuries by season: the next man's effects, from before it */
    static Map<String, Games> games(List<Case> cases, RoleData role, boolean tried, Map<Integer, InjuryRates> injuries) {
        Map<String, Games> all = new TreeMap<>();
        for (String position : ScoringPosition.ALL) {
            List<Case> of = cases.stream().filter(c -> c.position().equals(position)).toList();
            double[][] input = new double[Input.values().length][of.size()];
            for (int i = 0; i < of.size(); i++) {
                Map<Input, Double> known = inputs(of.get(i), role, tried);
                for (Input column : Input.values()) {
                    input[column.ordinal()][i] = known.getOrDefault(column, Double.NaN);
                }
            }
            all.put(position, new Games(position, of, of.stream().mapToInt(Case::season).toArray(),
                    of.stream().mapToDouble(Case::usual).toArray(), of.stream().mapToDouble(Case::points).toArray(),
                    of.stream().mapToDouble(c -> injuries.containsKey(c.season())
                            ? SignalBacktest.nextMan(injuries.get(c.season()), c) : 1).toArray(), input));
        }
        return all;
    }

    private static Map<Input, Double> inputs(Case c, RoleData role, boolean tried) {
        Map<Input, Double> of = tried ? role.tried(c) : new EnumMap<>(Input.class);
        double line = SignalBacktest.input(Column.LINE, c, SignalBacktest.CHOSEN, 0);
        of.put(Input.RAISE, Math.max(line, 0));
        of.put(Input.CUT, Math.min(line, 0));
        Map.of(Input.WIND10, Column.WIND10, Input.WIND15, Column.WIND15, Input.COLD, Column.COLD, Input.WET, Column.WET,
                Input.BACK, Column.BACK, Input.QUARTERBACK_OUT, Column.QUARTERBACK_OUT).forEach((input, column) ->
                of.put(input, SignalBacktest.input(column, c, SignalBacktest.CHOSEN, 0)));
        if (c.usual() >= WeekSignals.MIN_USUAL_FOR_ROLE) {
            RecentRole recent = role.recent(c);
            of.put(Input.SNAPS, orNaN(recent.snapShare()));
            of.put(Input.SNAP_CHANGE, orNaN(recent.snapChange()));
            of.put(Input.CHANCES, recent.chances() / c.usual() - 1);
            of.put(Input.EPA, orNaN(recent.epaPerPlay()));
        }
        return of;
    }

    private static double orNaN(Double value) {
        return value == null ? Double.NaN : value;
    }

    // ---- fitting and saying ----------------------------------------------------------

    /**
     * Least squares of what he scored on a start, his usual points, and each input times his usual points. An effect that is
     * the wrong way round, or that moves the players it touches by less than {@link #SMALLEST}, is dropped, the weakest first.
     */
    static Map<Input, Measure> fit(Games games, int from, int to, Collection<Input> pieces) {
        int[] rows = games.in(from, to);
        List<Input> inputs = new ArrayList<>();
        List<Measure> measures = new ArrayList<>();
        List<double[]> columns = new ArrayList<>(List.of(Arrays.stream(rows).mapToDouble(i -> 1).toArray(),
                Arrays.stream(rows).mapToDouble(i -> games.usual()[i]).toArray()));
        List<Double> moves = new ArrayList<>();
        for (Input input : EnumSet.copyOf(pieces)) {
            if ("QB".equals(games.position()) && Input.NOT_FOR_QUARTERBACKS.contains(input)) {
                continue;
            }
            double[] raw = games.input()[input.ordinal()];
            Measure measure = measure(input, raw, games.usual(), rows);
            double[] column = Arrays.stream(rows)
                    .mapToDouble(i -> change(measure, raw[i], games.usual()[i]) * games.usual()[i]).toArray();
            double move = Arrays.stream(column).filter(v -> v != 0).map(Math::abs).average().orElse(0);
            if (move > 0) {
                inputs.add(input);
                measures.add(measure);
                columns.add(column);
                moves.add(move);
            }
        }
        double[] scored = Arrays.stream(rows).mapToDouble(i -> games.points()[i]).toArray();
        double[][] crossed = new double[columns.size()][columns.size()];
        double[] target = new double[columns.size()];
        for (int i = 0; i < columns.size(); i++) {
            target[i] = dot(columns.get(i), scored);
            for (int j = 0; j <= i; j++) {
                crossed[i][j] = crossed[j][i] = dot(columns.get(i), columns.get(j));
            }
        }
        List<Integer> kept = new ArrayList<>(IntStream.range(0, inputs.size()).boxed().toList());
        while (true) {
            int[] used = IntStream.concat(IntStream.of(0, 1), kept.stream().mapToInt(k -> k + 2)).toArray();
            double[] solved = Ridge.solve(Arrays.stream(used).mapToObj(i -> Arrays.stream(used)
                    .mapToDouble(j -> crossed[i][j]).toArray()).toArray(double[][]::new),
                    Arrays.stream(used).mapToDouble(i -> target[i]).toArray());
            Map<Integer, Double> effects = new TreeMap<>();
            for (int k = 0; k < kept.size(); k++) {
                effects.put(kept.get(k), solved[k + 2]);
            }
            Optional<Integer> weakest = kept.stream()
                    .filter(k -> effects.get(k) > 0 != inputs.get(k).helps
                            || Math.abs(effects.get(k)) * moves.get(k) < SMALLEST)
                    .min(Comparator.comparingDouble(k -> Math.abs(effects.get(k)) * moves.get(k)));
            if (weakest.isEmpty()) {
                Map<Input, Measure> fitted = new EnumMap<>(Input.class);
                effects.forEach((k, effect) -> {
                    Measure of = measures.get(k);
                    fitted.put(inputs.get(k), new Measure(of.effect() * effect, of.start(), of.perPoint(), of.least(), of.most()));
                });
                return fitted;
            }
            kept.remove(weakest.get());
        }
    }

    /** What the input is measured against, before it has an effect. */
    private static Measure measure(Input input, double[] raw, double[] usual, int[] rows) {
        if (input.ordinal() < Input.SNAPS.ordinal()) {
            return plain(1);
        }
        int[] known = Arrays.stream(rows).filter(i -> !Double.isNaN(raw[i])).toArray();
        double start = 0;
        double perPoint = 0;
        if (Input.TYPICAL.contains(input)) {
            double x = Arrays.stream(known).mapToDouble(i -> usual[i]).average().orElse(0);
            double y = Arrays.stream(known).mapToDouble(i -> raw[i]).average().orElse(0);
            perPoint = Arrays.stream(known).mapToDouble(i -> (usual[i] - x) * (raw[i] - y)).sum()
                    / Arrays.stream(known).mapToDouble(i -> (usual[i] - x) * (usual[i] - x)).sum();
            start = y - perPoint * x;
        }
        double from = start;
        double slope = perPoint;
        double[] left = Arrays.stream(known).mapToDouble(i -> raw[i] - (from + slope * usual[i])).toArray();
        return new Measure(1, start, perPoint, Arrays.stream(left).min().orElse(0), Arrays.stream(left).max().orElse(0));
    }

    private static double dot(double[] a, double[] b) {
        double sum = 0;
        for (int i = 0; i < a.length; i++) {
            sum += a[i] * b[i];
        }
        return sum;
    }

    /** What each signal multiplies his line by, by {@link Step}. */
    static double[] multipliers(Map<Input, Measure> effects, Games games, int i) {
        double[] by = new double[Step.values().length];
        Arrays.fill(by, 1);
        effects.forEach((input, measure) ->
                by[input.step.ordinal()] += change(measure, games.input()[input.ordinal()][i], games.usual()[i]));
        if (games.next()[i] > 1) {
            by[Step.TEAMMATE.ordinal()] = games.next()[i];
            Arrays.stream(Step.values()).filter(Step::hisOldJob).forEach(step -> by[step.ordinal()] = 1);
        }
        return by;
    }

    /** One signal after another, up to {@code last}. One that moves him by less than {@link #SMALLEST} is not applied. */
    static double said(double usual, double[] by, Step last) {
        double points = usual;
        for (int step = 0; step <= last.ordinal(); step++) {
            if (Math.abs(points * by[step] - points) >= SMALLEST) {
                points *= by[step];
            }
        }
        return points;
    }

    private static double said(Map<Input, Measure> effects, Games games, int i) {
        return said(games.usual()[i], multipliers(effects, games, i), Step.FIRST_READS);
    }

    // ---- grading ---------------------------------------------------------------------

    /** Which inputs each position has. */
    record Pieces(Map<String, Set<Input>> of) {

        static Pieces all(Collection<Input> inputs) {
            return new Pieces(ScoringPosition.ALL.stream().collect(Collectors.toMap(p -> p, p -> Set.copyOf(inputs))));
        }

        Pieces with(Collection<Input> more) {
            Map<String, Set<Input>> all = new HashMap<>();
            of.forEach((position, inputs) -> {
                Set<Input> both = EnumSet.noneOf(Input.class);
                both.addAll(inputs);
                both.addAll(more);
                all.put(position, both);
            });
            return new Pieces(all);
        }

        Pieces without(String position, Input input) {
            Map<String, Set<Input>> all = new HashMap<>();
            of.forEach((p, inputs) -> all.put(p, inputs.stream()
                    .filter(i -> i != input || position != null && !position.equals(p)).collect(Collectors.toSet())));
            return new Pieces(all);
        }
    }

    /** By position: what he scored less what was said, or NaN for a game that was not graded. */
    private record Off(Map<String, double[]> of) {}

    /** Every season graded by effects fitted on {@code first} up to the season before it. */
    private static Off forward(Map<String, Games> fitted, Map<String, Games> graded, Pieces pieces, int first, int from) {
        Map<String, double[]> off = new HashMap<>();
        graded.forEach((position, of) -> {
            double[] misses = new double[of.size()];
            Arrays.fill(misses, Double.NaN);
            for (int season = from; season <= LAST; season++) {
                Map<Input, Measure> effects = fit(fitted.get(position), first, season - 1, pieces.of().get(position));
                for (int i : of.in(season, season)) {
                    misses[i] = of.points()[i] - said(effects, of, i);
                }
            }
            off.put(position, misses);
        });
        return new Off(off);
    }

    private static Off forward(Map<String, Games> games, Pieces pieces) {
        return forward(games, games, pieces, FIRST, GRADED_FROM);
    }

    /** The current signals' own method and code, fitted on the same seasons. */
    private static Off current(Map<String, Games> fitted, Map<String, Games> graded, Map<Integer, InjuryRates> injuries) {
        List<Case> all = fitted.values().stream().flatMap(g -> g.cases().stream()).toList();
        Map<String, double[]> off = new HashMap<>();
        graded.forEach((position, of) -> {
            double[] misses = new double[of.size()];
            Arrays.fill(misses, Double.NaN);
            off.put(position, misses);
        });
        for (int season = GRADED_FROM; season <= LAST; season++) {
            int before = season - 1;
            SignalRates rates = SignalBacktest.rates(SignalBacktest.fit(all.stream().filter(c -> c.season() <= before).toList(),
                    SignalBacktest.CHOSEN), FIRST, before);
            for (Games of : graded.values()) {
                int[] rows = of.in(season, season);
                List<Said> said = SignalBacktest.served(rates, injuries.get(season),
                        Arrays.stream(rows).mapToObj(of.cases()::get).toList());
                IntStream.range(0, rows.length).forEach(k ->
                        off.get(of.position())[rows[k]] = of.points()[rows[k]] - said.get(k).points());
            }
        }
        return new Off(off);
    }

    /** @param better in how many of the seasons the average miss is smaller */
    private record Verdict(int games, double with, double without, int better, int seasons, double rmseWith,
            double rmseWithout, double biasWith, double biasWithout) {

        double cut() {
            return 1 - with / without;
        }

        double rmseCut() {
            return 1 - rmseWith / rmseWithout;
        }

        /** Smaller over all of them, and in 5 of 8 seasons, or 2 of the 3 there are of first reads. */
        boolean passes() {
            return with < without && better >= (seasons == LAST - GRADED_FROM + 1 ? 5 : 2);
        }
    }

    private static Verdict compare(Map<String, Games> games, Off with, Off without, Collection<String> positions,
            Predicate<Case> which) {
        Map<Integer, double[]> sums = new TreeMap<>();
        for (String position : positions) {
            Games of = games.get(position);
            for (int i = 0; i < of.size(); i++) {
                double a = with.of().get(position)[i];
                double b = without.of().get(position)[i];
                if (!Double.isNaN(a) && !Double.isNaN(b) && which.test(of.cases().get(i))) {
                    double[] sum = sums.computeIfAbsent(of.season()[i], s -> new double[7]);
                    double[] add = {1, Math.abs(a), Math.abs(b), a * a, b * b, -a, -b};
                    Arrays.setAll(sum, k -> sum[k] + add[k]);
                }
            }
        }
        double[] all = new double[7];
        sums.values().forEach(sum -> Arrays.setAll(all, k -> all[k] + sum[k]));
        return new Verdict((int) all[0], all[1] / all[0], all[2] / all[0],
                (int) sums.values().stream().filter(sum -> sum[1] < sum[2]).count(), sums.size(),
                Math.sqrt(all[3] / all[0]), Math.sqrt(all[4] / all[0]), all[5] / all[0], all[6] / all[0]);
    }

    private static Verdict compare(Map<String, Games> games, Off with, Off without) {
        return compare(games, with, without, ScoringPosition.ALL, c -> true);
    }

    // ---- choosing --------------------------------------------------------------------

    /** What was chosen, and a table for everything that was tried on the way. */
    private static final class Choice {

        private final Map<String, Games> games;
        private final StringBuilder md;
        private Pieces pieces;

        Choice(Map<String, Games> games, StringBuilder md) {
            this.games = games;
            this.md = md;
        }

        /** Raises and cuts, each judged at its own position. The one that helps least goes first. */
        void raisesAndCuts() {
            pieces = Pieces.all(Input.OLD).with(Set.of(Input.RAISE, Input.CUT));
            md.append("## The line's raises and cuts\n\nAgainst the same signals without that piece, at that position.\n\n")
                    .append(HEAD);
            for (String position : new TreeMap<>(games).keySet()) {
                weed(EnumSet.of(Input.RAISE, Input.CUT), position);
            }
        }

        /** The role's five. One the others do not need goes, the least useful first. */
        void role() {
            md.append("\n## His role\n\nEach alone, added to the signals with the line as chosen.\n\n").append(WIDE);
            Off line = forward(games, pieces);
            Input.ROLE.forEach(input -> md.append(wide(input.title, forward(games, pieces.with(Set.of(input))), line)));
            md.append("\nThen all five together, each against the rest without it, and one that fails goes.\n\n").append(WIDE);
            pieces = pieces.with(Input.ROLE);
            weed(Input.ROLE, null);
        }

        /** Four more, each alone, dealt out at random too. Returns the ones that passed. */
        void more() {
            md.append("\n## Four more, each alone\n\nAdded to everything above.\n\n").append(WIDE);
            Map<Input, Double> passed = new EnumMap<>(Input.class);
            StringBuilder dealt = new StringBuilder(line("%nThe same inputs handed to the wrong players of the same position and"
                    + " season, %d times.%n%n| | Change in the miss | Copies that pass | Copies that do as well |"
                    + "%n|---|---:|---:|---:|", COPIES));
            for (Input input : Input.MORE) {
                boolean late = input == Input.FIRST_READS;
                int first = late ? RoleData.FIRST_READS_FROM : FIRST;
                int from = late ? first + 1 : GRADED_FROM;
                Off without = forward(games, games, pieces, first, from);
                Off with = forward(games, games, pieces.with(Set.of(input)), first, from);
                md.append(wide(input.title + (late ? ", 2023 to 2025" : ""), with, without));
                Verdict verdict = compare(games, with, without);
                if (verdict.passes()) {
                    passed.put(input, verdict.cut());
                }
                List<Verdict> copies = copies(input, without, first, from);
                dealt.append(line("| %s | %+.4f | %.1f%% | %.1f%% |", input.title, verdict.with() - verdict.without(),
                        100.0 * copies.stream().filter(Verdict::passes).count() / COPIES,
                        100.0 * copies.stream().filter(c -> c.with() <= verdict.with()).count() / COPIES));
            }
            md.append(dealt);
            while (passed.size() > 1 && !compare(games, forward(games, pieces.with(passed.keySet())),
                    forward(games, pieces)).passes()) {
                passed.remove(Collections.min(passed.entrySet(), Map.Entry.comparingByValue()).getKey());
            }
            pieces = pieces.with(passed.keySet());
        }

        private List<Verdict> copies(Input input, Off without, int first, int from) {
            try (ForkJoinPool pool = new ForkJoinPool(THREADS)) {
                return pool.submit(() -> IntStream.range(0, COPIES).parallel().mapToObj(copy -> {
                    Random random = new Random(SEED + copy);
                    Map<String, Games> dealt = new TreeMap<>();
                    games.forEach((position, of) -> dealt.put(position, of.dealt(input, random)));
                    return compare(games, forward(dealt, dealt, pieces.with(Set.of(input)), first, from), without);
                }).toList()).join();
            }
        }

        /** Everything that is in, taken out one at a time: what stays has to pass here too. */
        void check() {
            md.append("\n## What is in, taken out one at a time\n\n").append(HEAD);
            for (String position : new TreeMap<>(games).keySet()) {
                weed(pieces.of().get(position).stream().filter(i -> i.step == Step.LINE)
                        .collect(Collectors.toCollection(() -> EnumSet.noneOf(Input.class))), position);
            }
            md.append('\n').append(WIDE);
            weed(pieces.of().get("WR").stream().filter(i -> i.step.ordinal() >= Step.ROLE.ordinal())
                    .collect(Collectors.toCollection(() -> EnumSet.noneOf(Input.class))), null);
        }

        /** @param position null to judge a piece over everyone */
        private void weed(Set<Input> which, String position) {
            Set<Input> left = EnumSet.copyOf(which);
            Collection<String> judged = position == null ? ScoringPosition.ALL : List.of(position);
            while (!left.isEmpty()) {
                Off with = forward(games, pieces);
                Map<Input, Verdict> verdicts = new EnumMap<>(Input.class);
                for (Input input : left) {
                    Off without = forward(games, pieces.without(position, input));
                    Verdict verdict = compare(games, with, without, judged, c -> true);
                    verdicts.put(input, verdict);
                    md.append(position == null ? wide(input.title, with, without) : row(name(position, input), verdict));
                }
                Optional<Input> worst = left.stream().filter(input -> !verdicts.get(input).passes())
                        .min(Comparator.comparingDouble(input -> verdicts.get(input).cut()));
                if (worst.isEmpty()) {
                    return;
                }
                md.append(line("| **Out: %s** |", name(position, worst.get())));
                pieces = pieces.without(position, worst.get());
                left.remove(worst.get());
            }
        }

        private static String name(String position, Input input) {
            return position == null ? input.title : position + ", " + input.title.replace("Line, ", "");
        }

        private static final String HEAD = "| | Average miss with it | Without | Smaller by | Seasons smaller | RMSE smaller by"
                + " | |\n|---|---:|---:|---:|---:|---:|---|\n";
        private static final String WIDE = HEAD.replace(" | |\n", " | | QB | RB | WR | TE |\n")
                .replace("|---|\n", "|---|---:|---:|---:|---:|\n");

        private static String row(String name, Verdict v) {
            return line("| %s | %.4f | %.4f | %.2f%% | %d of %d | %.2f%% | %s |", name, v.with(), v.without(), 100 * v.cut(),
                    v.better(), v.seasons(), 100 * v.rmseCut(), v.passes() ? "passes" : "**misses**");
        }

        /** With how much smaller the miss is at each position. */
        private String wide(String name, Off with, Off without) {
            return row(name, compare(games, with, without)).stripTrailing() + List.of("QB", "RB", "WR", "TE").stream()
                    .map(position -> String.format(Locale.ROOT, " %.2f%% |",
                            100 * compare(games, with, without, List.of(position), c -> true).cut()))
                    .collect(Collectors.joining()) + "\n";
        }
    }

    // ---- stages ----------------------------------------------------------------------

    static void choose(Path cache) throws IOException {
        SignalData data = SignalData.load(cache, FIRST - 1, FIRST, LAST, false);
        RoleData role = RoleData.load(cache, data, FIRST - 1, LAST, true);
        List<Case> cases = SignalBacktest.counted(data, FIRST, LAST);
        Map<Integer, InjuryRates> injuries = injuries(data);
        Map<String, Games> games = games(cases, role, true, injuries);

        StringBuilder md = SignalBacktest.header("version 2, chosen on 2015 to 2025", data);
        Off current = current(games, games, injuries);
        Verdict before = compare(games, current, usual(games));
        md.append(line("%,d players' games from %d to %d, each season graded with effects fitted on %d up to the season before"
                + " it. The average miss is in Half PPR points. Usual points alone miss by %.4f, and the current signals, fitted"
                + " the same way, by %.4f.%n", before.games(), GRADED_FROM, LAST, FIRST, before.without(), before.with()));
        Choice choice = new Choice(games, md);
        choice.raisesAndCuts();
        choice.role();
        choice.more();
        choice.check();

        Off chosen = forward(games, choice.pieces);
        md.append("\n## All of it against the current signals\n\n").append(TABLE);
        for (String position : ScoringPosition.ALL) {
            md.append(row(position, compare(games, chosen, current, List.of(position), c -> true)));
        }
        Verdict all = compare(games, chosen, current);
        md.append(row("**Everyone**", all));
        for (int season = GRADED_FROM; season <= LAST; season++) {
            int only = season;
            md.append(row(String.valueOf(season), compare(games, chosen, current, ScoringPosition.ALL, c -> c.season() == only)));
        }
        md.append(row(UNSEEN_FROM + " to " + LAST + ", which ffopportunity's model had not seen",
                compare(games, chosen, current, ScoringPosition.ALL, c -> c.season() >= UNSEEN_FROM)));
        Map<String, Games> low = games(data.cases.stream().filter(SignalV2Backtest::low).toList(), role, false, injuries);
        md.append(row("1 to 5 usual points, where nothing was fitted", compare(low,
                forward(games, low, choice.pieces, FIRST, GRADED_FROM), current(games, low, injuries))));
        md.append(bias(all));

        Map<String, Map<Input, Measure>> fitted = new TreeMap<>();
        games.forEach((position, of) -> fitted.put(position, fit(of, FIRST, LAST, choice.pieces.of().get(position))));
        SignalRates frozen = rates(fitted);
        frozen.positions().forEach(SignalV2Backtest::refuseZero);
        refuseOtherwiseServed(frozen, games, role, injuries);
        Files.createDirectories(RATES.getParent());
        Files.writeString(RATES, JSON.writeValueAsString(frozen) + "\n");
        md.append(line("%n## Frozen: `%s`, fitted on %d-%d, %,d games%n", ID, FIRST, LAST, cases.size())).append(table(frozen));
        SignalBacktest.finish("signals-v2-choose", md);
    }

    /** What choose settled on: raises for quarterbacks only... */
    private static Pieces chosenLine() {
        Pieces line = Pieces.all(Input.OLD).with(Set.of(Input.RAISE, Input.CUT));
        for (String position : List.of("RB", "TE", "WR")) {
            line = line.without(position, Input.RAISE);
        }
        return line;
    }

    /** ...and three of the five role inputs, and his own EPA. */
    static Pieces chosen() {
        return chosenLine().with(Set.of(Input.SNAPS, Input.SNAP_CHANGE, Input.CHANCES, Input.EPA));
    }

    /** By season, from before it. */
    static Map<Integer, InjuryRates> injuries(SignalData data) {
        Map<Integer, InjuryRates> injuries = new HashMap<>();
        for (int season = GRADED_FROM; season <= LAST; season++) {
            // Only the next man's part is used. Three seasons are too few to count rest days apart, as production does.
            injuries.put(season, InjuryBacktest.fit(data.injuries, FIRST, season - 1, false, true, true));
        }
        return injuries;
    }

    private static boolean low(Case c) {
        return c.usual() >= WeekSignals.MIN_USUAL_FOR_ROLE && c.usual() < SignalData.MIN_USUAL;
    }

    /** No player's role, and no player's EPA, can take all of his points, whatever his inputs are. */
    private static void refuseZero(String position, Effects of) {
        double role = 1 + of.snaps().effect() * of.snaps().least() + of.snapChange().effect() * of.snapChange().least()
                + of.chances().effect() * of.chances().least();
        double epa = 1 + of.epa().effect() * of.epa().least();
        if (!(role > 0 && epa > 0)) {
            throw new IllegalStateException(position + " can be multiplied by " + role + " and " + epa);
        }
    }

    /** Production has its own code for this ({@link WeekSignals}), and has to say what was tested. */
    private static void refuseOtherwiseServed(SignalRates rates, Map<String, Games> games, RoleData role,
            Map<Integer, InjuryRates> injuries) {
        games.forEach((position, of) -> {
            Effects effects = rates.of(position);
            Map<Input, Measure> fitted = fitted(effects);
            for (int i : of.in(GRADED_FROM, LAST)) {
                Case c = of.cases().get(i);
                Map<WeekSignal, Double> multipliers = SignalBacktest.multipliers(rates, injuries.get(c.season()), c);
                if (of.next()[i] == 1) {
                    RecentRole recent = role.recent(c);
                    multipliers.put(WeekSignal.ROLE, WeekSignals.role(effects, recent, c.usual()));
                    if (recent.epaPerPlay() != null) {
                        multipliers.put(WeekSignal.EPA, WeekSignals.epa(effects, recent.epaPerPlay(), c.usual()));
                    }
                }
                double served = c.usual();
                for (double multiplier : WeekSignals.kept(rates, c.usual(), multipliers).values()) {
                    served *= multiplier;
                }
                if (Math.abs(served - said(fitted, of, i)) > 1e-9) {
                    throw new IllegalStateException("WeekSignals does not serve what was fitted: " + c + ", " + served);
                }
            }
        });
    }

    static void test(Path cache, String frozenCommit) throws IOException {
        Report report = read(cache, InjuryBacktest.TEST, frozenCommit);
        SignalBacktest.finish("signals-v2-test", report.markdown());
        if (!report.pass()) {
            System.exit(3);
        }
    }

    record Report(StringBuilder markdown, boolean pass) {}

    /** The frozen effects on one season. What is printed is all there will be: nothing here is run twice. */
    static Report read(Path cache, int season, String frozenCommit) throws IOException {
        SignalRates rates = JSON.readValue(Files.readString(RATES), SignalRates.class);
        InjuryRates injuries = InjuryRates.load(InjuryRates.CURRENT);
        SignalData data = SignalData.load(cache, InjuryBacktest.PRODUCTION_HISTORY, season, season, true);
        RoleData role = RoleData.load(cache, data, InjuryBacktest.PRODUCTION_HISTORY, season, false);
        Map<String, Games> games = games(SignalBacktest.counted(data, season, season), role, false, Map.of(season, injuries));
        Off before = served(games, injuries);
        Off now = through(rates, games, Step.FIRST_READS);
        Verdict all = compare(games, now, before);

        StringBuilder md = SignalBacktest.header("version 2, test on " + season, data);
        md.append(line("`%s`, frozen at `%s`, read once on %d weeks 1-%d, which it was not fitted on: %,d games. \"Before\" is"
                + " `week-signals-v1`.%n", rates.id(), frozenCommit, season, data.injuries.lastWeek(season), all.games()));
        StringBuilder bar = new StringBuilder(TABLE);
        boolean pass = all.cut() >= MIN_CUT;
        for (String position : ScoringPosition.ALL) {
            Verdict one = compare(games, now, before, List.of(position), c -> true);
            pass &= one.with() <= one.without();
            bar.append(row(position + (one.with() > one.without() ? " **worse**" : ""), one));
        }
        bar.append(row("**Everyone**" + (all.cut() >= MIN_CUT ? "" : " **under 1%**"), all));
        md.append(line("## %s%n", pass ? "PASSED" : "MISSED THE BAR")).append(bar);

        md.append("\n## Not part of the bar\n\n").append(TABLE);
        md.append(row("Against usual points alone", compare(games, now, usual(games))));
        Map<Step, String> names = new EnumMap<>(Map.of(Step.LINE, "line", Step.ROLE, "role", Step.EPA, "EPA"));
        names.forEach((step, name) -> {
            for (boolean up : new boolean[] {true, false}) {
                md.append(row("Players the " + name + " signal " + (up ? "raises" : "cuts"),
                        compare(games, moved(rates, games, step, up, now), before)));
            }
        });
        Map<String, Games> low = games(data.cases.stream().filter(c -> c.season() == season).filter(SignalV2Backtest::low)
                .toList(), role, false, Map.of(season, injuries));
        md.append(row("1 to 5 usual points, where nothing was fitted",
                compare(low, through(rates, low, Step.FIRST_READS), served(low, injuries))));

        md.append("\nOne signal after another, everyone:\n\n").append(TABLE);
        for (Step step : List.of(Step.TEAMMATE, Step.ROLE, Step.EPA)) {
            md.append(row(step == Step.TEAMMATE ? "The first four, with raises and cuts apart" : "and his " + names.get(step),
                    compare(games, through(rates, games, step), before)));
        }

        Random random = new Random(SEED);
        double[] dealt = IntStream.range(0, COPIES)
                .mapToDouble(copy -> compare(games, dealt(rates, games, random), before).cut()).toArray();
        md.append(line("%nHis role and EPA signals handed to other players at his position make the average miss %.2f%% smaller,"
                + " on average over %d deals. The real ones: %.2f%%.", 100 * Arrays.stream(dealt).average().orElseThrow(), COPIES,
                100 * all.cut()));
        int weeks = data.injuries.lastWeek(season);
        List<Verdict> byWeek = IntStream.rangeClosed(1, weeks)
                .mapToObj(week -> compare(games, now, before, ScoringPosition.ALL, c -> c.week() == week)).toList();
        double[] drawn = IntStream.range(0, 4000).mapToDouble(rep -> {
            List<Verdict> of = random.ints(weeks, 0, weeks).mapToObj(byWeek::get).toList();
            return 1 - of.stream().mapToDouble(v -> v.with() * v.games()).sum()
                    / of.stream().mapToDouble(v -> v.without() * v.games()).sum();
        }).sorted().toArray();
        md.append(line("%nSmaller in %d of %d weeks. With the weeks drawn again 4,000 times, the middle 95%% is %.2f%% to %.2f%%"
                + " smaller.", byWeek.stream().filter(v -> v.with() < v.without()).count(), weeks, 100 * drawn[100],
                100 * drawn[3899]));
        return new Report(md.append(bias(all)), pass);
    }

    private static String bias(Verdict v) {
        return line("%nOn average it says %+.2f points too many, and the current signals %+.2f.", v.biasWith(), v.biasWithout());
    }

    private static Off usual(Map<String, Games> games) {
        return off(games, (of, i) -> of.usual()[i]);
    }

    /** {@code week-signals-v1}, by the code that serves it. */
    private static Off served(Map<String, Games> games, InjuryRates injuries) throws IOException {
        SignalRates before = SignalBacktest.frozen();
        Map<Case, Double> points = new IdentityHashMap<>();
        games.values().forEach(of -> SignalBacktest.served(before, injuries, of.cases())
                .forEach(said -> points.put(said.c(), said.points())));
        return off(games, (of, i) -> points.get(of.cases().get(i)));
    }

    private static Off through(SignalRates rates, Map<String, Games> games, Step last) {
        return off(games, (of, i) -> said(of.usual()[i], multipliers(fitted(rates.positions().get(of.position())), of, i), last));
    }

    /** {@code now}, for the players one signal moves one way, and NaN for the rest. */
    private static Off moved(SignalRates rates, Map<String, Games> games, Step step, boolean up, Off now) {
        Off after = through(rates, games, step);
        Off then = step == Step.LINE ? usual(games) : through(rates, games, Step.values()[step.ordinal() - 1]);
        Map<String, double[]> off = new HashMap<>();
        now.of().forEach((position, misses) -> off.put(position, IntStream.range(0, misses.length).mapToDouble(i -> {
            double move = then.of().get(position)[i] - after.of().get(position)[i];
            return up ? move > 0 ? misses[i] : Double.NaN : move < 0 ? misses[i] : Double.NaN;
        }).toArray()));
        return new Off(off);
    }

    /** Everybody keeps his other signals and gets another player's role and EPA. Not the next men, who have neither. */
    private static Off dealt(SignalRates rates, Map<String, Games> games, Random random) {
        Map<String, double[]> off = new HashMap<>();
        new TreeMap<>(games).forEach((position, of) -> {
            Map<Input, Measure> effects = fitted(rates.positions().get(position));
            List<double[]> own = IntStream.range(0, of.size()).mapToObj(i -> multipliers(effects, of, i)).toList();
            List<Integer> players = IntStream.range(0, of.size()).filter(i -> of.next()[i] == 1).boxed().toList();
            List<Integer> others = new ArrayList<>(players);
            Collections.shuffle(others, random);
            double[] misses = new double[of.size()];
            for (int i = 0; i < of.size(); i++) {
                int place = Collections.binarySearch(players, i);
                double[] by = own.get(i).clone();
                if (place >= 0) {
                    by[Step.ROLE.ordinal()] = own.get(others.get(place))[Step.ROLE.ordinal()];
                    by[Step.EPA.ordinal()] = own.get(others.get(place))[Step.EPA.ordinal()];
                }
                misses[i] = of.points()[i] - said(of.usual()[i], by, Step.FIRST_READS);
            }
            off.put(position, misses);
        });
        return new Off(off);
    }

    private interface Says {
        double points(Games of, int i);
    }

    /** Only the seasons that are graded. */
    private static Off off(Map<String, Games> games, Says says) {
        Map<String, double[]> off = new HashMap<>();
        games.forEach((position, of) -> off.put(position, IntStream.range(0, of.size()).mapToDouble(i ->
                of.season()[i] < GRADED_FROM ? Double.NaN : of.points()[i] - says.points(of, i)).toArray()));
        return new Off(off);
    }

    // ---- what the gain is made of ----------------------------------------------------

    /**
     * An average miss gets smaller when every number is only lower. So this puts the second version beside the first one's
     * numbers made lower, and counts how often each has two players in the right order. It stops at 2025.
     */
    static void worth(Path cache) throws IOException {
        SignalData data = SignalData.load(cache, FIRST - 1, FIRST, LAST, false);
        RoleData role = RoleData.load(cache, data, FIRST - 1, LAST, false);
        Map<Integer, InjuryRates> injuries = injuries(data);
        Map<String, Games> games = games(SignalBacktest.counted(data, FIRST, LAST), role, false, injuries);
        Off before = current(games, games, injuries);
        Off apart = forward(games, chosenLine());
        Off now = forward(games, chosen());
        // With hindsight: what makes a position's average miss the smallest.
        Map<String, Double> lowest = new TreeMap<>();
        for (String position : ScoringPosition.ALL) {
            lowest.put(position, IntStream.rangeClosed(200, 400).mapToObj(k -> k / 400.0).min(Comparator.comparingDouble(by ->
                    compare(games, times(games, before, p -> by), before, List.of(position), c -> true).with())).orElseThrow());
        }

        Map<String, Off> each = new LinkedHashMap<>();
        each.put("Usual points alone", usual(games));
        each.put("The current signals", before);
        each.put("Those, made as low on average as the second version", times(games, before, position ->
                said(games.get(position), now) / said(games.get(position), before)));
        each.put("Those, each position times what makes its average miss the smallest", times(games, before, lowest::get));
        each.put("The line's raises and cuts apart", apart);
        each.put("**All of the second version**", now);
        StringBuilder md = SignalBacktest.header("version 2: what the gain is made of, 2018 to 2025", data);
        md.append("""
                Written after 2026 was read, so it decides nothing. Each season is graded with effects fitted on 2015 up to the
                season before it. "In order" is how often, of two players at a position in the same week, the one with the higher
                number scored more. "Close ones" are within 2 points of each other by the current signals.

                | | Average miss | Smaller by | RMSE smaller by | Says too many | In order | Close ones |
                |---|---:|---:|---:|---:|---:|---:|
                """);
        each.forEach((name, off) -> {
            Verdict v = compare(games, off, before);
            md.append(line("| %s | %.4f | %.2f%% | %.2f%% | %+.2f | %.2f%% | %.2f%% |", name, v.with(), 100 * v.cut(),
                    100 * v.rmseCut(), v.biasWith(), 100 * inOrder(games, off, before, 1000), 100 * inOrder(games, off, before, 2)));
        });

        md.append("\nThose factors, picked with hindsight: ").append(lowest.entrySet().stream()
                .map(e -> e.getKey() + " " + e.getValue()).collect(Collectors.joining(", "))).append(".\n");
        String table = "\n" + TABLE.replace(" |\n|---|", " | Said too many before | Now |\n|---|---:|---:|");
        md.append("\n## By usual points, against the current signals\n").append(table);
        double[] usual = {5, 10, 15, 20, 1000};
        for (int k = 0; k < usual.length - 1; k++) {
            double least = usual[k];
            double most = usual[k + 1];
            md.append(high(most == 1000 ? "20 or more" : line("%.0f to %.0f", least, most).strip(),
                    compare(games, now, before, ScoringPosition.ALL, c -> c.usual() >= least && c.usual() < most)));
        }
        md.append("\n## By what his role and EPA do to his number, against the line and the rest without them\n");
        double[] moves = {-1000, -4, -2, 0, 2, 1000};
        String[] names = {"Down 4 or more", "Down 2 to 4", "Down less than 2", "Up less than 2", "Up 2 or more"};
        for (double least : new double[] {5, 15}) {
            md.append(line("%n%.0f or more usual points:", least)).append(table);
            for (int k = 0; k < names.length; k++) {
                md.append(high(names[k], compare(games, moved(now, apart, moves[k], moves[k + 1]), apart, ScoringPosition.ALL,
                        c -> c.usual() >= least)));
            }
        }
        SignalBacktest.finish("signals-v2-worth", md);
    }

    private static String high(String name, Verdict v) {
        return row(name, v).stripTrailing() + line(" %+.2f | %+.2f |", v.biasWithout(), v.biasWith());
    }

    /** The same numbers, each times its position's factor. */
    private static Off times(Map<String, Games> games, Off then, ToDoubleFunction<String> factor) {
        Map<String, double[]> off = new HashMap<>();
        then.of().forEach((position, misses) -> {
            double[] points = games.get(position).points();
            double by = factor.applyAsDouble(position);
            off.put(position, IntStream.range(0, misses.length)
                    .mapToDouble(i -> points[i] - by * (points[i] - misses[i])).toArray());
        });
        return new Off(off);
    }

    /** Everything said about a position, added up. */
    private static double said(Games games, Off off) {
        double[] misses = off.of().get(games.position());
        return IntStream.range(0, misses.length).filter(i -> !Double.isNaN(misses[i]))
                .mapToDouble(i -> games.points()[i] - misses[i]).sum();
    }

    /** {@code now}, for the players it moves by {@code least} up to {@code most} points from {@code then}. */
    private static Off moved(Off now, Off then, double least, double most) {
        Map<String, double[]> off = new HashMap<>();
        now.of().forEach((position, misses) -> off.put(position, IntStream.range(0, misses.length).mapToDouble(i -> {
            double move = then.of().get(position)[i] - misses[i];
            return move != 0 && move >= least && move < most ? misses[i] : Double.NaN;
        }).toArray()));
        return new Off(off);
    }

    /** How often the higher number scored more, over every two players {@code then} has within {@code close} points. */
    private static double inOrder(Map<String, Games> games, Off off, Off then, double close) {
        double right = 0;
        double pairs = 0;
        for (Games of : games.values()) {
            double[] misses = off.of().get(of.position());
            double[] old = then.of().get(of.position());
            Collection<List<Integer>> weeks = IntStream.range(0, of.size()).filter(i -> !Double.isNaN(misses[i])).boxed()
                    .collect(Collectors.groupingBy(i -> 100 * of.season()[i] + of.cases().get(i).week())).values();
            for (List<Integer> week : weeks) {
                for (int more : week) {
                    for (int less : week) {
                        double by = of.points()[more] - of.points()[less];
                        if (by > 0 && Math.abs(by - old[more] + old[less]) < close) {
                            double said = by - misses[more] + misses[less];
                            right += said > 0 ? 1 : said == 0 ? 0.5 : 0;
                            pairs++;
                        }
                    }
                }
            }
        }
        return right / pairs;
    }

    // ---- the report ------------------------------------------------------------------

    private static final String TABLE = "| | Players' games | Average miss before | Now | Smaller by | RMSE smaller by |\n"
            + "|---|---:|---:|---:|---:|---:|\n";

    private static String row(String name, Verdict v) {
        return line("| %s | %,d | %.4f | %.4f | %.2f%% | %.2f%% |", name, v.games(), v.without(), v.with(), 100 * v.cut(),
                100 * v.rmseCut());
    }

    private static String table(SignalRates rates) {
        StringBuilder md = new StringBuilder("As a percent of his usual stat line. A dash is an effect that was dropped.\n\n"
                + "| | Each point the line adds | Each it takes | Wind 10-14 | Wind 15+ | Under 25° | Rain or snow"
                + " | First game back | Quarterback out |\n|---|---:|---:|---:|---:|---:|---:|---:|---:|\n");
        rates.positions().forEach((position, e) -> md.append("| ").append(position).append(" | ")
                .append(String.join(" | ", percent(e.raise()), percent(-e.cut()), percent(e.wind10()), percent(e.wind15()),
                        percent(e.cold()), percent(e.wet()), percent(e.back()), percent(e.quarterbackOut()))).append(" |\n"));
        md.append("\nHis role and his EPA, against what is typical at his usual points.\n\n| | Snap share, each 10 points of it"
                + " | Its change, each 10 points | Chances worth 10% more than he scored | EPA, each 0.1 a play |\n"
                + "|---|---:|---:|---:|---:|\n");
        rates.positions().forEach((position, e) -> md.append("| ").append(position).append(" | ")
                .append(String.join(" | ", percent(e.snaps().effect() / 10), percent(e.snapChange().effect() / 10),
                        percent(e.chances().effect() / 10), percent(e.epa().effect() / 10))).append(" |\n"));
        return md.toString();
    }

    private static String percent(double share) {
        return share == 0 ? "–" : String.format(Locale.ROOT, "%+.1f%%", 100 * share);
    }

    private static String line(String format, Object... args) {
        return String.format(Locale.ROOT, format, args) + "\n";
    }
}
