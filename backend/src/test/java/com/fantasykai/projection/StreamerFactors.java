package com.fantasykai.projection;

import static com.fantasykai.projection.StreamerBacktest.line;
import static com.fantasykai.scoring.StreamerStat.*;

import com.fantasykai.projection.StreamerBacktest.Choices;
import com.fantasykai.projection.StreamerData.Row;
import com.fantasykai.projection.StreamerData.Side;
import com.fantasykai.projection.StreamerData.Slot;
import com.fantasykai.projection.StreamerPlays.Offense;
import com.fantasykai.scoring.StreamerRules;
import com.fantasykai.scoring.StreamerStat;
import com.fantasykai.streamers.StreamerForm;
import com.fantasykai.streamers.StreamerForm.Kicks;
import com.fantasykai.streamers.StreamerModel;
import com.fantasykai.streamers.StreamerModel.Fit;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.TreeMap;
import java.util.function.Function;
import java.util.function.ToDoubleFunction;
import java.util.stream.Collectors;
import java.util.stream.DoubleStream;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import tools.jackson.databind.json.JsonMapper;

/**
 * {@code scripts/backtest.sh streamers-factors}: does knowing more before kickoff lower the average miss? The rule and
 * every definition are docs/perf/streamers-factors.md, committed before this ran.
 *
 * <p>A factor is extra inputs on the model's own rows, fitted by {@link StreamerBacktest#fit} and scored by
 * {@link StreamerModel}, so what is graded is what would be served.
 */
final class StreamerFactors {

    static final int FROM = 2015;
    static final int FIRST = 2018;
    static final int LAST = 2025;
    static final int MOST = 5;
    private static final int SHUFFLES = 200;
    /** Games of his that his accuracy looks at, and the pulls toward the average it can choose from. */
    private static final int ACCURACY_GAMES = 100;
    private static final double[] PULLS = {25, 50, 100, 200, 400, 800};
    private static final StreamerRules DEFAULT = StreamerRules.SLEEPER_DEFAULT;
    private static final Path CHOICES = Path.of("src", "test", "resources", "projection", "streamers-choices.json");

    /** @param makes whether its numbers also move the share of kicks that are good */
    enum Factor {
        GOES_FOR_IT("Goes for it", true, false), STALLS("Drives that stall", true, false),
        ACCURACY("His accuracy", true, true), RAIN("Rain", true, true), COLD("Cold", true, true),
        ALTITUDE("Altitude", true, true),
        BACKUP("Backup quarterback", false, false), PRESSURE("Pressure allowed", false, false),
        PACE("Pace", false, false), WEATHER("Weather", false, false), STARTERS_OUT("Its own starters out", false, false);

        final String title;
        final boolean kicking;
        final boolean makes;

        Factor(String title, boolean kicking, boolean makes) {
            this.title = title;
            this.kicking = kicking;
            this.makes = makes;
        }

        static List<Factor> of(boolean kicking) {
            return Arrays.stream(values()).filter(f -> f.kicking == kicking).toList();
        }
    }

    /** One team's game: the model's row, and each factor's numbers. NaN is not known. */
    record Game(Row row, Map<Factor, double[]> factors) {}

    /** Projects a game's points. */
    private interface Model extends ToDoubleFunction<Game> {}

    private StreamerFactors() {}

    // ---- the numbers -----------------------------------------------------------------

    /** Every team's game with every factor, from the games before it and nothing later. */
    static List<Game> games(StreamerData data, StreamerPlays plays, StreamerAbsences absences, Map<Slot, Day> days,
            double halfLife, boolean kicking) {
        Map<Slot, Row> rows = (kicking ? data.kickers(halfLife) : data.defenses(halfLife)).stream()
                .filter(r -> r.slot().season() >= FROM).collect(Collectors.toMap(Row::slot, r -> r));
        Map<String, List<Slot>> past = new HashMap<>();
        Map<Slot, Double> above = new HashMap<>();
        StreamerPlays.League league = new StreamerPlays.League();
        Kicking makes = new Kicking();
        List<Game> games = new ArrayList<>();
        data.inOrder(week -> {
            for (Slot slot : week) {
                Row row = rows.get(slot);
                if (row != null) {
                    games.add(new Game(row, kicking
                            ? kicker(data, plays, days.get(slot), past, above, halfLife, slot, makes.of(row.name()))
                            : defense(data, plays, absences, days.get(slot), past, halfLife, slot)));
                }
            }
            league.add(week.getFirst().season(), week.stream().map(plays.offenses::get).filter(o -> o != null).toList());
            week.forEach(slot -> {
                past.computeIfAbsent(slot.team(), t -> new ArrayList<>()).addFirst(slot);
                Offense offense = plays.offenses.get(slot);
                if (offense != null) {
                    above.put(slot, league.above(offense));
                }
            });
            makes.add(week.getFirst().season(), week.stream()
                    .flatMap(s -> data.kicks.getOrDefault(s, Map.of()).values().stream()).filter(Kicks::kicker).toList());
        });
        return games;
    }

