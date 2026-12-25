package com.fantasykai.projection;

import static com.fantasykai.scoring.StreamerStat.*;

import com.fantasykai.projection.StreamerData.Row;
import com.fantasykai.scoring.StreamerRules;
import com.fantasykai.scoring.StreamerStat;
import com.fantasykai.streamers.StreamerForm;
import com.fantasykai.streamers.StreamerModel;
import com.fantasykai.streamers.StreamerModel.Fit;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.function.Predicate;
import java.util.function.ToDoubleFunction;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import tools.jackson.databind.MapperFeature;
import tools.jackson.databind.SerializationFeature;
import tools.jackson.databind.json.JsonMapper;

/**
 * {@code scripts/backtest.sh streamers-choose}, {@code streamers-validate} and {@code streamers-test} (roadmap
 * P9). The bar and the method are docs/perf/streamers.md, committed before any of this ran.
 *
 * <p>choose reads nothing after 2017 and writes the two settings. validate projects each season from 2018 to 2025
 * from the seasons before it, and writes the model only if the first line of the bar is met. test reads 2026 with
 * that model. {@code backtest.sh} refuses each until the file before it is committed.
 *
 * <p>2026 missed the second line. {@code streamers-refit} fits {@code streamers-v2}, the one the application uses, on 2015
 * to 2025 with the data mistakes fixed. It grades nothing: every season has been read.
 */
final class StreamerBacktest {

    /** The bar. */
    static final double MIN_AVERAGE = 8.5;
    static final double MIN_LEAD = 1.0;

    private static final int FIRST_FIT = 2015;
    private static final int LAST_CHOICE = 2017;
    private static final int VALIDATION_FROM = 2018;
    private static final int VALIDATION_TO = 2025;
    static final int TEST = 2026;
    private static final String ID = "streamers-v1";
    private static final StreamerRules DEFAULT = StreamerRules.SLEEPER_DEFAULT;
    private static final Path CHOICES = Path.of("src", "test", "resources", "projection", "streamers-choices.json");
    static final Path MODEL = Path.of("src", "test", "resources", "projection", ID + ".json");
    private static final Path REFIT = Path.of("src", "main", "resources", "streamers", StreamerModel.CURRENT + ".json");
    /** Where {@link StreamerModel#KICKER_INPUTS} has them. */
    private static final int INDOORS = 2;
    private static final int WIND = 3;

    private static final JsonMapper JSON = JsonMapper.builder().enable(SerializationFeature.INDENT_OUTPUT)
            .disable(MapperFeature.SORT_PROPERTIES_ALPHABETICALLY)
            .changeDefaultPropertyInclusion(i -> i.withValueInclusion(JsonInclude.Include.NON_NULL)).build();

    record Choices(double halfLife, double penalty) {}

    /** One week: what our undrafted pick scored, and the average of the drafted. */
    record Week(int season, int week, String pick, double projected, double scored, double drafted) {

        double lead() {
            return scored - drafted;
        }
    }

    private StreamerBacktest() {}

    // ---- fitting ---------------------------------------------------------------------

    static StreamerModel fit(List<Row> defenses, List<Row> kickers, int to, Choices choices) {
        return fit(ID, defenses, kickers, to, choices, false);
    }

    /** @param unknowns whether an input can be NaN. The model then carries the typical value of each */
    static StreamerModel fit(String id, List<Row> defenses, List<Row> kickers, int to, Choices choices,
            boolean unknowns) {
        List<Row> d = defenses.stream().filter(r -> r.slot().season() >= FIRST_FIT && r.slot().season() <= to).toList();
        List<Row> k = kickers.stream().filter(r -> r.slot().season() >= FIRST_FIT && r.slot().season() <= to).toList();
        double[] typicalDefense = unknowns ? typical(d, r -> true) : null;
        double[] typicalKicker = unknowns ? typical(k, r -> true) : null;
        if (unknowns) {
            // Indoors has no wind, so what stands in for a missing reading is the average outdoors.
            if (typicalKicker.length > WIND) {
                typicalKicker[WIND] = typical(k, r -> r.inputs()[INDOORS] == 0)[WIND];
            }
            d = known(d, typicalDefense);
            k = known(k, typicalKicker);
        }
        return fitted(id, d, k, to, choices, typicalDefense, typicalKicker);
    }

