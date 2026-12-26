package com.fantasykai.projection;

import com.fantasykai.injuries.InjuryOdds;
import com.fantasykai.injuries.InjuryRates;
import com.fantasykai.projection.SignalData.Case;
import com.fantasykai.query.ScoringPosition;
import com.fantasykai.signals.SignalRates;
import com.fantasykai.signals.SignalRates.Effects;
import com.fantasykai.signals.SignalRates.Measure;
import com.fantasykai.signals.WeekSignal;
import com.fantasykai.signals.WeekSignals;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.OptionalDouble;
import java.util.Random;
import java.util.Set;
import java.util.TreeMap;
import java.util.function.Predicate;
import java.util.stream.IntStream;
import tools.jackson.databind.MapperFeature;
import tools.jackson.databind.SerializationFeature;
import tools.jackson.databind.json.JsonMapper;

/**
 * {@code scripts/backtest.sh signals-validate} and {@code signals-test} (roadmap P7).
 *
 * <p>validate fits 2015-2024, makes every choice on 2025, fits 2015-2025 again with those choices and
 * writes {@code week-signals-v1.json}. test reads 2026 through that file and {@link WeekSignals}, the class
 * production asks, and {@code backtest.sh} refuses to run it until the file is committed. The bar is in
 * {@code docs/perf/week-signals.md}, committed before either ran. {@link SignalV2Backtest} is the version after it.
 */
final class SignalBacktest {

    /** The bar's second line. Its first is that no position gets worse. */
    static final double MIN_TOUCHED_CUT = 0.02;

    /** Prompt 7: drop any signal worth less than a tenth of a point. */
    private static final double SMALLEST = 0.1;

    private static final int SHUFFLES = 40;
    private static final long SEED = 7;

    static final String ID = "week-signals-v1";
    static final Path RATES = Path.of("src", "main", "resources", "signals", ID + ".json");

    private static final JsonMapper JSON = JsonMapper.builder().enable(SerializationFeature.INDENT_OUTPUT)
            .disable(MapperFeature.SORT_PROPERTIES_ALPHABETICALLY).build();

    private SignalBacktest() {}

    /** The frozen file, as this version wrote it: one effect for the line, and nothing about the player's own games. */
    private record File(String id, List<Integer> seasons, double minUsual, double smallest,
            Map<String, Position> positions) {

        private record Position(double line, double wind10, double wind15, double cold, double wet, double back,
                double quarterbackOut) {}
    }

    private static final Measure NONE = new Measure(0, 0, 0, 0, 0);

    /** This version, in the shape {@link WeekSignals} asks for: the line's one effect is both its raise and its cut. */
    static SignalRates frozen() throws IOException {
        File file = JSON.readValue(Files.readString(RATES), File.class);
        Map<String, Effects> positions = new TreeMap<>();
        file.positions().forEach((position, e) -> positions.put(position, new Effects(e.line(), e.line(), e.wind10(),
                e.wind15(), e.cold(), e.wet(), e.back(), e.quarterbackOut(), NONE, NONE, NONE, NONE)));
        return new SignalRates(file.id(), file.seasons(), file.minUsual(), file.smallest(), positions);
    }

    private static void freeze(SignalRates rates) throws IOException {
        Map<String, File.Position> positions = new TreeMap<>();
        rates.positions().forEach((position, e) -> positions.put(position, new File.Position(e.raise(), e.wind10(),
                e.wind15(), e.cold(), e.wet(), e.back(), e.quarterbackOut())));
        Files.createDirectories(RATES.getParent());
        Files.writeString(RATES, JSON.writeValueAsString(
                new File(rates.id(), rates.seasons(), rates.minUsual(), rates.smallest(), positions)) + "\n");
    }

    // ---- fitting ---------------------------------------------------------------------

    /** One column of the regression, and the signal it is part of. */
    enum Column {
        LINE(WeekSignal.LINE), WIND10(WeekSignal.WEATHER), WIND15(WeekSignal.WEATHER), COLD(WeekSignal.WEATHER),
        WET(WeekSignal.WEATHER), INDOORS(WeekSignal.WEATHER), BACK(WeekSignal.BACK),
        QUARTERBACK_OUT(WeekSignal.TEAMMATE);

        private final WeekSignal signal;

        Column(WeekSignal signal) {
            this.signal = signal;
        }
    }

