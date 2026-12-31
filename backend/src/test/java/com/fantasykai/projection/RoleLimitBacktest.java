package com.fantasykai.projection;

import com.fantasykai.injuries.InjuryRates;
import com.fantasykai.projection.SignalData.Case;
import com.fantasykai.projection.SignalV2Backtest.Games;
import com.fantasykai.projection.SignalV2Backtest.Input;
import com.fantasykai.projection.SignalV2Backtest.Step;
import com.fantasykai.query.ScoringPosition;
import com.fantasykai.signals.SignalRates;
import com.fantasykai.signals.SignalRates.Measure;
import java.io.IOException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Random;
import java.util.function.Predicate;
import java.util.function.ToDoubleFunction;
import java.util.stream.Collectors;
import java.util.stream.DoubleStream;
import java.util.stream.IntStream;

/**
 * {@code scripts/backtest.sh signals-v2-limits}: {@code week-signals-v2} with a limit on how far his role can move a player.
 * The rule is docs/perf/week-signals-limits.md, committed before this was written. No limit helped, so production has none.
 *
 * <p>Every season from 2018 to 2025 is graded with effects fitted on the seasons before it. A pair of limits is picked by RMSE
 * and by how many close pairs are in the right order, and the picking is tested on seasons it did not see. The bar for 2027 is
 * worked out for the same seasons, to say what to expect of it.
 */
final class RoleLimitBacktest {

    private static final int FIRST = SignalV2Backtest.FIRST;
    private static final int FROM = SignalV2Backtest.GRADED_FROM;
    private static final int LAST = SignalV2Backtest.LAST;
    /** The first season with two graded ones before it to pick on. */
    private static final int PICKED_FROM = FROM + 2;

    /** Players no further apart than this by the line alone are close. */
    private static final double CLOSE = 2;
    /** Usual points of the players who are also looked at on their own. */
    private static final double HIGH = 15;

    private static final double NO_LIMIT = Double.POSITIVE_INFINITY;
    private static final double[] SHARES = {0.05, 0.10, 0.15, 0.20, 0.25, 0.30, NO_LIMIT};
    private static final double[] POINTS = {1, 1.5, 2, 2.5, 3, 4, NO_LIMIT};

    private static final int DRAWS = 4000;
    private static final long SEED = 7;

    private RoleLimitBacktest() {}

    /**
     * The most his role can take off, and the most it can add.
     *
     * @param points whether they are points of his usual number, in Half PPR, or a share of his number
     */
    record Limit(boolean points, double down, double up) {

        static final Limit NONE = new Limit(false, NO_LIMIT, NO_LIMIT);
        static final Limit NO_ROLE = new Limit(false, 0, 0);

        static List<Limit> all() {
            List<Limit> all = new ArrayList<>();
            for (boolean points : new boolean[] {false, true}) {
                for (double down : most(points)) {
                    for (double up : most(points)) {
                        if (down != NO_LIMIT || up != NO_LIMIT) {
                            all.add(new Limit(points, down, up));
                        }
                    }
                }
            }
            return all;
        }

        static double[] most(boolean points) {
            return points ? POINTS : SHARES;
        }

        double role(double multiplier, double usual) {
            double of = points ? usual : 1;
            return 1 + Math.clamp(multiplier - 1, -down / of, up / of);
        }

        String text(double most) {
            return most == NO_LIMIT ? "no limit" : number(points ? most : 100 * most) + (points ? " points" : "%");
        }

        @Override
        public String toString() {
            return equals(NONE) ? "no limit" : text(down) + " down, " + text(up) + " up";
        }
    }

    // ---- the games -------------------------------------------------------------------

    /**
     * One graded game.
     *
     * @param by    what each signal multiplies his line by, by {@link Step}, with nothing limited
     * @param alone his usual points and the line alone
     */
    private record Row(Case c, double[] by, double alone) {

        double role() {
            return by[Step.ROLE.ordinal()];
        }

        /** With his role and his EPA off. They are the last two. */
        double rest() {
            return SignalV2Backtest.said(c.usual(), by, Step.TEAMMATE);
        }