    private static Map<Factor, double[]> kicker(StreamerData data, StreamerPlays plays, Day day,
            Map<String, List<Slot>> past, Map<Slot, Double> above, double halfLife, Slot slot, double[] his) {
        Side side = data.sides.get(slot);
        List<Slot> own = past.getOrDefault(slot.team(), List.of());
        // What the defense across from him forced is what the teams it played did.
        List<Slot> faced = past.getOrDefault(side.opponent(), List.of()).stream()
                .map(s -> new Slot(s.season(), s.week(), data.sides.get(s).opponent())).toList();
        return Map.of(
                Factor.GOES_FOR_IT, new double[] {ratio(plays, own, halfLife, (s, o) -> above.get(s),
                        (s, o) -> o.fourths.values().stream().mapToInt(t -> t[0]).sum())},
                Factor.STALLS, new double[] {ratio(plays, own, halfLife, (s, o) -> o.stalled, (s, o) -> o.reached),
                    ratio(plays, faced, halfLife, (s, o) -> o.stalled, (s, o) -> o.reached)},
                Factor.ACCURACY, his,
                Factor.RAIN, new double[] {day.rain()},
                Factor.COLD, new double[] {day.cold()},
                Factor.ALTITUDE, new double[] {day.high() ? 1 : 0});
    }

    private static Map<Factor, double[]> defense(StreamerData data, StreamerPlays plays, StreamerAbsences absences, Day day,
            Map<String, List<Slot>> past, double halfLife, Slot slot) {
        Side side = data.sides.get(slot);
        List<Slot> own = past.getOrDefault(slot.team(), List.of());
        List<Slot> them = past.getOrDefault(side.opponent(), List.of());
        Slot across = new Slot(slot.season(), slot.week(), side.opponent());
        return Map.of(
                Factor.BACKUP, new double[] {absences.quarterbackOut(across, them) ? 1 : 0},
                Factor.PRESSURE, new double[] {ratio(plays, them, halfLife, (s, o) -> o.counts.pressured(), (s, o) -> o.counts.dropbacks())},
                Factor.PACE, new double[] {ratio(plays, them, halfLife, (s, o) -> o.counts.seconds(), (s, o) -> o.counts.gaps()),
                    ratio(plays, own, halfLife, (s, o) -> o.counts.seconds(), (s, o) -> o.counts.gaps())},
                Factor.WEATHER, new double[] {side.matchup().indoors() ? 1 : 0,
                    side.matchup().indoors() ? 0 : side.matchup().wind(), day.cold(), day.rain()},
                Factor.STARTERS_OUT, new double[] {absences.startersOut(slot, own)});
    }

    private interface Count {
        double of(Slot slot, Offense offense);
    }

    /** One count over another across a team's last games, the newest counting most. */
    private static double ratio(StreamerPlays plays, List<Slot> newestFirst, double halfLife, Count top, Count bottom) {
        double a = 0;
        double b = 0;
        for (int age = 0; age < Math.min(newestFirst.size(), StreamerModel.FORM_GAMES); age++) {
            Offense offense = plays.offenses.get(newestFirst.get(age));
            if (offense != null) {
                double weight = Math.pow(0.5, age / halfLife);
                a += weight * top.of(newestFirst.get(age), offense);
                b += weight * bottom.of(newestFirst.get(age), offense);
            }
        }
        return b == 0 ? Double.NaN : a / b;
    }