    /**
     * One way to fit the effects. {@link #CHOSEN} is the one that is served; the rest are what it was
     * chosen over.
     *
     * @param share    an effect is a share of his usual points; if not, it is points
     * @param ownGames the line is against his team's in his own recent games; if not, the average team's
     * @param hurtOnly a first game back is one he was hurt before; if not, any after a game he missed
     * @param indoors  being indoors has an effect too
     * @param drop     effects under a tenth of a point go, and so do any that help where they can only hurt.
     *                 Indoors can do either
     */
    record Way(boolean share, boolean ownGames, boolean hurtOnly, boolean indoors, boolean drop) {}

    static final Way CHOSEN = new Way(true, true, true, false, true);

    record Fit(Way way, double averageTeam, Map<String, Map<Column, Double>> effects) {}

    static double input(Column column, Case c, Way way, double averageTeam) {
        SignalData.Weather w = c.weather();
        return switch (column) {
            case LINE -> c.teamPoints() == null || c.recentTeamPoints() == null ? 0
                    : c.teamPoints() - (way.ownGames() ? c.recentTeamPoints() : averageTeam);
            case WIND10 -> flag(w != null && w.wind() != null && w.wind() >= WeekSignals.WIND
                    && w.wind() < WeekSignals.STRONG_WIND);
            case WIND15 -> flag(w != null && w.wind() != null && w.wind() >= WeekSignals.STRONG_WIND);
            case COLD -> flag(w != null && w.temp() != null && w.temp() < WeekSignals.COLD);
            case WET -> flag(w != null && w.rainChance() != null && w.rainChance() == 100);
            case INDOORS -> flag(w == null);
            case BACK -> flag(way.hurtOnly() ? c.back() : c.missedLast());
            case QUARTERBACK_OUT -> flag(c.quarterbackOut());
        };
    }

    private static double flag(boolean on) {
        return on ? 1 : 0;
    }

    static Fit fit(List<Case> cases, Way way) {
        double averageTeam = cases.stream().filter(c -> c.teamPoints() != null).mapToDouble(Case::teamPoints)
                .average().orElseThrow();
        Map<String, Map<Column, Double>> effects = new TreeMap<>();
        for (String position : ScoringPosition.ALL) {
            List<Case> of = cases.stream().filter(c -> c.position().equals(position)).toList();
            Set<Column> columns = EnumSet.allOf(Column.class);
            if (!way.indoors()) {
                columns.remove(Column.INDOORS);
            }
            if (position.equals("QB")) {
                columns.remove(Column.QUARTERBACK_OUT);
            }
            Map<Column, Double> fitted = regress(of, List.copyOf(columns), way, averageTeam);
            // The weakest goes first, since the others change once it has.
            for (Optional<Column> weakest = weakest(of, fitted, way); weakest.isPresent();
                    weakest = weakest(of, fitted, way)) {
                columns.remove(weakest.get());
                fitted = regress(of, List.copyOf(columns), way, averageTeam);
            }
            effects.put(position, fitted);
        }
        return new Fit(way, averageTeam, effects);
    }

    /** The smallest effect that should be dropped, if any should. */
    private static Optional<Column> weakest(List<Case> cases, Map<Column, Double> fitted, Way way) {
        if (!way.drop()) {
            return Optional.empty();
        }
        Map<Column, Double> worth = new EnumMap<>(Column.class);
        fitted.forEach((column, effect) -> worth.put(column, Math.abs(effect) * (way.share()
                ? cases.stream().filter(c -> input(column, c, way, 0) != 0).mapToDouble(Case::usual).average().orElse(0)
                : 1)));
        return fitted.keySet().stream().filter(column -> column != Column.LINE)
                .filter(column -> column != Column.INDOORS && fitted.get(column) > 0 || worth.get(column) < SMALLEST)
                .min(Comparator.comparingDouble(worth::get));
    }