    private static double[] typical(List<Row> rows, Predicate<Row> of) {
        return IntStream.range(0, rows.getFirst().inputs().length).mapToDouble(i -> rows.stream().filter(of)
                .mapToDouble(r -> r.inputs()[i]).filter(v -> !Double.isNaN(v)).average().orElseThrow()).toArray();
    }

    private static List<Row> known(List<Row> rows, double[] typical) {
        return rows.stream().map(r -> new Row(r.slot(), r.name(), StreamerModel.known(r.inputs(), typical), r.line()))
                .toList();
    }

    private static StreamerModel fitted(String id, List<Row> d, List<Row> k, int to, Choices choices,
            double[] typicalDefense, double[] typicalKicker) {
        Map<StreamerStat, Fit> fits = new EnumMap<>(StreamerStat.class);
        for (StreamerStat stat : List.of(SACKS, INTERCEPTIONS, FUMBLES_RECOVERED, FUMBLES_FORCED, POINTS_ALLOWED,
                YARDS_ALLOWED)) {
            fits.put(stat, ridge(d, r -> r.line()[stat.ordinal()], choices.penalty()));
        }
        Map<StreamerStat, Double> average = new EnumMap<>(StreamerStat.class);
        for (StreamerStat stat : List.of(RETURN_TD, SAFETIES, BLOCKED_KICKS)) {
            average.put(stat, sum(d, stat) / d.size());
        }
        double tries = k.stream().mapToDouble(r -> StreamerForm.tries(r.line())).sum();
        double[] made = IntStream.range(0, DISTANCES).mapToDouble(i -> sum(k, madeFrom(i)) / tries).toArray();
        double[] missed = IntStream.range(0, DISTANCES).mapToDouble(i -> sum(k, missedFrom(i)) / tries).toArray();
        return new StreamerModel(id, IntStream.rangeClosed(FIRST_FIT, to).boxed().toList(), choices.halfLife(),
                choices.penalty(), fits, sum(d, DEFENSE_TD) / (sum(d, INTERCEPTIONS) + sum(d, FUMBLES_RECOVERED)),
                average, misses(d, fits.get(POINTS_ALLOWED), POINTS_ALLOWED),
                misses(d, fits.get(YARDS_ALLOWED), YARDS_ALLOWED),
                ridge(k, r -> StreamerForm.tries(r.line()), choices.penalty()),
                ridge(k, r -> StreamerForm.extra(r.line()), choices.penalty()), made, missed,
                sum(k, PAT_MADE) / (sum(k, PAT_MADE) + sum(k, PAT_MISSED)),
                new double[] {sum(k, FG_YARDS) / tries, sum(k, FG_YARDS_OVER_30) / tries}, typicalDefense, typicalKicker);
    }

    private static double sum(List<Row> rows, StreamerStat stat) {
        return rows.stream().mapToDouble(r -> r.line()[stat.ordinal()]).sum();
    }

    private static Fit ridge(List<Row> rows, ToDoubleFunction<Row> actual, double penalty) {
        Ridge ridge = Ridge.fit(rows.stream().map(Row::inputs).toArray(double[][]::new),
                rows.stream().mapToDouble(actual).toArray(), penalty);
        return new Fit(ridge.rawStart(), ridge.rawWeights());
    }