        boolean nextMan() {
            return by[Step.TEAMMATE.ordinal()] > 1;
        }

        double said(Limit limit) {
            double[] limited = by.clone();
            limited[Step.ROLE.ordinal()] = limit.role(role(), c.usual());
            return SignalV2Backtest.said(c.usual(), limited, Step.FIRST_READS);
        }

        boolean high() {
            return c.usual() >= HIGH;
        }
    }

    /** Two players at a position in the same week who are close by the line alone, by their place in the rows. */
    private record Pair(int scoredMore, int scoredLess) {}

    private static List<Row> rows(Map<String, Games> games) {
        List<Row> rows = new ArrayList<>();
        for (Games of : games.values()) {
            for (int season = FROM; season <= LAST; season++) {
                Map<Input, Measure> effects = SignalV2Backtest.fit(of, FIRST, season - 1,
                        SignalV2Backtest.chosen().of().get(of.position()));
                for (int i : of.in(season, season)) {
                    double[] by = SignalV2Backtest.multipliers(effects, of, i);
                    rows.add(new Row(of.cases().get(i), by, SignalV2Backtest.said(of.usual()[i], by, Step.LINE)));
                }
            }
        }
        return rows;
    }

    private static List<Pair> pairs(List<Row> rows) {
        record Week(String position, int season, int week) {}
        Collection<List<Integer>> weeks = IntStream.range(0, rows.size()).boxed().collect(Collectors.groupingBy(i -> {
            Case c = rows.get(i).c();
            return new Week(c.position(), c.season(), c.week());
        })).values();
        List<Pair> pairs = new ArrayList<>();
        for (List<Integer> week : weeks) {
            for (int more : week) {
                for (int less : week) {
                    if (rows.get(more).c().points() > rows.get(less).c().points()
                            && Math.abs(rows.get(more).alone() - rows.get(less).alone()) <= CLOSE) {
                        pairs.add(new Pair(more, less));
                    }
                }
            }
        }
        return pairs;
    }

    // ---- grading ---------------------------------------------------------------------

    /**
     * Some games, added up.
     *
     * @param over what was said, less what he scored
     */
    private record Tally(int games, double miss, double square, double over, int pairs, double right) {

        static final Tally NOTHING = new Tally(0, 0, 0, 0, 0, 0);

        Tally plus(Tally more) {
            return new Tally(games + more.games, miss + more.miss, square + more.square, over + more.over,
                    pairs + more.pairs, right + more.right);
        }

        double averageMiss() {
            return miss / games;
        }

        double rmse() {
            return Math.sqrt(square / games);
        }

        double inOrder() {
            return right / pairs;
        }

        double tooMany() {
            return over / games;
        }

        /** The standard error of {@link #tooMany}. */
        double luck() {
            return Math.sqrt((square / games - tooMany() * tooMany()) / games);
        }

        boolean betterThan(Tally other) {
            return rmse() < other.rmse() && inOrder() > other.inOrder();
        }

        boolean noWorseThan(Tally other) {
            return rmse() <= other.rmse() && inOrder() >= other.inOrder();
        }

        /** What each part of the bar for 2027 asks. */
        boolean beats(Tally alone) {
            return betterThan(alone) && averageMiss() < alone.averageMiss();
        }
    }

    private record Graded(List<Row> rows, List<Pair> pairs) {

        double[] said(ToDoubleFunction<Row> says) {
            return rows.stream().mapToDouble(says).toArray();
        }

        double[] said(Limit limit) {
            return said(row -> row.said(limit));
        }

        /** Both players of a pair have to be among {@code which}. */
        Tally tally(double[] said, Predicate<Row> which) {
            boolean[] in = new boolean[said.length];
            Tally all = Tally.NOTHING;
            for (int i = 0; i < said.length; i++) {
                in[i] = which.test(rows.get(i));
                if (in[i]) {
                    double off = said[i] - rows.get(i).c().points();
                    all = all.plus(new Tally(1, Math.abs(off), off * off, off, 0, 0));
                }
            }
            int close = 0;
            double right = 0;
            for (Pair pair : pairs) {
                if (in[pair.scoredMore()] && in[pair.scoredLess()]) {
                    double by = said[pair.scoredMore()] - said[pair.scoredLess()];
                    close++;
                    right += by > 0 ? 1 : by == 0 ? 0.5 : 0;
                }
            }
            return all.plus(new Tally(0, 0, 0, 0, close, right));
        }