    /** Least squares of what he scored on a start, his usual points and each column. */
    private static Map<Column, Double> regress(List<Case> cases, List<Column> columns, Way way, double averageTeam) {
        int n = columns.size() + 2;
        double[][] a = new double[n][n];
        double[] b = new double[n];
        double[] x = new double[n];
        for (Case c : cases) {
            x[0] = 1;
            x[1] = c.usual();
            for (int i = 2; i < n; i++) {
                x[i] = input(columns.get(i - 2), c, way, averageTeam) * (way.share() ? c.usual() : 1);
            }
            for (int i = 0; i < n; i++) {
                b[i] += x[i] * c.points();
                for (int j = 0; j < n; j++) {
                    a[i][j] += x[i] * x[j];
                }
            }
        }
        double[] solved = Ridge.solve(a, b);
        Map<Column, Double> effects = new EnumMap<>(Column.class);
        for (int i = 2; i < n; i++) {
            effects.put(columns.get(i - 2), solved[i]);
        }
        return effects;
    }

    static SignalRates rates(Fit fit, int from, int to) {
        Map<String, Effects> positions = new TreeMap<>();
        fit.effects().forEach((position, e) -> positions.put(position, new Effects(e.get(Column.LINE),
                e.get(Column.LINE), e.getOrDefault(Column.WIND10, 0.0), e.getOrDefault(Column.WIND15, 0.0),
                e.getOrDefault(Column.COLD, 0.0), e.getOrDefault(Column.WET, 0.0),
                e.getOrDefault(Column.BACK, 0.0), e.getOrDefault(Column.QUARTERBACK_OUT, 0.0), NONE, NONE, NONE, NONE)));
        return new SignalRates(ID, IntStream.rangeClosed(from, to).boxed().toList(),
                SignalData.MIN_USUAL, SMALLEST, positions);
    }

    // ---- saying a number -------------------------------------------------------------

    /**
     * @param nextMan he was given the next man's number
     * @param touched he has a weather, first-game-back or teammate signal
     */
    record Said(Case c, double points, Set<WeekSignal> signals, boolean nextMan) {

        boolean touched() {
            return signals.contains(WeekSignal.WEATHER) || signals.contains(WeekSignal.BACK)
                    || signals.contains(WeekSignal.TEAMMATE);
        }
    }

    static double nextMan(InjuryRates injuries, Case c) {
        OptionalDouble multiplier = c.starterUsual() == null
                || !InjuryOdds.NEXT_MAN_NUMBERED.contains(c.position())
                ? OptionalDouble.empty()
                : InjuryOdds.nextManMultiplier(injuries, c.position(), c.usual(), c.starterUsual());
        return multiplier.orElse(1);
    }

    /** As served: {@link WeekSignals}, from the inputs. */
    static Map<WeekSignal, Double> multipliers(SignalRates rates, InjuryRates injuries, Case c) {
        Effects of = rates.of(c.position());
        Map<WeekSignal, Double> multipliers = new EnumMap<>(WeekSignal.class);
        if (c.teamPoints() != null && c.recentTeamPoints() != null) {
            multipliers.put(WeekSignal.LINE, WeekSignals.line(of, c.teamPoints(), c.recentTeamPoints()));
        }
        if (c.weather() != null) {
            multipliers.put(WeekSignal.WEATHER,
                    WeekSignals.weather(of, c.weather().temp(), c.weather().wind(), c.weather().rainChance()));
        }
        if (c.back()) {
            multipliers.put(WeekSignal.BACK, WeekSignals.back(of));
        }
        double next = nextMan(injuries, c);
        if (next > 1 || c.quarterbackOut()) {
            multipliers.put(WeekSignal.TEAMMATE, next > 1 ? next : WeekSignals.quarterbackOut(of));
        }
        return multipliers;
    }

    private static Said said(SignalRates rates, Case c, Map<WeekSignal, Double> multipliers, boolean nextMan) {
        Map<WeekSignal, Double> kept = WeekSignals.kept(rates, c.usual(), multipliers);
        double points = c.usual();
        for (double multiplier : kept.values()) {
            points *= multiplier;
        }
        return new Said(c, points, kept.keySet(), nextMan && kept.containsKey(WeekSignal.TEAMMATE));
    }

    static List<Said> served(SignalRates rates, InjuryRates injuries, List<Case> cases) {
        return cases.stream().map(c -> said(rates, c, multipliers(rates, injuries, c), nextMan(injuries, c) > 1))
                .toList();
    }