    /** The middles of 100 equal slices of the past misses: small enough to freeze, and the same shape. */
    private static double[] misses(List<Row> rows, Fit fit, StreamerStat stat) {
        double[] sorted = rows.stream().mapToDouble(r -> r.line()[stat.ordinal()] - fit.at(r.inputs())).sorted().toArray();
        return IntStream.range(0, 100).mapToDouble(i -> sorted[(int) ((i + 0.5) / 100 * sorted.length)]).toArray();
    }

    // ---- grading ---------------------------------------------------------------------

    static double projectedDefense(StreamerModel model, Row row, StreamerRules rules) {
        return rules.defense(model.defenseLine(row.inputs()), model.pointsMisses(), model.yardsMisses()).total();
    }

    /** The best projection outside {@code drafted} each week, against the average inside it. */
    static List<Week> grade(List<Row> rows, int season, int lastWeek, Collection<String> drafted,
            ToDoubleFunction<Row> projected, ToDoubleFunction<Row> scored) {
        Set<String> taken = new HashSet<>(drafted);
        List<Week> weeks = new ArrayList<>();
        for (int w = 1; w <= lastWeek; w++) {
            int week = w;
            List<Row> slate = rows.stream().filter(r -> r.slot().season() == season && r.slot().week() == week).toList();
            Row pick = slate.stream().filter(r -> !taken.contains(r.name()))
                    .max(Comparator.comparingDouble(projected).thenComparing(Row::name)).orElseThrow();
            weeks.add(new Week(season, week, pick.name(), projected.applyAsDouble(pick), scored.applyAsDouble(pick),
                    slate.stream().filter(r -> taken.contains(r.name())).mapToDouble(scored).average().orElseThrow()));
        }
        return weeks;
    }

    private static double mean(List<Week> weeks, ToDoubleFunction<Week> of) {
        return weeks.stream().mapToDouble(of).average().orElseThrow();
    }

    /** The middle 95% of the average over weeks drawn again and again from these. */
    static double[] interval(List<Week> weeks, ToDoubleFunction<Week> of) {
        Random random = new Random(20261225L);
        double[] means = IntStream.range(0, 4000).mapToDouble(rep -> IntStream.range(0, weeks.size())
                .mapToDouble(i -> of.applyAsDouble(weeks.get(random.nextInt(weeks.size())))).average().orElseThrow())
                .sorted().toArray();
        return new double[] {means[100], means[3899]};
    }

    static double correlation(List<Row> rows, ToDoubleFunction<Row> a, ToDoubleFunction<Row> b) {
        double ma = rows.stream().mapToDouble(a).average().orElseThrow();
        double mb = rows.stream().mapToDouble(b).average().orElseThrow();
        double ab = 0;
        double aa = 0;
        double bb = 0;
        for (Row row : rows) {
            double x = a.applyAsDouble(row) - ma;
            double y = b.applyAsDouble(row) - mb;
            ab += x * y;
            aa += x * x;
            bb += y * y;
        }
        return ab / Math.sqrt(aa * bb);
    }

    static int lastFantasyWeek(int season) {
        return season <= 2020 ? 16 : 17;
    }

    // ---- stages ----------------------------------------------------------------------