    /** @param cold degrees under 40; {@code rain} is 0 or 1. Both 0 indoors and NaN when nobody wrote it down */
    record Day(double temp, double cold, double rain, boolean high) {}

    static Map<Slot, Day> days(StreamerData data, Path games, Map<String, String> notes) throws IOException {
        Map<Slot, Day> days = new HashMap<>();
        data.each(games, r -> {
            int season = Integer.parseInt(r.get("season"));
            if (season < FROM || season > LAST || !"REG".equals(r.get("game_type"))) {
                return;
            }
            boolean indoors = "dome".equals(r.get("roof")) || "closed".equals(r.get("roof"));
            SignalData.Weather w = SignalData.weather(r.get("temp"), "", notes.getOrDefault(r.get("game_id"), ""));
            String stadium = r.get("stadium_id");
            Day day = new Day(w.temp() == null ? Double.NaN : w.temp(), indoors ? 0 : w.temp() == null ? Double.NaN : Math.max(0, 40 - w.temp()),
                    indoors ? 0 : w.rainChance() == null ? Double.NaN : w.rainChance() / 100.0,
                    stadium.startsWith("MEX") || stadium.startsWith("DEN") && !"Neutral".equals(r.get("location")));
            int week = Integer.parseInt(r.get("week"));
            days.put(new Slot(season, week, StreamerData.today(r.get("home_team"))), day);
            days.put(new Slot(season, week, StreamerData.today(r.get("away_team"))), day);
        });
        return days;
    }

    /** Each kicker's makes against the league's from the same distances. */
    static final class Kicking {
        private final Map<String, List<double[]>> his = new HashMap<>();
        private final List<double[][]> weeks = new ArrayList<>();
        private final List<Integer> seasons = new ArrayList<>();

        /** Makes above the league's, and tries: over his last games, before this week. */
        double[] of(String kicker) {
            double[] sum = new double[2];
            his.getOrDefault(kicker, List.of()).stream().limit(ACCURACY_GAMES).forEach(g -> {
                sum[0] += g[0];
                sum[1] += g[1];
            });
            return sum;
        }

        void add(int season, List<Kicks<String>> week) {
            double[][] tally = new double[DISTANCES][2];
            week.forEach(k -> count(k.line(), tally));
            weeks.add(tally);
            seasons.add(season);
            double[][] league = new double[DISTANCES][2];
            for (int i = 0; i < weeks.size(); i++) {
                if (seasons.get(i) >= season - 1) {
                    for (int d = 0; d < DISTANCES; d++) {
                        league[d][0] += weeks.get(i)[d][0];
                        league[d][1] += weeks.get(i)[d][1];
                    }
                }
            }
            week.forEach(k -> {
                double[][] own = new double[DISTANCES][2];
                count(k.line(), own);
                double above = 0;
                double tries = 0;
                for (int d = 0; d < DISTANCES; d++) {
                    if (own[d][1] > 0) {
                        above += own[d][0] - own[d][1] * league[d][0] / league[d][1];
                        tries += own[d][1];
                    }
                }
                his.computeIfAbsent(k.who(), w -> new ArrayList<>()).addFirst(new double[] {above, tries});
            });
        }

        private static void count(double[] line, double[][] tally) {
            for (int d = 0; d < DISTANCES; d++) {
                tally[d][0] += line[madeFrom(d).ordinal()];
                tally[d][1] += line[madeFrom(d).ordinal()] + line[missedFrom(d).ordinal()];
            }
        }
    }

    // ---- the models ------------------------------------------------------------------

    /** The current model with these factors' numbers after its own. */
    private static Model fit(List<Game> games, List<Factor> factors, boolean kicking, int to, Choices choices) {
        List<Factor> volume = factors.stream().filter(f -> f != Factor.ACCURACY).toList();
        Function<Game, Row> with = g -> withFactors(g, volume);
        List<Row> rows = games.stream().filter(g -> g.row().slot().season() <= to).map(with).toList();
        if (!kicking) {
            StreamerModel model = StreamerBacktest.fit("factors", rows, rows.stream().map(StreamerFactors::kickerless).toList(),
                    to, choices, true);
            return g -> StreamerBacktest.projectedDefense(model, with.apply(g), DEFAULT);
        }
        StreamerModel model = StreamerBacktest.fit("factors", rows.stream().map(StreamerFactors::defenseless).toList(), rows, to,
                choices, true);
        List<Factor> makes = factors.stream().filter(f -> f.makes).toList();
        if (makes.isEmpty()) {
            return g -> DEFAULT.kicker(model.kickerLine(with.apply(g).inputs())).total();
        }
        Makes good = Makes.fit(games.stream().filter(g -> g.row().slot().season() <= to).toList(), makes, model, choices);
        return g -> DEFAULT.kicker(good.apply(model, model.kickerLine(with.apply(g).inputs()), g)).total();
    }

