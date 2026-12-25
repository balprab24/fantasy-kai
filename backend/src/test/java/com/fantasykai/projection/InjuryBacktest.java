package com.fantasykai.projection;

import com.fantasykai.injuries.BodyPart;
import com.fantasykai.injuries.InjuryOdds;
import com.fantasykai.injuries.InjuryRates;
import com.fantasykai.injuries.InjuryRates.NextMan;
import com.fantasykai.injuries.InjuryRates.Rate;
import com.fantasykai.injuries.InjuryRates.Table;
import com.fantasykai.injuries.Practice;
import com.fantasykai.projection.InjuryData.InjuryCase;
import com.fantasykai.projection.InjuryData.NextManCase;
import com.fantasykai.projections.AvailabilityStatus;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.function.ToDoubleFunction;
import java.util.stream.IntStream;
import tools.jackson.databind.MapperFeature;
import tools.jackson.databind.SerializationFeature;
import tools.jackson.databind.json.JsonMapper;

/**
 * {@code scripts/backtest.sh injuries-validate} and {@code injuries-test} (roadmap P5).
 *
 * <p>validate counts 2015-2024, makes every choice on 2025, recounts 2015-2025 with those choices and
 * writes the file production loads ({@link InjuryRates#CURRENT}). test reads 2026 through that file and
 * {@link InjuryOdds}, the class production asks, and {@code backtest.sh} refuses to run it until the file
 * is committed. The bar is in {@code docs/perf/injury-odds.md}, committed before the test ran.
 */
final class InjuryBacktest {

    static final int FIRST = 2015;
    static final int VALIDATION = 2025;
    static final int TEST = 2026;
    /** The first season a production projection reads, so 2026's usual points are production's. */
    private static final int PRODUCTION_HISTORY = 2020;

    /** The bar. Each practice group within this of what happened... */
    static final double MAX_GROUP_MISS = 0.05;
    /** ...and a Brier score at least this much lower than the best single number for everybody. */
    static final double MIN_BRIER_CUT = 0.40;

    /** docs/kai/findings.md: {@code (played + 40 x all-injury rate) / (cases + 40)}. */
    static final int SHRINKAGE = 40;

    /** A second candidate replaces the simpler one only by at least this much Brier score. */
    private static final double WORTH_IT = 0.0005;

    static final Path RATES = Path.of("src", "main", "resources", "injuries", InjuryRates.CURRENT + ".json");

    private static final JsonMapper JSON = JsonMapper.builder().enable(SerializationFeature.INDENT_OUTPUT)
            .disable(MapperFeature.SORT_PROPERTIES_ALPHABETICALLY).build();

    private InjuryBacktest() {}

    // ---- counting --------------------------------------------------------------------

    static Rate count(List<InjuryCase> cases, Predicate<InjuryCase> which) {
        List<InjuryCase> of = cases.stream().filter(which).toList();
        return Rate.counted(of.size(), (int) of.stream().filter(InjuryCase::played).count());
    }

    private static Table table(Function<Practice, Rate> rate) {
        return new Table(rate.apply(Practice.FULL), rate.apply(Practice.LIMITED), rate.apply(Practice.NONE));
    }

    private static boolean injury(BodyPart part) {
        return part != BodyPart.REST && part != BodyPart.NOT_INJURY;
    }