    static void choose(Path cache) throws IOException {
        StreamerData data = StreamerData.load(cache, LAST_CHOICE, false);
        StringBuilder md = new StringBuilder("| Half-life | Penalty | Defense miss | Kicker miss |\n|---:|---:|---:|---:|\n");
        Choices best = null;
        double least = Double.POSITIVE_INFINITY;
        for (double halfLife : new double[] {4, 8, 16}) {
            List<Row> defenses = data.defenses(halfLife);
            List<Row> kickers = data.kickers(halfLife);
            for (double penalty : new double[] {.01, .1, 1}) {
                Choices choices = new Choices(halfLife, penalty);
                double d = 0;
                double k = 0;
                for (int season : new int[] {2016, 2017}) {
                    StreamerModel model = fit(defenses, kickers, season - 1, choices);
                    d += defenses.stream().filter(r -> r.slot().season() == season).mapToDouble(r -> Math.abs(
                            projectedDefense(model, r, DEFAULT) - DEFAULT.defense(r.line()).total())).average().orElseThrow() / 2;
                    k += kickers.stream().filter(r -> r.slot().season() == season).mapToDouble(r -> Math.abs(
                            DEFAULT.kicker(model.kickerLine(r.inputs())).total() - DEFAULT.kicker(r.line()).total())).average()
                            .orElseThrow() / 2;
                }
                md.append(line("| %.0f | %s | %.4f | %.4f |", halfLife, penalty, d, k));
                // One pair for both: a defense and a kicker each count once.
                if (d + k < least) {
                    least = d + k;
                    best = choices;
                }
            }
        }
        Files.createDirectories(CHOICES.getParent());
        Files.writeString(CHOICES, JSON.writeValueAsString(best) + "\n");
        report("streamers-choose", "# Streamers: the two settings, chosen on 2016 and 2017\n\nChosen: half-life "
                + best.halfLife() + ", penalty " + best.penalty() + ".\n\n" + md + files(data));
    }

    static void validate(Path cache) throws IOException {
        Choices choices = JSON.readValue(Files.readString(CHOICES), Choices.class);
        StreamerData data = StreamerData.load(cache, VALIDATION_TO, false);
        List<Row> defenses = data.defenses(choices.halfLife());
        List<Row> kickers = data.kickers(choices.halfLife());
        List<StreamerModel> models = IntStream.rangeClosed(VALIDATION_FROM, VALIDATION_TO)
                .mapToObj(season -> fit(defenses, kickers, season - 1, choices)).toList();
        Report report = grade(data, defenses, kickers, models, VALIDATION_FROM, VALIDATION_TO);
        double average = mean(report.defense(), Week::scored);
        boolean pass = average >= MIN_AVERAGE;
        if (pass) {
            Files.createDirectories(MODEL.getParent());
            Files.writeString(MODEL, JSON.writeValueAsString(fit(defenses, kickers, VALIDATION_TO, choices)) + "\n");
        }
        report("streamers-validate", line("# Streamers, 2018 to 2025, each season from the ones before it%n%n"
                + "**%s.** Our undrafted defense averaged **%.2f** a week over %d weeks; the bar is %.1f.%n",
                pass ? "First line met" : "First line missed", average, report.defense().size(), MIN_AVERAGE)
                + report.markdown() + files(data));
    }

    static void test(Path cache, String frozenCommit) throws IOException {
        StreamerModel model = JSON.readValue(Files.readString(MODEL), StreamerModel.class);
        StreamerData data = StreamerData.load(cache, TEST, false);
        List<Row> defenses = data.defenses(model.halfLife());
        List<Row> kickers = data.kickers(model.halfLife());
        Report report = grade(data, defenses, kickers, List.of(model), TEST, TEST);
        double lead = mean(report.defense(), Week::lead);
        report("streamers-test", line("# Streamers, 2026, read once%n%nModel frozen in `%s`.%n%n**%s.** Our undrafted"
                + " defense beat the drafted ones by **%.2f** a week over %d weeks; the bar is %.1f.%n", frozenCommit,
                lead >= MIN_LEAD ? "Second line met" : "Second line missed", lead, report.defense().size(), MIN_LEAD)
                + report.markdown() + files(data));
    }