    /** Any way at all, for comparing them: the same steps in the same order, and a small one dropped. */
    private static List<Said> compared(Fit fit, InjuryRates injuries, List<Case> cases) {
        return cases.stream().map(c -> {
            double points = c.usual();
            Set<WeekSignal> signals = EnumSet.noneOf(WeekSignal.class);
            double next = nextMan(injuries, c);
            for (WeekSignal signal : WeekSignal.values()) {
                double change = fit.effects().get(c.position()).entrySet().stream()
                        .filter(e -> e.getKey().signal == signal)
                        .mapToDouble(e -> e.getValue() * input(e.getKey(), c, fit.way(), fit.averageTeam())).sum();
                double after = signal == WeekSignal.TEAMMATE && next > 1 ? points * next
                        : fit.way().share() ? points * (1 + change) : points + change;
                if (Math.abs(after - points) >= SMALLEST) {
                    points = after;
                    signals.add(signal);
                }
            }
            return new Said(c, points, signals, next > 1 && signals.contains(WeekSignal.TEAMMATE));
        }).toList();
    }

    /**
     * The same multipliers handed to other players at the position: what cutting anybody's number is worth.
     * Not the next man's, which is made from his own usual points and is nonsense on anybody else's.
     */
    private static List<Said> shuffled(SignalRates rates, InjuryRates injuries, List<Case> cases, Random random) {
        List<Said> said = new ArrayList<>();
        for (String position : ScoringPosition.ALL) {
            List<Case> of = cases.stream().filter(c -> c.position().equals(position) && nextMan(injuries, c) == 1)
                    .toList();
            List<Map<WeekSignal, Double>> dealt = new ArrayList<>(
                    of.stream().map(c -> multipliers(rates, injuries, c)).toList());
            Collections.shuffle(dealt, random);
            for (int i = 0; i < of.size(); i++) {
                said.add(said(rates, of.get(i), dealt.get(i), false));
            }
        }
        return said;
    }

    // ---- grading ---------------------------------------------------------------------

    /** Average miss and root-mean-square miss, from his usual points alone and with the signals. */
    private record Miss(int cases, double usual, double with, double usualRmse, double withRmse) {

        double cut() {
            return 1 - with / usual;
        }

        double rmseCut() {
            return 1 - withRmse / usualRmse;
        }
    }

    private static Miss miss(List<Said> all, Predicate<Said> which) {
        List<Said> of = all.stream().filter(which).toList();
        return new Miss(of.size(),
                of.stream().mapToDouble(s -> Math.abs(s.c().points() - s.c().usual())).average().orElse(0),
                of.stream().mapToDouble(s -> Math.abs(s.c().points() - s.points())).average().orElse(0),
                Math.sqrt(of.stream().mapToDouble(s -> Math.pow(s.c().points() - s.c().usual(), 2))
                        .average().orElse(0)),
                Math.sqrt(of.stream().mapToDouble(s -> Math.pow(s.c().points() - s.points(), 2))
                        .average().orElse(0)));
    }

    private static final String HEAD = "| | Players' games | Miss, usual points | Miss, with signals | Smaller by |"
            + " RMSE smaller by |\n|---|---:|---:|---:|---:|---:|\n";

    private static String row(String name, Miss m) {
        return line("| %s | %,d | %.3f | %.3f | %.2f%% | %.2f%% |", name, m.cases(), m.usual(), m.with(),
                100 * m.cut(), 100 * m.rmseCut());
    }

    private record Graded(String markdown, boolean pass) {}

    /** Both lines of the bar on these rows. */
    private static Graded grade(String title, List<Said> said, Predicate<Said> which) {
        StringBuilder md = new StringBuilder("### " + title + "\n\n" + HEAD);
        boolean pass = true;
        for (String position : ScoringPosition.ALL) {
            Miss miss = miss(said, s -> which.test(s) && s.c().position().equals(position));
            boolean worse = miss.with() > miss.usual();
            pass &= !worse;
            md.append(row(position + (worse ? " **worse**" : ""), miss));
        }
        md.append(row("Everyone", miss(said, which)));
        Miss touched = miss(said, s -> which.test(s) && s.touched());
        boolean enough = touched.cut() >= MIN_TOUCHED_CUT;
        md.append(row("**Touched**" + (enough ? "" : " **under 2%**"), touched));
        return new Graded(md.toString(), pass & enough);
    }