    /** {@link StreamerBacktest#fit} fits both positions at once; the one not asked about gets an empty row. */
    private static Row kickerless(Row row) {
        double[] line = new double[StreamerStat.COUNT];
        line[FG_MADE_30_39.ordinal()] = 1;
        line[PAT_MADE.ordinal()] = 1;
        return new Row(row.slot(), row.name(), new double[] {0}, line);
    }

    private static Row defenseless(Row row) {
        double[] line = new double[StreamerStat.COUNT];
        line[INTERCEPTIONS.ordinal()] = 1;
        return new Row(row.slot(), row.name(), new double[] {0}, line);
    }

    /**
     * How much likelier than the league's a kick is to be good. One line for every distance, spread over them by how
     * unsure each is, so it moves a 55-yard try and hardly a 25-yard one.
     */
    record Makes(List<Factor> factors, double pull, double[] typical, double start, double[] weights) {

        static Makes fit(List<Game> games, List<Factor> factors, StreamerModel model, Choices choices) {
            Makes best = null;
            double least = Double.POSITIVE_INFINITY;
            for (double pull : factors.contains(Factor.ACCURACY) ? PULLS : new double[] {1}) {
                List<double[]> x = new ArrayList<>();
                List<Double> y = new ArrayList<>();
                List<double[]> inputs = games.stream().map(g -> inputs(factors, pull, g)).toList();
                double[] typical = IntStream.range(0, inputs.getFirst().length).mapToDouble(i -> inputs.stream()
                        .mapToDouble(v -> v[i]).filter(v -> !Double.isNaN(v)).average().orElseThrow()).toArray();
                for (int i = 0; i < games.size(); i++) {
                    double[] known = StreamerModel.known(inputs.get(i), typical);
                    double[] line = games.get(i).row().line();
                    for (int d = 0; d < DISTANCES; d++) {
                        double usual = usual(model, d);
                        for (int k = 0; k < line[madeFrom(d).ordinal()]; k++) {
                            x.add(known);
                            y.add(1 - usual);
                        }
                        for (int k = 0; k < line[missedFrom(d).ordinal()]; k++) {
                            x.add(known);
                            y.add(-usual);
                        }
                    }
                }
                Ridge ridge = Ridge.fit(x.toArray(double[][]::new), y.stream().mapToDouble(v -> v).toArray(), choices.penalty());
                double miss = IntStream.range(0, x.size()).mapToDouble(i -> Math.pow(y.get(i) - ridge.predict(x.get(i)), 2)).sum();
                if (miss < least) {
                    least = miss;
                    best = new Makes(factors, pull, typical, ridge.rawStart(), ridge.rawWeights());
                }
            }
            return best;
        }

        private static double[] inputs(List<Factor> factors, double pull, Game game) {
            return factors.stream().flatMapToDouble(f -> {
                double[] value = game.factors().get(f);
                return f == Factor.ACCURACY ? DoubleStream.of(value[0] / (value[1] + pull)) : Arrays.stream(value);
            }).toArray();
        }

        private static double usual(StreamerModel model, int d) {
            double tries = model.made()[d] + model.missed()[d];
            return tries == 0 ? 0 : model.made()[d] / tries;
        }