    /**
     * @param restApart   a rest day or a personal absence is not an injury: it stays out of the
     *                    all-injury rate, and is not pulled toward it
     * @param playingHurt a Questionable player who plays does less than usual
     * @param nextMan     the next man's fit is used; without it he keeps his usual line
     */
    static InjuryRates fit(InjuryData data, int from, int to, boolean restApart, boolean playingHurt,
            boolean nextMan) {
        List<InjuryCase> cases = data.cases.stream().filter(c -> c.season() >= from && c.season() <= to).toList();
        Table all = table(p -> count(cases, c -> c.practice() == p && (!restApart || injury(c.part()))));
        Map<BodyPart, Table> parts = new TreeMap<>();
        for (BodyPart part : BodyPart.values()) {
            if (part == BodyPart.OTHER) {
                continue;
            }
            parts.put(part, table(p -> {
                List<InjuryCase> cell = cases.stream().filter(c -> c.part() == part && c.practice() == p).toList();
                int played = (int) cell.stream().filter(InjuryCase::played).count();
                return restApart && !injury(part) ? Rate.counted(cell.size(), played)
                        : Rate.blended(cell.size(), played, SHRINKAGE, all.after(p).rate());
            }));
        }
        Map<String, NextMan> fits = new TreeMap<>();
        for (String position : List.of("QB", "RB", "TE", "WR")) {
            fits.put(position, nextMan ? fitNextMan(data.nextMen.stream()
                    .filter(c -> c.position().equals(position) && c.season() >= from && c.season() <= to).toList())
                    : new NextMan(0, 1, 0));
        }
        return new InjuryRates(InjuryRates.CURRENT, IntStream.rangeClosed(from, to).boxed().toList(),
                InjuryData.MIN_USUAL, SHRINKAGE, all, parts,
                table(p -> count(cases, c -> c.practice() == p && c.status() == AvailabilityStatus.QUESTIONABLE)),
                count(cases, c -> c.teamPosted() && c.status() == AvailabilityStatus.AVAILABLE
                        && c.practice() != Practice.NONE),
                count(cases, c -> c.status() == AvailabilityStatus.DOUBTFUL),
                playingHurt ? playingHurt(data, from, to) : 1, fits);
    }

    /**
     * What a Questionable player who played scored against his usual, over what a healthy one did: a
     * player above seven usual points drifts back toward the average whether he is hurt or not.
     */
    static double playingHurt(InjuryData data, int from, int to) {
        double usual = 0;
        double points = 0;
        for (InjuryCase c : data.cases) {
            if (c.season() >= from && c.season() <= to && c.played() && c.status() == AvailabilityStatus.QUESTIONABLE) {
                usual += c.usual();
                points += c.points();
            }
        }
        double healthyUsual = 0;
        double healthyPoints = 0;
        for (InjuryData.HealthyGame g : data.healthy) {
            if (g.season() >= from && g.season() <= to) {
                healthyUsual += g.usual();
                healthyPoints += g.points();
            }
        }
        return Math.min(1, points / usual / (healthyPoints / healthyUsual));
    }

    /** Least squares of what he scored on a start, his usual points and the starter's. */
    static NextMan fitNextMan(List<NextManCase> cases) {
        double[][] a = new double[3][4];
        for (NextManCase c : cases) {
            double[] x = {1, c.usual(), c.starterUsual(), c.points()};
            for (int i = 0; i < 3; i++) {
                for (int j = 0; j < 4; j++) {
                    a[i][j] += x[i] * x[j];
                }
            }
        }
        for (int i = 0; i < 3; i++) {
            for (int row = 0; row < 3; row++) {
                if (row != i) {
                    double by = a[row][i] / a[i][i];
                    for (int j = 0; j < 4; j++) {
                        a[row][j] -= by * a[i][j];
                    }
                }
            }
        }
        return new NextMan(a[0][3] / a[0][0], a[1][3] / a[1][1], a[2][3] / a[2][2]);
    }

    // ---- scoring ---------------------------------------------------------------------

    static double brier(List<InjuryCase> cases, ToDoubleFunction<InjuryCase> odds) {
        return cases.stream().mapToDouble(c -> Math.pow(odds.applyAsDouble(c) - (c.played() ? 1 : 0), 2))
                .average().orElseThrow();
    }

    /** The score of the best single number for these same cases, which nobody could have known beforehand. */
    static double constantBrier(List<InjuryCase> cases) {
        double rate = count(cases, c -> true).rate();
        return rate * (1 - rate);
    }

    static double beforeStatus(InjuryRates rates, InjuryCase c) {
        return InjuryOdds.practiced(rates, c.practice(), c.part()).odds();
    }

    static double withStatus(InjuryRates rates, InjuryCase c) {
        return InjuryOdds.call(rates, c.status(), c.practice(), c.part(), c.teamPosted()).odds();
    }