    private static String beside(SignalRates rates, InjuryRates injuries, List<Case> cases, List<Said> said) {
        StringBuilder md = new StringBuilder(HEAD);
        md.append(row("Line", miss(said, s -> s.signals().contains(WeekSignal.LINE))));
        md.append(row("Weather", miss(said, s -> s.signals().contains(WeekSignal.WEATHER))));
        md.append(row("First game back", miss(said, s -> s.signals().contains(WeekSignal.BACK))));
        md.append(row("Quarterback out", miss(said,
                s -> s.signals().contains(WeekSignal.TEAMMATE) && !s.nextMan())));
        md.append(row("Next man up", miss(said, Said::nextMan)));
        md.append(row("Any signal, the line too", miss(said, s -> !s.signals().isEmpty())));
        List<Said> under = served(rates, injuries,
                cases.stream().filter(c -> c.usual() < SignalData.MIN_USUAL).toList());
        md.append(row("Touched, under 5 usual points", miss(under, Said::touched)));

        Random random = new Random(SEED);
        List<Case> counted = said.stream().map(Said::c).toList();
        List<Miss> dealt = IntStream.range(0, SHUFFLES)
                .mapToObj(i -> miss(shuffled(rates, injuries, counted, random), Said::touched)).toList();
        md.append(line("| Touched, the signals dealt to the wrong players | | | | %.2f%% | %.2f%% |",
                100 * dealt.stream().mapToDouble(Miss::cut).average().orElseThrow(),
                100 * dealt.stream().mapToDouble(Miss::rmseCut).average().orElseThrow()));
        return md.append(line("%nThe last row leaves out the next man, is the average of %d deals, and is what cutting"
                + " anybody's number gives. Below zero is a bigger miss.", SHUFFLES)).toString();
    }

    static List<Case> counted(SignalData data, int from, int to) {
        return data.cases.stream().filter(c -> c.season() >= from && c.season() <= to)
                .filter(c -> c.usual() >= SignalData.MIN_USUAL).toList();
    }

    // ---- stages ----------------------------------------------------------------------

    static void validate(Path cache) throws IOException {
        int first = InjuryBacktest.FIRST;
        int choose = InjuryBacktest.VALIDATION;
        SignalData data = SignalData.load(cache, first - 1, first, choose, false);
        List<Case> fitted = counted(data, first, choose - 1);
        List<Case> chosenOn = counted(data, choose, choose);
        // Fitted again without 2025, which injury-odds-v1 has seen.
        InjuryRates injuries = InjuryBacktest.fit(data.injuries, first, choose - 1, true, true, true);

        StringBuilder md = header("validate", data);
        md.append(line("Fitted on %d-%d: %,d games. Chosen on %d: %,d.%n", first, choose - 1, fitted.size(), choose,
                chosenOn.size()));
        md.append("## Choices, all on ").append(choose)
                .append("\n\nThe average miss on everyone, then on the touched. Every other choice stays as served.")
                .append("\n\n| Choice | Served | Other way |\n|---|---|---|\n");
        Fit fit = fit(fitted, CHOSEN);
        List<Said> chosen = compared(fit, injuries, chosenOn);
        choice(md, "An effect is", "a share of his usual points", chosen, "points", fitted, injuries, chosenOn,
                new Way(false, true, true, false, true));
        choice(md, "The line is against", "his own recent games", chosen, "the average team", fitted, injuries,
                chosenOn, new Way(true, false, true, false, true));
        choice(md, "First game back", "only if he was hurt", chosen, "after any missed game", fitted, injuries,
                chosenOn, new Way(true, true, false, false, true));
        choice(md, "Being indoors", "is no signal", chosen, "has an effect", fitted, injuries, chosenOn,
                new Way(true, true, true, true, true));
        choice(md, "Small and backward effects", "are dropped", chosen, "are kept", fitted, injuries, chosenOn,
                new Way(true, true, true, false, false));

        SignalRates rates = rates(fit, first, choose - 1);
        List<Said> said = served(rates, injuries, chosenOn);
        for (int i = 0; i < said.size(); i++) {
            if (Math.abs(said.get(i).points() - chosen.get(i).points()) > 1e-9) {
                throw new IllegalStateException("WeekSignals does not serve what was fitted: " + said.get(i));
            }
        }
        md.append("\n## How the choices read on ").append(choose).append("\n\n");
        md.append(line("Fitted on %d-%d. %s", first, choose - 1, table(rates)));
        md.append(grade("Everyone", said, s -> true).markdown()).append('\n');
        md.append(grade("Without the next man's rows", said, s -> !s.nextMan()).markdown()).append('\n');
        md.append("### Beside the bar\n\n").append(beside(rates, injuries, inSeason(data, choose), said));

        List<Case> all = counted(data, first, choose);
        SignalRates frozen = rates(fit(all, CHOSEN), first, choose);
        freeze(frozen);
        md.append(line("%n## Frozen: `%s`, fitted again on %d-%d, %,d games%n", frozen.id(), first, choose,
                all.size()));
        md.append(table(frozen));
        finish("signals-validate", md);
    }