        double[] apply(StreamerModel model, double[] line, Game game) {
            double[] x = StreamerModel.known(inputs(factors, pull, game), typical);
            double change = start;
            for (int i = 0; i < x.length; i++) {
                change += weights[i] * x[i];
            }
            double unsure = 0;
            for (int d = 0; d < DISTANCES; d++) {
                double usual = usual(model, d);
                unsure += (model.made()[d] + model.missed()[d]) * usual * (1 - usual);
            }
            double[] moved = line.clone();
            for (int d = 0; d < DISTANCES; d++) {
                double usual = usual(model, d);
                double tries = line[madeFrom(d).ordinal()] + line[missedFrom(d).ordinal()];
                double good = Math.clamp(usual + change * usual * (1 - usual) / unsure, 0, 1);
                moved[madeFrom(d).ordinal()] = tries * good;
                moved[missedFrom(d).ordinal()] = tries * (1 - good);
            }
            return moved;
        }
    }

    /** One input, what the betting line expects, and the same method. */
    private static Model lineAlone(List<Game> games, boolean kicking, int to, Choices choices) {
        List<Game> alone = games.stream().map(StreamerFactors::onlyTheLine).toList();
        Model model = fit(alone, List.of(), kicking, to, choices);
        return g -> model.applyAsDouble(onlyTheLine(g));
    }

    private static Game onlyTheLine(Game g) {
        return new Game(new Row(g.row().slot(), g.row().name(), new double[] {g.row().inputs()[0]}, g.row().line()),
                g.factors());
    }

    // ---- grading ---------------------------------------------------------------------

    /** Every graded game's projection, each season by a model that has not seen it. */
    private static Map<Game, Double> said(List<Game> games, Function<Integer, Model> fittedTo) {
        Map<Game, Double> said = new IdentityHashMap<>();
        for (int season = FIRST; season <= LAST; season++) {
            Model model = fittedTo.apply(season - 1);
            for (Game g : games) {
                if (g.row().slot().season() == season && g.row().slot().week() <= StreamerBacktest.lastFantasyWeek(season)) {
                    said.put(g, model.applyAsDouble(g));
                }
            }
        }
        return said;
    }

    /** @param bySeason the average miss of each season, and {@code miss} over every game together */
    record Grade(double miss, double[] bySeason, double squared, double correlation) {

        int better(Grade than) {
            return (int) IntStream.range(0, bySeason.length).filter(i -> bySeason[i] < than.bySeason[i]).count();
        }

        boolean passes(Grade current) {
            return miss < current.miss && better(current) >= MOST;
        }
    }

    private static Grade grade(Map<Game, Double> said, ToDoubleFunction<Game> scored) {
        List<Game> games = inOrder(said);
        double[] miss = new double[LAST - FIRST + 1];
        int[] count = new int[miss.length];
        double squared = 0;
        for (Game g : games) {
            double off = scored.applyAsDouble(g) - said.get(g);
            miss[g.row().slot().season() - FIRST] += Math.abs(off);
            count[g.row().slot().season() - FIRST]++;
            squared += off * off;
        }
        double all = Arrays.stream(miss).sum() / games.size();
        Map<Row, Double> byRow = new IdentityHashMap<>();
        said.forEach((g, v) -> byRow.put(g.row(), v));
        return new Grade(all, IntStream.range(0, miss.length).mapToDouble(i -> miss[i] / count[i]).toArray(),
                Math.sqrt(squared / games.size()), StreamerBacktest.correlation(games.stream().map(Game::row).toList(),
                        byRow::get, r -> scored.applyAsDouble(new Game(r, Map.of()))));
    }

    /** An identity map has no order, and a sum in another order can end in another digit. */
    private static List<Game> inOrder(Map<Game, Double> said) {
        return said.keySet().stream().sorted(Comparator.comparing((Game g) -> g.row().slot().season())
                .thenComparing(g -> g.row().slot().week()).thenComparing(g -> g.row().slot().team())).toList();
    }

    /** The middle 95% of how much smaller the average miss is, over weeks drawn again and again. */
    private static double[] range(Map<Game, Double> with, Map<Game, Double> without, ToDoubleFunction<Game> scored) {
        Map<Integer, double[]> weeks = new TreeMap<>();
        for (Game g : inOrder(with)) {
            double points = scored.applyAsDouble(g);
            double[] week = weeks.computeIfAbsent(g.row().slot().season() * 100 + g.row().slot().week(), w -> new double[2]);
            week[0] += Math.abs(points - with.get(g)) - Math.abs(points - without.get(g));
            week[1]++;
        }
        List<double[]> all = List.copyOf(weeks.values());
        Random random = new Random(20261225L);
        double[] drawn = IntStream.range(0, 4000).mapToDouble(rep -> {
            double sum = 0;
            double n = 0;
            for (int i = 0; i < all.size(); i++) {
                double[] week = all.get(random.nextInt(all.size()));
                sum += week[0];
                n += week[1];
            }
            return sum / n;
        }).sorted().toArray();
        return new double[] {drawn[100], drawn[3899]};
    }