    /** One set of odds against what happened: a row a practice group, then the Brier score. */
    private record Graded(String markdown, boolean pass) {}

    private static Graded grade(String title, List<InjuryCase> cases, ToDoubleFunction<InjuryCase> odds) {
        StringBuilder md = new StringBuilder("### " + title + "\n\n| Last practice | Cases | Said | Played | Miss |\n"
                + "|---|---:|---:|---:|---:|\n");
        boolean pass = true;
        for (Practice practice : Practice.values()) {
            List<InjuryCase> group = cases.stream().filter(c -> c.practice() == practice).toList();
            double said = group.stream().mapToDouble(odds).average().orElseThrow();
            double happened = count(group, c -> true).rate();
            boolean within = Math.abs(said - happened) <= MAX_GROUP_MISS;
            pass &= within;
            md.append(line("| %s | %,d | %.1f%% | %.1f%% | %.1f%s |", practice, group.size(), 100 * said,
                    100 * happened, 100 * Math.abs(said - happened), within ? "" : " **over 5**"));
        }
        double brier = brier(cases, odds);
        double constant = constantBrier(cases);
        double cut = 1 - brier / constant;
        pass &= cut >= MIN_BRIER_CUT;
        md.append(line("%nBrier score **%.4f**, against %.4f for always guessing the average: **%.1f%% lower**"
                + " (the bar is 40%%).%n", brier, constant, 100 * cut));
        return new Graded(md.toString(), pass);
    }

    private static double rmse(List<NextManCase> cases, ToDoubleFunction<NextManCase> says) {
        return Math.sqrt(cases.stream().mapToDouble(c -> Math.pow(says.applyAsDouble(c) - c.points(), 2))
                .average().orElseThrow());
    }

    private static double says(InjuryRates rates, NextManCase c) {
        return c.usual() * InjuryOdds.nextManMultiplier(rates, c.position(), c.usual(), c.starterUsual()).orElse(1);
    }

    private static String nextManTable(InjuryData data, InjuryRates rates, int season) {
        StringBuilder md = new StringBuilder("| Position | Cases | Usual | Said | Scored | RMSE, said | RMSE, his usual |\n"
                + "|---|---:|---:|---:|---:|---:|---:|\n");
        for (String position : rates.nextMan().keySet()) {
            List<NextManCase> of = nextMen(data, position, season);
            if (!of.isEmpty()) {
                md.append(line("| %s | %d | %.1f | %.1f | %.1f | %.2f | %.2f |", position, of.size(),
                        of.stream().mapToDouble(NextManCase::usual).average().orElseThrow(),
                        of.stream().mapToDouble(c -> says(rates, c)).average().orElseThrow(),
                        of.stream().mapToDouble(NextManCase::points).average().orElseThrow(),
                        rmse(of, c -> says(rates, c)), rmse(of, NextManCase::usual)));
            }
        }
        return md.toString();
    }

    private static List<NextManCase> nextMen(InjuryData data, String position, int season) {
        return data.nextMen.stream().filter(c -> c.position().equals(position) && c.season() == season).toList();
    }

    private static List<InjuryCase> playedQuestionable(List<InjuryCase> cases) {
        return cases.stream().filter(c -> c.played() && c.status() == AvailabilityStatus.QUESTIONABLE).toList();
    }

    private static double pointsRmse(List<InjuryCase> cases, double multiplier) {
        return Math.sqrt(cases.stream().mapToDouble(c -> Math.pow(c.usual() * multiplier - c.points(), 2))
                .average().orElseThrow());
    }

    // ---- stages ----------------------------------------------------------------------