    static void refit(Path cache) throws IOException {
        Choices choices = JSON.readValue(Files.readString(CHOICES), Choices.class);
        StreamerModel graded = JSON.readValue(Files.readString(MODEL), StreamerModel.class);
        StreamerData before = StreamerData.load(cache, VALIDATION_TO, false);
        StreamerData data = StreamerData.load(cache, VALIDATION_TO, true);
        List<Row> defenses = data.defenses(choices.halfLife());
        List<Row> kickers = data.kickers(choices.halfLife());
        StreamerModel model = fit(StreamerModel.CURRENT, defenses, kickers, VALIDATION_TO, choices, true);
        Files.createDirectories(REFIT.getParent());
        Files.writeString(REFIT, JSON.writeValueAsString(model) + "\n");

        StringBuilder md = new StringBuilder(line("# `%s`: the data mistakes fixed, fitted on 2015 to %d%n%n**It has not been"
                + " graded on a season it had not seen, and none is left before 2027.** Same method and the same two"
                + " settings as `%s`. 2026 is not read here.%n", model.id(), VALIDATION_TO, graded.id()));
        md.append(line("What the fixes changed, 2014 to %d:%n", VALIDATION_TO));
        md.append(line("- %d games outdoors have no wind recorded. They now take the outdoor average, %.1f miles an hour,"
                + " and not calm.", data.windUnknown, model.kickerTypical()[WIND]));
        md.append(line("- %d touchdowns an offense scored on its own fumble no longer count for its defense.", data.ownFumbles));
        md.append(line("- %d games where a punter or somebody else kicked are no longer a kicker's.", data.fillIns));
        md.append(line("- Drafted kickers with no kick that season, before and after: %s.%n", IntStream.rangeClosed(
                VALIDATION_FROM, VALIDATION_TO).mapToObj(season -> season + " " + before.unmatchedKickers(season) + " "
                + data.unmatchedKickers(season)).collect(Collectors.joining(", "))));
        md.append("How far the two models' projections are apart for 2025, in default points. No result is read:\n\n"
                + "| | Games | Correlation | Average difference | Largest |\n|---|---:|---:|---:|---:|\n");
        md.append(apart("Defenses", before.defenses(choices.halfLife()), defenses,
                r -> projectedDefense(graded, r, DEFAULT), r -> projectedDefense(model, r, DEFAULT)));
        md.append(apart("Kickers", before.kickers(choices.halfLife()), kickers,
                r -> DEFAULT.kicker(graded.kickerLine(r.inputs())).total(), r -> DEFAULT.kicker(model.kickerLine(r.inputs())).total()));
        report("streamers-refit", md + files(data));
    }

    private static String apart(String who, List<Row> before, List<Row> after, ToDoubleFunction<Row> v1,
            ToDoubleFunction<Row> v2) {
        Map<StreamerData.Slot, Double> said = before.stream().filter(r -> r.slot().season() == VALIDATION_TO)
                .collect(Collectors.toMap(Row::slot, v1::applyAsDouble));
        List<Row> both = after.stream().filter(r -> said.containsKey(r.slot())).toList();
        double[] apart = both.stream().mapToDouble(r -> Math.abs(v2.applyAsDouble(r) - said.get(r.slot()))).toArray();
        return line("| %s | %d | %.3f | %.2f | %.2f |", who, both.size(),
                correlation(both, r -> said.get(r.slot()), v2), java.util.Arrays.stream(apart).average().orElseThrow(),
                java.util.Arrays.stream(apart).max().orElseThrow());
    }

    private record Report(List<Week> defense, String markdown) {}