    /** Each factor's numbers dealt out again among the teams of the same season, one factor at a time. */
    private static List<Game> shuffled(List<Game> games, List<Factor> factors, long seed) {
        Random random = new Random(seed);
        Map<Integer, List<Game>> seasons = games.stream().collect(Collectors.groupingBy(g -> g.row().slot().season(),
                TreeMap::new, Collectors.toList()));
        List<Game> dealt = new ArrayList<>();
        seasons.values().forEach(season -> {
            Map<Factor, List<double[]>> values = new EnumMap<>(Factor.class);
            for (Factor factor : factors) {
                List<double[]> of = new ArrayList<>(season.stream().map(g -> g.factors().get(factor)).toList());
                Collections.shuffle(of, random);
                values.put(factor, of);
            }
            for (int i = 0; i < season.size(); i++) {
                int at = i;
                dealt.add(new Game(season.get(i).row(), factors.stream().collect(Collectors.toMap(f -> f,
                        f -> values.get(f).get(at)))));
            }
        });
        return dealt;
    }

    // ---- the stage -------------------------------------------------------------------

    private static final Path V3 = Path.of("src", "main", "resources", "streamers", "streamers-v3.json");

    /**
     * {@code streamers-refit-v3}: the kept factors on every season from 2015 to 2025, with the inputs made by the class
     * production makes them with. It writes nothing unless those are the numbers that were graded. It grades nothing.
     */
    static void refit(Path cache) throws IOException {
        Choices choices = JsonMapper.shared().readValue(Files.readString(CHOICES), Choices.class);
        StreamerPlays plays = StreamerPlays.load(cache, FROM, LAST);
        StreamerData data = StreamerData.load(cache, LAST, true, plays.notes);
        Map<Slot, Day> days = days(data, cache.resolve("games.csv"), plays.notes);
        StreamerAbsences absences = StreamerAbsences.load(data, cache, FROM, LAST);
        Map<Slot, Row> graded = games(data, plays, absences, days, choices.halfLife(), false).stream()
                .collect(Collectors.toMap(g -> g.row().slot(), g -> withFactors(g, KEPT)));

        data.learn(plays, days);
        List<Row> served = data.defenses(choices.halfLife(), absences).stream()
                .filter(r -> r.slot().season() >= FROM).toList();
        if (served.size() != graded.size()) {
            throw new IllegalStateException(served.size() + " rows served and " + graded.size() + " graded");
        }
        for (Row row : served) {
            double[] was = graded.get(row.slot()).inputs();
            for (int i = 0; i < was.length; i++) {
                if (row.inputs().length != was.length || !(Math.abs(row.inputs()[i] - was[i]) < 1e-9)
                        && !(Double.isNaN(row.inputs()[i]) && Double.isNaN(was[i]))) {
                    throw new IllegalStateException(row.slot() + " is served " + Arrays.toString(row.inputs())
                            + " and was graded on " + Arrays.toString(was));
                }
            }
        }
        StreamerModel model = StreamerBacktest.fit("streamers-v3", served, data.kickers(choices.halfLife()), LAST, choices, true);
        Files.writeString(V3, StreamerBacktest.JSON.writeValueAsString(model) + "\n");
        System.out.println("wrote " + V3 + " from " + served.size() + " defense games, each input as it was graded");
    }