    static void validate(Path cache) throws IOException {
        InjuryData data = InjuryData.load(cache, FIRST - 1, FIRST, VALIDATION);
        List<InjuryCase> choose = data.cases.stream().filter(c -> c.season() == VALIDATION).toList();
        int last = VALIDATION - 1;
        StringBuilder md = header("validate", data);
        md.append(line("Counted on %d-%d: %,d cases. Chosen on %d: %,d.%n", FIRST, last,
                data.cases.size() - choose.size(), VALIDATION, choose.size()));

        InjuryRates together = fit(data, FIRST, last, false, true, true);
        InjuryRates apart = fit(data, FIRST, last, true, true, true);
        double all = brier(choose, c -> beforeStatus(together, c));
        double injuries = brier(choose, c -> beforeStatus(apart, c));
        boolean restApart = injuries < all - WORTH_IT;
        InjuryRates rates = restApart ? apart : together;

        double byPractice = brier(choose, c -> withStatus(rates, c));
        List<InjuryCase> counted = data.cases.stream().filter(c -> c.season() <= last).toList();
        double byPart = brier(choose, c -> c.status() == AvailabilityStatus.QUESTIONABLE
                ? questionableByPart(counted, rates, c) : withStatus(rates, c));
        if (byPart < byPractice - WORTH_IT) {
            throw new IllegalStateException("a questionable table by body part is worth having: add it to InjuryRates");
        }
        double noCleared = brier(choose, c -> InjuryOdds.call(rates, c.status(), c.practice(), c.part(), false).odds());
        if (byPractice >= noCleared - WORTH_IT) {
            throw new IllegalStateException("the cleared table is not worth having (Brier " + byPractice + " with it, "
                    + noCleared + " without): take it out of InjuryOdds");
        }

        md.append("\n## Choices, all on ").append(VALIDATION).append("\n\n")
                .append("| Choice | Simpler | Other | Chosen |\n|---|---|---|---|\n");
        md.append(line("| Rest days and personal absences | counted as a body part, Brier %.4f |"
                + " kept apart, %.4f | %s |", all, injuries, restApart ? "kept apart" : "counted as a body part"));
        md.append(line("| Questionable by | last practice, Brier %.4f | and body part, %.4f | last practice |",
                byPractice, byPart));
        md.append(line("| Practiced, team posted, he has no status | use his practice, Brier %.4f | its own rate, %.4f |"
                + " its own rate |", noCleared, byPractice));

        List<InjuryCase> hurt = playedQuestionable(choose);
        double multiplier = rates.questionableMultiplier();
        boolean playingHurt = pointsRmse(hurt, multiplier) < pointsRmse(hurt, 1);
        md.append(line("| Plays while questionable (%d) | his usual, RMSE %.3f | x %.3f, %.3f | %s |", hurt.size(),
                pointsRmse(hurt, 1), multiplier, pointsRmse(hurt, multiplier), playingHurt ? "x" : "his usual"));
        List<NextManCase> behind = data.nextMen.stream().filter(c -> c.season() == VALIDATION).toList();
        boolean nextMan = rmse(behind, c -> says(rates, c)) < rmse(behind, NextManCase::usual);
        md.append(line("| What the next man scores (%d) | his usual, RMSE %.3f | fitted by position, %.3f | %s |",
                behind.size(), rmse(behind, NextManCase::usual), rmse(behind, c -> says(rates, c)),
                nextMan ? "fitted" : "his usual"));

        md.append("\n## How the choices read on ").append(VALIDATION).append("\n\n");
        md.append(grade("Before a game status", choose, c -> beforeStatus(rates, c)).markdown()).append('\n');
        md.append(grade("With the game status", choose, c -> withStatus(rates, c)).markdown()).append('\n');
        md.append("### Next man up\n\n").append(nextManTable(data, rates, VALIDATION));

        InjuryRates frozen = fit(data, FIRST, VALIDATION, restApart, playingHurt, nextMan);
        Files.createDirectories(RATES.getParent());
        Files.writeString(RATES, JSON.writeValueAsString(frozen) + "\n");
        md.append(line("%n## Frozen: `%s`, counted again on %d-%d, %,d cases%n", frozen.id(), FIRST, VALIDATION,
                data.cases.size()));
        md.append(tables(frozen));
        finish("injuries-validate", md);
    }