        Tried tried(Limit limit) {
            double[] said = said(limit);
            List<Tally> everybody = new ArrayList<>();
            List<Tally> high = new ArrayList<>();
            for (int season = FROM; season <= LAST; season++) {
                int only = season;
                everybody.add(tally(said, row -> row.c().season() == only));
                high.add(tally(said, row -> row.c().season() == only && row.high()));
            }
            return new Tried(limit, everybody, high);
        }
    }

    /** One limit, season by season. */
    private record Tried(Limit limit, List<Tally> everybody, List<Tally> high) {

        Tally over(boolean high, int from, int to) {
            return (high ? this.high : everybody).subList(from - FROM, to - FROM + 1).stream().reduce(Tally.NOTHING, Tally::plus);
        }

        /** Step 5 of the rule. */
        boolean passes(Tried none, int from, int to) {
            return over(false, from, to).betterThan(none.over(false, from, to))
                    && over(true, from, to).noWorseThan(none.over(true, from, to));
        }
    }

    /** Step 6. */
    private static Tried pick(List<Tried> tried, Tried none, int from, int to) {
        return tried.stream().filter(one -> one.passes(none, from, to))
                .min(Comparator.comparingDouble(one -> one.over(false, from, to).rmse())).orElse(none);
    }

    // ---- the stage -------------------------------------------------------------------

    static void run(Path cache) throws IOException {
        SignalData data = SignalData.load(cache, FIRST - 1, FIRST, LAST, false);
        RoleData role = RoleData.load(cache, data, FIRST - 1, LAST, false);
        Map<Integer, InjuryRates> injuries = SignalV2Backtest.injuries(data);
        Map<String, Games> games =
                SignalV2Backtest.games(SignalBacktest.counted(data, FIRST, LAST), role, false, injuries);
        List<Row> rows = rows(games);
        Graded graded = new Graded(rows, pairs(rows));
        Tried none = graded.tried(Limit.NONE);
        List<Tried> tried = Limit.all().parallelStream().map(graded::tried).toList();
        Limit picked = pick(tried, none, FROM, LAST).limit();

        StringBuilder md = SignalBacktest.header("version 2 with a limit on his role, 2018 to 2025", data);
        md.append(line("%,d players' games and %,d close pairs, %d to %d. Each season is graded with effects fitted on %d up to"
                + " the season before it. No 2026 file is read.", rows.size(), graded.pairs().size(), FROM, LAST, FIRST));
        md.append(sizes(rows));
        md.append("\n## Every pair of limits, against no limit\n\nHow much smaller the RMSE is, and how many more of a hundred"
                + " close pairs are in the right order. **Bold** passes.\n");
        for (boolean points : new boolean[] {false, true}) {
            for (boolean high : new boolean[] {false, true}) {
                md.append(grid(tried, none, points, high));
            }
        }
        md.append(line("%n%d of %d pass. **Picked: %s.** %s", tried.stream().filter(one -> one.passes(none, FROM, LAST)).count(),
                tried.size(), picked, drawnAgain(graded, picked)));
        md.append(picking(tried, none));

        double[] unlimited = graded.said(Limit.NONE);
        double[] limited = graded.said(picked);
        md.append("\n## The one picked on all eight seasons, against no limit\n\n").append(HEAD.formatted("no limit"));
        parts().forEach((name, in) -> md.append(against(name, graded.tally(limited, in), graded.tally(unlimited, in))));
        md.append(touched(graded, picked)).append(typical(games));

        md.append("\n## The bar for 2027, on the seasons there are\n\nIt has two parts, and both have to pass. `week-signals-v2` has"
                + " no limit here.\n");
        double[] alone = graded.said(Row::alone);
        double[] rest = graded.said(Row::rest);
        md.append(bar("The first part, against his usual points and the line alone", "the line alone", graded, unlimited, alone,
                row -> true));
        md.append(bar("The first part without the next men", "the line alone", graded, unlimited, alone, row -> !row.nextMan()));
        md.append(bar("The second part, against itself with his role and his EPA off", "without them", graded, unlimited, rest,
                row -> true));
        md.append(bar("The second part without the next men", "without them", graded, unlimited, rest, row -> !row.nextMan()));
        md.append(bar("Why there is a second part: with his role and his EPA off, against the line alone", "the line alone", graded,
                rest, alone, row -> true));
        SignalBacktest.finish("signals-v2-limits", md);
    }