    static void test(Path cache, String frozenCommit) throws IOException {
        int season = InjuryBacktest.TEST;
        SignalRates rates = frozen();
        InjuryRates injuries = InjuryRates.load(InjuryRates.CURRENT);
        SignalData data = SignalData.load(cache, InjuryBacktest.PRODUCTION_HISTORY, season, season, true);
        List<Said> said = served(rates, injuries, counted(data, season, season));

        StringBuilder md = header("test", data);
        md.append(line("`%s`, frozen at `%s`, read on %d weeks 1-%d, which it was not fitted on: %,d games.%n",
                rates.id(), frozenCommit, season, data.injuries.lastWeek(season), said.size()));
        Graded all = grade("Everyone", said, s -> true);
        Graded without = grade("Without the next man's rows", said, s -> !s.nextMan());
        md.append(line("%n## %s%n", all.pass() && without.pass() ? "PASSED" : "MISSED THE BAR"));
        md.append(all.markdown()).append('\n').append(without.markdown());
        md.append("\n## Not part of the bar\n\n").append(beside(rates, injuries, inSeason(data, season), said));
        finish("signals-test", md);
        if (!all.pass() || !without.pass()) {
            System.exit(3);
        }
    }

    private static List<Case> inSeason(SignalData data, int season) {
        return data.cases.stream().filter(c -> c.season() == season).toList();
    }

    private static void choice(StringBuilder md, String what, String served, List<Said> chosen, String other,
            List<Case> fitted, InjuryRates injuries, List<Case> chosenOn, Way way) {
        List<Said> instead = compared(fit(fitted, way), injuries, chosenOn);
        md.append(line("| %s | %s: %.3f, %s | %s: %.3f, %s |", what, served, miss(chosen, s -> true).with(),
                touched(chosen), other, miss(instead, s -> true).with(), touched(instead)));
    }

    private static String touched(List<Said> said) {
        Miss miss = miss(said, Said::touched);
        return String.format(Locale.ROOT, "%.2f%% smaller on %,d", 100 * miss.cut(), miss.cases());
    }

    // ---- the report ------------------------------------------------------------------

    private static String table(SignalRates rates) {
        StringBuilder md = new StringBuilder(
                "As a percent of his usual stat line. A dash is an effect that was dropped.\n\n"
                + "| | Each point the line adds | Wind 10-14 | Wind 15+ | Under 25° | Rain or snow | First game back"
                + " | Quarterback out |\n|---|---:|---:|---:|---:|---:|---:|---:|\n");
        rates.positions().forEach((position, e) -> md.append("| ").append(position).append(" | ")
                .append(String.join(" | ", percent(e.raise()), percent(e.wind10()), percent(e.wind15()),
                        percent(e.cold()), percent(e.wet()), percent(e.back()), percent(e.quarterbackOut())))
                .append(" |\n"));
        return md.toString();
    }

    private static String percent(double share) {
        return share == 0 ? "–" : String.format(Locale.ROOT, "%+.1f%%", 100 * share);
    }

    static StringBuilder header(String stage, SignalData data) {
        StringBuilder md = new StringBuilder("# Week signals, " + stage + "\n\nRun at " + System.getenv("BACKTEST_HEAD")
                + ". Outdoor games with no weather note, so nobody can say whether it rained: " + data.noNote
                + ".\n\n<details><summary>Files</summary>\n\n");
        data.injuries.files.stream().distinct().forEach(file -> md.append("- ").append(file).append('\n'));
        return md.append("\n</details>\n\n");
    }

    static void finish(String stage, StringBuilder md) throws IOException {
        Files.createDirectories(Backtest.OUT);
        Files.writeString(Backtest.OUT.resolve(stage + "-results.md"), md);
        System.out.println(md);
    }

    private static String line(String format, Object... args) {
        return String.format(Locale.ROOT, format, args) + "\n";
    }
}