    static void test(Path cache, String frozenCommit) throws IOException {
        InjuryRates rates = InjuryRates.load(InjuryRates.CURRENT);
        InjuryData data = InjuryData.load(cache, PRODUCTION_HISTORY, TEST, TEST);
        StringBuilder md = header("test", data);
        md.append(line("`%s`, frozen at `%s`, read on %d weeks 1-%d, which it was not counted on: %,d cases.%n",
                rates.id(), frozenCommit, TEST, data.lastWeek(TEST), data.cases.size()));

        Graded before = grade("Before a game status", data.cases, c -> beforeStatus(rates, c));
        Graded with = grade("With the game status", data.cases, c -> withStatus(rates, c));
        md.append(line("%n## %s%n", before.pass() && with.pass() ? "PASSED" : "MISSED THE BAR"));
        md.append(before.markdown()).append('\n').append(with.markdown());

        List<InjuryCase> hurt = playedQuestionable(data.cases);
        md.append("\n## Not part of the bar\n\n");
        md.append(line("%d players listed Questionable played: usual %.1f, said %.1f, scored %.1f.%n", hurt.size(),
                hurt.stream().mapToDouble(InjuryCase::usual).average().orElseThrow(),
                hurt.stream().mapToDouble(c -> c.usual() * rates.questionableMultiplier()).average().orElseThrow(),
                hurt.stream().mapToDouble(InjuryCase::points).average().orElseThrow()));
        md.append("\n### Next man up\n\n").append(nextManTable(data, rates, TEST));
        finish("injuries-test", md);
        if (!before.pass() || !with.pass()) {
            System.exit(3);
        }
    }

    private static double questionableByPart(List<InjuryCase> counted, InjuryRates rates, InjuryCase c) {
        List<InjuryCase> cell = counted.stream().filter(o -> o.status() == AvailabilityStatus.QUESTIONABLE
                && o.part() == c.part() && o.practice() == c.practice()).toList();
        return Rate.blended(cell.size(), (int) cell.stream().filter(InjuryCase::played).count(), SHRINKAGE,
                rates.questionable().after(c.practice()).rate()).rate();
    }

    // ---- the report ------------------------------------------------------------------

    private static String tables(InjuryRates rates) {
        StringBuilder md = new StringBuilder("| | Full | Limited | None |\n|---|---:|---:|---:|\n");
        Map<String, Table> rows = new java.util.LinkedHashMap<>();
        rows.put("All injuries", rates.all());
        rows.put("Questionable", rates.questionable());
        rates.parts().forEach((part, table) -> rows.put(part.name(), table));
        rows.forEach((name, table) -> md.append("| ").append(name).append(" | ")
                .append(cell(table.full())).append(" | ").append(cell(table.limited())).append(" | ")
                .append(cell(table.none())).append(" |\n"));
        md.append(line("%nDoubtful %s. Cleared %s. Plays while questionable x %.3f.%n",
                cell(rates.doubtful()), cell(rates.cleared()), rates.questionableMultiplier()));
        md.append("| Next man | Start | x his usual | x the starter's |\n|---|---:|---:|---:|\n");
        rates.nextMan().forEach((position, fit) -> md.append(line("| %s | %.2f | %.2f | %.2f |", position,
                fit.start(), fit.his(), fit.starter())));
        return md.toString();
    }

    private static String cell(Rate rate) {
        return String.format(Locale.ROOT, "%.0f%% (%,d of %,d)", 100 * rate.rate(), rate.played(), rate.cases());
    }

    private static StringBuilder header(String stage, InjuryData data) {
        StringBuilder md = new StringBuilder("# Injury odds, " + stage + "\n\nRun at " + System.getenv("BACKTEST_HEAD")
                + ". Left out, because the report does not say what he did in practice: " + data.noPractice
                + ".\n\n<details><summary>Files</summary>\n\n");
        data.files.stream().distinct().forEach(file -> md.append("- ").append(file).append('\n'));
        return md.append("\n</details>\n\n");
    }

    private static void finish(String stage, StringBuilder md) throws IOException {
        Files.createDirectories(Backtest.OUT);
        Files.writeString(Backtest.OUT.resolve(stage + "-results.md"), md);
        System.out.println(md);
    }

    private static String line(String format, Object... args) {
        return String.format(Locale.ROOT, format, args) + "\n";
    }
}