    private static Report grade(StreamerData data, List<Row> defenses, List<Row> kickers, List<StreamerModel> models,
            int from, int to) {
        StreamerRules noFourteen = withoutFourteenToTwenty();
        List<Week> defense = new ArrayList<>();
        List<Week> byCount = new ArrayList<>();
        List<Week> atZero = new ArrayList<>();
        List<Week> kicker = new ArrayList<>();
        List<Row> graded = new ArrayList<>();
        Map<Row, Double> said = new java.util.IdentityHashMap<>();
        List<Row> gradedKickers = new ArrayList<>();
        StringBuilder seasons = new StringBuilder(
                "| Season | Weeks | Our pick | Drafted | Lead | Kicker | Drafted kickers | Lead |\n"
                + "|---|---:|---:|---:|---:|---:|---:|---:|\n");
        StringBuilder drafted = new StringBuilder();
        for (int season = from; season <= to; season++) {
            StreamerModel model = models.get(season - from);
            int last = Math.min(lastFantasyWeek(season), data.weeksPlayed.get(season));
            List<Week> d = grade(defenses, season, last, data.draftedDefenses.get(season),
                    r -> projectedDefense(model, r, DEFAULT), r -> DEFAULT.defense(r.line()).total());
            List<Week> k = grade(kickers, season, last, data.draftedKickers.get(season),
                    r -> DEFAULT.kicker(model.kickerLine(r.inputs())).total(), r -> DEFAULT.kicker(r.line()).total());
            defense.addAll(d);
            kicker.addAll(k);
            byCount.addAll(grade(defenses, season, last, data.mostDrafted.get(season),
                    r -> projectedDefense(model, r, DEFAULT), r -> DEFAULT.defense(r.line()).total()));
            atZero.addAll(grade(defenses, season, last, data.draftedDefenses.get(season),
                    r -> projectedDefense(model, r, noFourteen), r -> noFourteen.defense(r.line()).total()));
            int of = season;
            defenses.stream().filter(r -> r.slot().season() == of && r.slot().week() <= last).forEach(r -> {
                graded.add(r);
                said.put(r, projectedDefense(model, r, DEFAULT));
            });
            kickers.stream().filter(r -> r.slot().season() == of && r.slot().week() <= last).forEach(r -> {
                gradedKickers.add(r);
                said.put(r, DEFAULT.kicker(model.kickerLine(r.inputs())).total());
            });
            seasons.append(line("| %d | %d | %.2f | %.2f | %+.2f | %.2f | %.2f | %+.2f |", season, d.size(),
                    mean(d, Week::scored), mean(d, Week::drafted), mean(d, Week::lead), mean(k, Week::scored),
                    mean(k, Week::drafted), mean(k, Week::lead)));
            drafted.append(line("- %d: %s. Drafted kickers with no kick that season: %s", season,
                    String.join(", ", data.draftedDefenses.get(season)), data.unmatchedKickers(season)));
        }
        double[] average = interval(defense, Week::scored);
        double[] lead = interval(defense, Week::lead);
        double[] kickerLead = interval(kicker, Week::lead);
        StringBuilder md = new StringBuilder();
        md.append(line("%n| | Average | 95%% range |%n|---|---:|---:|"));
        md.append(line("| Our undrafted defense | %.2f | %.2f to %.2f |", mean(defense, Week::scored), average[0], average[1]));
        md.append(line("| Drafted defenses | %.2f | |", mean(defense, Week::drafted)));
        md.append(line("| Defense lead | %+.2f | %+.2f to %+.2f |", mean(defense, Week::lead), lead[0], lead[1]));
        md.append(line("| Our undrafted kicker | %.2f | |", mean(kicker, Week::scored)));
        md.append(line("| Drafted kickers | %.2f | |", mean(kicker, Week::drafted)));
        md.append(line("| Kicker lead | %+.2f | %+.2f to %+.2f |", mean(kicker, Week::lead), kickerLead[0], kickerLead[1]));
        md.append(line("%nWeeks ahead: defense %d of %d, kicker %d of %d.%n",
                defense.stream().filter(w -> w.lead() > 0).count(), defense.size(),
                kicker.stream().filter(w -> w.lead() > 0).count(), kicker.size()));
        md.append(line("We said our defense would score %.2f. Across all %,d defense games the correlation with what"
                + " happened is **%.3f**; a defense's own recent points alone get %.3f and the opponent's expected"
                + " points alone %.3f.%n", mean(defense, Week::projected), graded.size(),
                correlation(graded, said::get, r -> DEFAULT.defense(r.line()).total()),
                correlation(graded, r -> r.inputs()[8], r -> DEFAULT.defense(r.line()).total()),
                correlation(graded, r -> -r.inputs()[0], r -> DEFAULT.defense(r.line()).total())));
        md.append("## Does the order predict better than recent points?\n\n| | Games | Our order | Recent points |"
                + " Better by | 95% range |\n|---|---:|---:|---:|---:|---:|\n");
        md.append(order("Defenses", graded, said, r -> r.inputs()[8], r -> DEFAULT.defense(r.line()).total()));
        md.append(order("Kickers", gradedKickers, said, r -> r.inputs()[6], r -> DEFAULT.kicker(r.line()).total()));
        md.append("\n");
        md.append("Not part of the bar:\n\n");
        md.append(line("- Drafted read as the 12 taken in the most drafts: %.2f against %.2f, a lead of %+.2f.",
                mean(byCount, Week::scored), mean(byCount, Week::drafted), mean(byCount, Week::lead)));
        md.append(line("- With 0 points for 14 to 20 allowed, as in Sleeper's `pts_std`: %.2f against %.2f, a lead of"
                + " %+.2f.%n", mean(atZero, Week::scored), mean(atZero, Week::drafted), mean(atZero, Week::lead)));
        md.append(seasons).append("\n## Drafted defenses\n\n").append(drafted);
        md.append("\n## Every week\n\n| Season | Week | Our defense | Said | Scored | Drafted | Our kicker | Scored | Drafted |\n"
                + "|---|---:|---|---:|---:|---:|---|---:|---:|\n");
        for (int i = 0; i < defense.size(); i++) {
            Week d = defense.get(i);
            Week k = kicker.get(i);
            md.append(line("| %d | %d | %s | %.1f | %.0f | %.1f | %s | %.0f | %.1f |", d.season(), d.week(), d.pick(),
                    d.projected(), d.scored(), d.drafted(), k.pick(), k.scored(), k.drafted()));
        }
        return new Report(defense, md.toString());
    }