    private static String bar(String title, String than, Graded graded, double[] said, double[] before, Predicate<Row> which) {
        StringBuilder md = new StringBuilder(line("%n%s: %,d players' games.%n", title, graded.tally(said, which).games()))
                .append(HEAD.formatted(than));
        parts().forEach((name, in) -> {
            Tally now = graded.tally(said, in.and(which));
            Tally then = graded.tally(before, in.and(which));
            md.append(against(name + (now.beats(then) ? "" : ": **misses**"), now, then));
        });
        return md.toString();
    }

    /** Step 7: each season with what the ones before it pick. */
    private static String picking(List<Tried> tried, Tried none) {
        StringBuilder md = new StringBuilder("\n## The picking, on seasons it did not see\n\n").append(HEAD.formatted("no limit"));
        Tally[] all = {Tally.NOTHING, Tally.NOTHING, Tally.NOTHING, Tally.NOTHING};
        for (int season = PICKED_FROM; season <= LAST; season++) {
            Tried then = pick(tried, none, FROM, season - 1);
            Tally[] of = {then.over(false, season, season), none.over(false, season, season), then.over(true, season, season),
                    none.over(true, season, season)};
            Arrays.setAll(all, k -> all[k].plus(of[k]));
            md.append(against(season + ": " + then.limit(), of[0], of[1]));
        }
        md.append(against("**Together**", all[0], all[1])).append(against("**15 or more usual points**", all[2], all[3]));
        boolean passes = all[0].betterThan(all[1]) && all[2].noWorseThan(all[3]);
        return md.append(line("%nOf %,d close pairs, %,.0f are in the right order, and %,.0f with no limit. **%s**", all[0].pairs(),
                all[0].right(), all[1].right(), passes ? "It passes." : "It does not pass, so no limit helped.")).toString();
    }

    /** How sure the gain is, with the weeks drawn again. */
    private static String drawnAgain(Graded graded, Limit limit) {
        record Week(int season, int week) {}
        List<Week> weeks = graded.rows().stream().map(row -> new Week(row.c().season(), row.c().week())).distinct().toList();
        List<List<Tally>> of = Arrays.stream(new Limit[] {limit, Limit.NONE}).map(graded::said).map(said -> weeks.stream()
                .map(week -> graded.tally(said, row -> row.c().season() == week.season() && row.c().week() == week.week()))
                .toList()).toList();
        Random random = new Random(SEED);
        double[][] gains = new double[2][DRAWS];
        for (int draw = 0; draw < DRAWS; draw++) {
            int[] drawn = random.ints(weeks.size(), 0, weeks.size()).toArray();
            Tally now = Arrays.stream(drawn).mapToObj(of.get(0)::get).reduce(Tally.NOTHING, Tally::plus);
            Tally before = Arrays.stream(drawn).mapToObj(of.get(1)::get).reduce(Tally.NOTHING, Tally::plus);
            gains[0][draw] = 100 * (1 - now.rmse() / before.rmse());
            gains[1][draw] = 100 * (now.inOrder() - before.inOrder());
        }
        Arrays.stream(gains).forEach(Arrays::sort);
        return String.format(Locale.ROOT, "With the weeks drawn again %,d times, the middle 95%% runs from %+.3f%% to %+.3f%% on RMSE,"
                + " and from %+.2f to %+.2f close pairs of a hundred.", DRAWS, gains[0][DRAWS / 40], gains[0][DRAWS - 1 - DRAWS / 40],
                gains[1][DRAWS / 40], gains[1][DRAWS - 1 - DRAWS / 40]);
    }