    static void run(Path cache) throws IOException {
        Choices choices = JsonMapper.shared().readValue(Files.readString(CHOICES), Choices.class);
        StreamerPlays plays = StreamerPlays.load(cache, FROM, LAST);
        StreamerData before = StreamerData.load(cache, LAST, true);
        StreamerData data = StreamerData.load(cache, LAST, true, plays.notes);
        Map<Slot, Day> days = days(data, cache.resolve("games.csv"), plays.notes);
        StreamerAbsences absences = StreamerAbsences.load(data, cache, FROM, LAST);

        StringBuilder md = new StringBuilder(line("# Eleven factors, 2018 to 2025, each season from the ones before it%n%nThe rule and"
                + " the definitions: [`streamers-factors.md`](../streamers-factors.md). A lower miss is better. 2026 is not read.%n%n"
                + "Games outdoors since 2014 with no wind: %d, and %d once play-by-play's weather notes are read.%n",
                before.windUnknown, data.windUnknown));
        for (boolean kicking : new boolean[] {false, true}) {
            md.append(judge(kicking, games(data, plays, absences, days, choices.halfLife(), kicking),
                    kicking ? games(before, plays, absences, days, choices.halfLife(), true) : null, choices));
        }
        List<Game> defenses = games(data, plays, absences, days, choices.halfLife(), false);
        StreamerModel whole = StreamerBacktest.fit("factors", defenses.stream().map(g -> withFactors(g, KEPT)).toList(),
                defenses.stream().map(g -> kickerless(g.row())).toList(), LAST, choices, true);
        md.append("## What the kept ones are worth\n\nIn default points, fitted on 2015 to 2025, from an average game.\n\n");
        int from = defenses.getFirst().row().inputs().length;
        for (Factor f : KEPT) {
            for (int c = 0; c < defenses.getFirst().factors().get(f).length; c++, from++) {
                int at = from;
                double[] seen = defenses.stream().mapToDouble(g -> withFactors(g, KEPT).inputs()[at]).filter(v -> !Double.isNaN(v))
                        .sorted().toArray();
                double[] low = whole.defenseTypical().clone();
                double[] high = low.clone();
                low[at] = seen[seen.length / 20];
                high[at] = seen[seen.length * 19 / 20];
                md.append(line("- %s, number %d: from %.3f to %.3f (the middle 90%% of games) moves it %+.2f", f.title, c + 1, low[at],
                        high[at], points(whole, high) - points(whole, low)));
            }
        }
        for (int season = FROM; season <= LAST; season++) {
            data.fingerprint(cache.resolve("play_by_play_" + season + ".csv.gz"));
        }
        StreamerBacktest.report("streamers-factors", md + StreamerBacktest.files(data));
    }

    /** What the rule kept, in the order {@link StreamerModel#DEFENSE_INPUTS} has them. */
    static final List<Factor> KEPT = List.of(Factor.PRESSURE, Factor.PACE, Factor.WEATHER, Factor.STARTERS_OUT);

    static Row withFactors(Game g, List<Factor> factors) {
        return new Row(g.row().slot(), g.row().name(), Stream.concat(Stream.of(g.row().inputs()),
                factors.stream().map(f -> g.factors().get(f))).flatMapToDouble(Arrays::stream).toArray(), g.row().line());
    }

    private static double points(StreamerModel model, double[] inputs) {
        return model.scoreDefense(DEFAULT, model.defenseLine(inputs)).total();
    }