    /** Correlation with what happened, ours against recent points, over weeks drawn again and again. */
    private static String order(String who, List<Row> rows, Map<Row, Double> said, ToDoubleFunction<Row> recent,
            ToDoubleFunction<Row> actual) {
        double ours = correlation(rows, said::get, actual);
        double theirs = correlation(rows, recent, actual);
        List<List<Row>> weeks = new ArrayList<>(rows.stream()
                .collect(Collectors.groupingBy(r -> r.slot().season() * 100 + r.slot().week(),
                        java.util.TreeMap::new, Collectors.toList())).values());
        Random random = new Random(20261225L);
        double[] better = IntStream.range(0, 2000).mapToDouble(rep -> {
            List<Row> drawn = new ArrayList<>();
            for (int i = 0; i < weeks.size(); i++) {
                drawn.addAll(weeks.get(random.nextInt(weeks.size())));
            }
            return correlation(drawn, said::get, actual) - correlation(drawn, recent, actual);
        }).sorted().toArray();
        return line("| %s | %,d | %.3f | %.3f | %+.3f | %+.3f to %+.3f |", who, rows.size(), ours, theirs,
                ours - theirs, better[50], better[1949]);
    }

    private static StreamerRules withoutFourteenToTwenty() {
        return new StreamerRules(DEFAULT.rates(), DEFAULT.pointsAllowed().stream()
                .map(t -> t.upTo() == 20 ? new StreamerRules.Tier(20, 0) : t).toList(), DEFAULT.yardsAllowed());
    }

    static String files(StreamerData data) {
        return "\n## Files\n\nHEAD " + System.getenv("BACKTEST_HEAD") + "\n\n- " + String.join("\n- ", data.files) + "\n";
    }

    static String line(String format, Object... args) {
        return String.format(Locale.ROOT, format, args) + "\n";
    }

    static void report(String stage, String markdown) throws IOException {
        Path file = Backtest.OUT.resolve(stage + ".md");
        Files.writeString(file, markdown);
        System.out.println(markdown.lines().limit(60).reduce("", (a, b) -> a + b + "\n") + "\nwritten to " + file);
    }
}