    // ---- the report ------------------------------------------------------------------

    private static final String HEAD = "| | RMSE, %1$s | Now | Close pairs, %1$s | Now | Average miss, %1$s | Now |\n"
            + "|---|---:|---:|---:|---:|---:|---:|\n";

    private static String against(String name, Tally now, Tally before) {
        return line("| %s | %.4f | %.4f | %.2f%% | %.2f%% | %.4f | %.4f |", name, before.rmse(), now.rmse(),
                100 * before.inOrder(), 100 * now.inOrder(), before.averageMiss(), now.averageMiss());
    }

    private static Map<String, Predicate<Row>> parts() {
        Map<String, Predicate<Row>> parts = new LinkedHashMap<>();
        for (int season = FROM; season <= LAST; season++) {
            int only = season;
            parts.put(String.valueOf(season), row -> row.c().season() == only);
        }
        ScoringPosition.ALL.forEach(position -> parts.put(position, row -> row.c().position().equals(position)));
        parts.put("Under 15 usual points", row -> !row.high());
        parts.put("15 or more", Row::high);
        parts.put("**Everybody**", row -> true);
        return parts;
    }

    private static String sizes(List<Row> rows) {
        StringBuilder md = new StringBuilder("\n## How far his role moves a player, with no limit\n\nOf the ones it moves, as a share"
                + " of his number and in points of his usual number.\n\n| | Players' games | Half are under | One in ten is over"
                + " | One in a hundred | The most |\n|---|---:|---:|---:|---:|---:|\n");
        for (boolean high : new boolean[] {false, true}) {
            for (int way : new int[] {-1, 1}) {
                List<Row> moved = rows.stream().filter(row -> way * (row.role() - 1) > 0 && (row.high() || !high)).toList();
                double[] shares = moved.stream().mapToDouble(row -> way * (row.role() - 1)).sorted().toArray();
                double[] points = moved.stream().mapToDouble(row -> way * (row.role() - 1) * row.c().usual()).sorted().toArray();
                md.append(line("| %s%s | %,d | %s |", way < 0 ? "Down" : "Up", high ? ", 15 or more usual points" : "",
                        moved.size(), DoubleStream.of(0.5, 0.9, 0.99, 1).mapToObj(share -> {
                            int at = (int) Math.min(moved.size() - 1, share * moved.size());
                            return String.format(Locale.ROOT, "%.0f%%, %.1f points", 100 * shares[at], points[at]);
                        }).collect(Collectors.joining(" | "))));
            }
        }
        return md.toString();
    }

    private static String grid(List<Tried> tried, Tried none, boolean points, boolean high) {
        double[] most = Limit.most(points);
        Limit kind = new Limit(points, NO_LIMIT, NO_LIMIT);
        Map<Limit, Tried> by = tried.stream().collect(Collectors.toMap(Tried::limit, one -> one));
        Tally before = none.over(high, FROM, LAST);
        StringBuilder md = new StringBuilder(line("%n%s, %s:%n%n| Down \\ up | %s |%n|---%s|",
                points ? "In points" : "As a share of his number", high ? "players with 15 or more usual points" : "everybody",
                DoubleStream.of(most).mapToObj(kind::text).collect(Collectors.joining(" | ")), "|---:".repeat(most.length)));
        for (double down : most) {
            md.append("| ").append(kind.text(down));
            for (double up : most) {
                Tried one = by.get(new Limit(points, down, up));
                if (one == null) {
                    md.append(" | –");
                    continue;
                }
                Tally now = one.over(high, FROM, LAST);
                md.append(String.format(Locale.ROOT, one.passes(none, FROM, LAST) ? " | **%+.3f%%, %+.2f**" : " | %+.3f%%, %+.2f",
                        100 * (1 - now.rmse() / before.rmse()), 100 * (now.inOrder() - before.inOrder())));
            }
            md.append(" |\n");
        }
        return md.toString();
    }