    private static String judge(boolean kicking, List<Game> games, List<Game> unfilled, Choices choices) {
        ToDoubleFunction<Game> scored = kicking ? g -> DEFAULT.kicker(g.row().line()).total()
                : g -> DEFAULT.defense(g.row().line()).total();
        Function<List<Factor>, Map<Game, Double>> project = factors ->
                said(games, to -> fit(games, factors, kicking, to, choices));
        Map<Game, Double> current = project.apply(List.of());
        Grade now = grade(current, scored);
        Map<Factor, Map<Game, Double>> alone = Factor.of(kicking).parallelStream()
                .collect(Collectors.toMap(f -> f, f -> project.apply(List.of(f))));

        StringBuilder md = new StringBuilder(line("## %s%n%n%,d games. **A factor passes if the miss is lower over all of them and in"
                + " at least %d of 8 seasons.**%n%n| | Average miss | Change | 95%% range | Seasons lower | | Squared error | Correlation |"
                + " Random copies that pass | That do as well |%n|---|---:|---:|---:|---:|---|---:|---:|---:|---:|", kicking ? "Kickers" : "Defenses",
                current.size(), MOST));
        if (unfilled != null) {
            Grade g = grade(said(unfilled, to -> fit(unfilled, List.of(), kicking, to, choices)), scored);
            md.append(line("| Current model, wind missing | %.4f | %+.4f | | | | %.4f | %.4f | | |", g.miss(), g.miss() - now.miss(),
                    g.squared(), g.correlation()));
        }
        md.append(line("| **Current model** | **%.4f** | | | | | %.4f | %.4f | | |", now.miss(), now.squared(), now.correlation()));
        Map<Game, Double> line = said(games, to -> lineAlone(games, kicking, to, choices));
        md.append(row("The betting line alone", line, current, now, scored, "", " | "));
        List<Factor> passed = new ArrayList<>();
        for (Factor factor : Factor.of(kicking)) {
            boolean pass = grade(alone.get(factor), scored).passes(now);
            if (pass) {
                passed.add(factor);
            }
            md.append(row(factor.title, alone.get(factor), current, now, scored, pass ? "**passes**" : "misses",
                    lucky(games, List.of(factor), kicking, choices, scored, now, grade(alone.get(factor), scored))));
        }
        md.append(row("All of them together", project.apply(Factor.of(kicking)), current, now, scored, "", " | "));
        // The rule's fourth line.
        passed.sort(Comparator.comparingDouble(f -> grade(alone.get(f), scored).miss()));
        List<Factor> kept = new ArrayList<>(passed);
        while (!kept.isEmpty()) {
            Map<Game, Double> together = project.apply(kept);
            boolean pass = grade(together, scored).passes(now);
            md.append(row("Together: " + kept.stream().map(f -> f.title.toLowerCase()).collect(Collectors.joining(", ")),
                    together, current, now, scored, pass ? "**passes**" : "misses",
                    lucky(games, List.copyOf(kept), kicking, choices, scored, now, grade(together, scored))));
            if (pass) {
                break;
            }
            kept.removeLast();
        }
        md.append(line("%n**Kept: %s.**%n", kept.isEmpty() ? "nothing"
                : kept.stream().map(f -> f.title.toLowerCase()).collect(Collectors.joining(", "))));
        md.append(line("The average miss by season:%n%n| | %s |%n|---|%s", IntStream.rangeClosed(FIRST, LAST).mapToObj(String::valueOf)
                .collect(Collectors.joining(" | ")), "---:|".repeat(LAST - FIRST + 1)));
        md.append(seasons("Current model", now)).append(seasons("The betting line alone", grade(line, scored)));
        Factor.of(kicking).forEach(f -> md.append(seasons(f.title, grade(alone.get(f), scored))));
        return md.append("\n").toString();
    }

    /**
     * How often the same numbers dealt out at random pass, and how often they lower the miss as much as the real ones
     * did. The second was added after the first run had been read. Neither decides anything.
     */
    private static String lucky(List<Game> games, List<Factor> factors, boolean kicking, Choices choices,
            ToDoubleFunction<Game> scored, Grade now, Grade real) {
        List<Grade> dealt = IntStream.range(0, SHUFFLES).parallel().mapToObj(i -> {
            List<Game> copy = shuffled(games, factors, 20261225L + i);
            return grade(said(copy, to -> fit(copy, factors, kicking, to, choices)), scored);
        }).toList();
        return line("%.0f%% | %.1f%%", 100.0 * dealt.stream().filter(g -> g.passes(now)).count() / SHUFFLES,
                100.0 * dealt.stream().filter(g -> g.miss() <= real.miss()).count() / SHUFFLES).strip();
    }

    private static String row(String title, Map<Game, Double> said, Map<Game, Double> current, Grade now,
            ToDoubleFunction<Game> scored, String verdict, String lucky) {
        Grade g = grade(said, scored);
        double[] range = range(said, current, scored);
        return line("| %s | %.4f | %+.4f | %+.4f to %+.4f | %d of 8 | %s | %.4f | %.4f | %s |", title, g.miss(),
                g.miss() - now.miss(), range[0], range[1], g.better(now), verdict, g.squared(), g.correlation(), lucky);
    }

    private static String seasons(String title, Grade g) {
        return line("| %s | %s |", title, Arrays.stream(g.bySeason()).mapToObj(m -> line("%.3f", m).strip())
                .collect(Collectors.joining(" | ")));
    }
}