    /** Said too many, by usual points, for the players whose role goes past the limit. */
    private static String touched(Graded graded, Limit limit) {
        StringBuilder md = new StringBuilder("\nOnly the games where his role alone goes past it. \"Luck\" is how far off the average"
                + " over that many games is by chance, about two times in three.\n\n| | Usual points | Players' games | Said too many,"
                + " with no role signal | No limit | Now | Luck | RMSE, with no role signal | No limit | Now |\n"
                + "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|\n");
        List<double[]> said = List.of(graded.said(Limit.NO_ROLE), graded.said(Limit.NONE), graded.said(limit));
        for (int way : new int[] {-1, 1}) {
            double most = way < 0 ? limit.down() : limit.up();
            if (most == NO_LIMIT) {
                continue;
            }
            double[][] groups = {{0, 1000}, {0, HIGH}, {HIGH, 1000}, {HIGH, 20}, {20, 25}, {25, 1000}};
            for (double[] usual : groups) {
                List<Tally> of = said.stream().map(points -> graded.tally(points, row -> row.c().usual() >= usual[0]
                        && row.c().usual() < usual[1]
                        && way * (row.role() - limit.role(row.role(), row.c().usual())) > 1e-9)).toList();
                if (of.getFirst().games() > 0) {
                    md.append(line("| %s more than %s | %s | %,d | %s | ±%.2f | %s |", way < 0 ? "It takes off" : "It adds",
                            limit.text(most), usual[1] == 1000 ? usual[0] == 0 ? "all" : number(usual[0]) + " or more"
                                    : usual[0] == 0 ? "under " + number(usual[1]) : number(usual[0]) + " to " + number(usual[1]),
                            of.getFirst().games(), of.stream().map(one -> String.format(Locale.ROOT, "%+.2f", one.tooMany()))
                                    .collect(Collectors.joining(" | ")), of.get(1).luck(),
                            of.stream().map(one -> String.format(Locale.ROOT, "%.4f", one.rmse())).collect(Collectors.joining(" | "))));
                }
            }
        }
        return md.toString();
    }

    /** Snap shares only. No score is read for it. */
    private static String typical(Map<String, Games> games) {
        SignalRates frozen = SignalRates.load(SignalV2Backtest.ID);
        StringBuilder md = new StringBuilder(line("%n## What a typical snap share is%n%nIn `%s` it is a straight line on usual points."
                + " On average over the games that was fitted on, %d to %d:%n%n| | Usual points | Players' games | They played | Called"
                + " typical |%n|---|---|---:|---:|---:|", frozen.id(), FIRST, LAST));
        double[] usual = {5, 10, 15, 20, 25, 1000};
        for (String position : List.of("RB", "WR", "TE")) {
            Games of = games.get(position);
            double[] share = of.input()[Input.SNAPS.ordinal()];
            for (int k = 0; k < usual.length - 1; k++) {
                double least = usual[k];
                double most = usual[k + 1];
                int[] in = IntStream.range(0, of.size()).filter(i -> of.usual()[i] >= least && of.usual()[i] < most
                        && !Double.isNaN(share[i])).toArray();
                if (in.length > 0) {
                    md.append(line("| %s | %s | %,d | %.0f%% | %.0f%% |", position, most == 1000 ? number(least) + " or more"
                            : number(least) + " to " + number(most), in.length, 100 * Arrays.stream(in).mapToDouble(i -> share[i])
                            .average().orElseThrow(), 100 * Arrays.stream(in).mapToDouble(i -> frozen.of(position).snaps()
                            .typical(of.usual()[i])).average().orElseThrow()));
                }
            }
        }
        return md.toString();
    }

    private static String number(double value) {
        return Math.abs(value - Math.rint(value)) < 1e-9 ? String.valueOf(Math.round(value)) : String.valueOf(value);
    }

    private static String line(String format, Object... args) {
        return String.format(Locale.ROOT, format, args) + "\n";
    }
}
