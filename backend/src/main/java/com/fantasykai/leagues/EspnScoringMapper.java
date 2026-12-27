package com.fantasykai.leagues;

import static com.fantasykai.leagues.EspnStats.DEFENSE;
import static com.fantasykai.leagues.EspnStats.KICKER;
import static com.fantasykai.leagues.SleeperScoringMapper.round;

import com.fantasykai.scoring.Bonus;
import com.fantasykai.scoring.InvalidRulesetException;
import com.fantasykai.scoring.Ruleset;
import com.fantasykai.scoring.RulesetValidator;
import com.fantasykai.scoring.StatKey;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import org.springframework.stereotype.Component;

/**
 * An ESPN league's scoring items as a version-1 {@link Ruleset}, and its kicking and defense under the setting names
 * {@code StreamerRules} reads.
 *
 * <p>An item is a stat number, what everybody is paid for it, and what a position is paid instead. Most are a copy.
 * The rest:
 * <ul>
 *   <li>"every 25 passing yards" becomes a rate for each yard, and says so;
 *   <li>"a game of 100 to 199 yards" and "200 or more" become two thresholds that add up to the same points;
 *   <li>kinds of return touchdown share one stat of ours, so they are scored when the league pays them the same;
 *   <li>everything else that pays anything is <strong>reported, never dropped</strong>, down to one position's price.
 *       62 is one: the community clients call it any 2-point conversion, and in two real leagues ESPN never counted it
 *       for a player who had one (2026-12-27).
 * </ul>
 */
@Component
public class EspnScoringMapper {

    /**
     * One line of a league's scoring.
     *
     * @param points    for everybody without a price of their own
     * @param overrides by ESPN's position id ({@link EspnStats}), which is not a lineup slot id
     */
    public record Item(int statId, double points, Map<Integer, Double> overrides) {

        double paid(int position) {
            return overrides.getOrDefault(position, points);
        }
    }

    /** {@link Item#paid} for nobody in particular: the league's own price. */
    private static final int EVERYBODY = 0;
    /** The columns of a rate table: everybody, then ESPN's own ids for the four positions we rank, 1 to 4. */
    private static final List<Integer> SKILL =
            List.of(EVERYBODY, EspnStats.QB, EspnStats.RB, EspnStats.WR, EspnStats.TE);
    private static final List<String> SKILL_NAMES = List.of("", "QB", "RB", "WR", "TE");

    private static final Map<Integer, List<StatKey>> OFFENSE = Map.ofEntries(
            Map.entry(3, List.of(StatKey.PASS_YD)), Map.entry(4, List.of(StatKey.PASS_TD)),
            Map.entry(19, List.of(StatKey.PASS_2PT)), Map.entry(20, List.of(StatKey.PASS_INT)),
            Map.entry(24, List.of(StatKey.RUSH_YD)), Map.entry(25, List.of(StatKey.RUSH_TD)),
            Map.entry(26, List.of(StatKey.RUSH_2PT)), Map.entry(41, List.of(StatKey.REC)),
            Map.entry(42, List.of(StatKey.REC_YD)), Map.entry(43, List.of(StatKey.REC_TD)),
            Map.entry(44, List.of(StatKey.REC_2PT)), Map.entry(53, List.of(StatKey.REC)),
            Map.entry(72, List.of(StatKey.FUM_LOST)), Map.entry(73, List.of(StatKey.PASS_INT, StatKey.FUM_LOST)));

    /** "Every 5", then 10, 20, 25, 50 and 100: ESPN numbers the six in a row from each of these. */
    private static final int[] STEPS = {5, 10, 20, 25, 50, 100};
    private static final Map<Integer, StatKey> YARD_STEPS =
            Map.of(5, StatKey.PASS_YD, 27, StatKey.RUSH_YD, 47, StatKey.REC_YD);
    private static final int KICK_STEPS = 217;

    /** A bonus for a game in a range, and one for a game above it. */
    private record Range(int low, int high, StatKey stat, int from, int above) {}

    private static final List<Range> RANGES = List.of(
            new Range(17, 18, StatKey.PASS_YD, 300, 400),
            new Range(37, 38, StatKey.RUSH_YD, 100, 200),
            new Range(56, 57, StatKey.REC_YD, 100, 200));
    /** {@code RulesetValidator}'s own limit. A bonus past it is reported, so the rest of the league still scores. */
    private static final double MAX_BONUS = 20;

    private static final int BLOCKED_KICK_TD = 93;
    private static final int KICKOFF_TD = 101;
    private static final int PUNT_TD = 102;
    private static final int INTERCEPTION_TD = 103;
    private static final int FUMBLE_TD = 104;
    private static final int ANY_RETURN_TD = 105;

    /** What a kicker or a defense is paid for, by the setting names it is stored under. A name twice counts twice. */
    private static final Map<Integer, List<String>> KICKING = new HashMap<>();
    private static final Map<Integer, List<String>> TEAM_DEFENSE = new HashMap<>();
    /** The part of {@link #TEAM_DEFENSE} no single player can earn: nobody allows 7 points alone. */
    private static final Set<Integer> WHOLE_DEFENSE = new HashSet<>();

    static {
        distance(74, "50p");
        distance(77, "40_49");
        distance(80, "0_19", "20_29", "30_39");
        distance(198, "50_59");
        distance(201, "60p");
        KICKING.put(83, List.of("fgm"));
        KICKING.put(84, List.of("fgm", "fgmiss"));
        KICKING.put(85, List.of("fgmiss"));
        KICKING.put(86, List.of("xpm"));
        KICKING.put(87, List.of("xpm", "xpmiss"));
        KICKING.put(88, List.of("xpmiss"));
        KICKING.put(214, List.of("fgm_yds"));

        TEAM_DEFENSE.put(94, List.of("def_td"));
        TEAM_DEFENSE.put(95, List.of("int"));
        TEAM_DEFENSE.put(96, List.of("fum_rec"));
        TEAM_DEFENSE.put(97, List.of("blk_kick"));
        TEAM_DEFENSE.put(98, List.of("safe"));
        TEAM_DEFENSE.put(99, List.of("sack"));
        TEAM_DEFENSE.put(100, List.of("sack", "sack")); // paid for half of one
        TEAM_DEFENSE.put(ANY_RETURN_TD, List.of("def_td", "def_st_td"));
        TEAM_DEFENSE.put(106, List.of("ff"));

        List<String> points = List.of("pts_allow", "pts_allow_0", "pts_allow_1_6", "pts_allow_7_13", "pts_allow_14_17",
                "pts_allow_18_21", "pts_allow_22_27", "pts_allow_28_34", "pts_allow_35_45", "pts_allow_46p");
        List<Integer> pointsAllowed = List.of(120, 89, 90, 91, 92, 121, 122, 123, 124, 125);
        List<String> yards = List.of("yds_allow", "yds_allow_0_100", "yds_allow_100_199", "yds_allow_200_299",
                "yds_allow_300_349", "yds_allow_350_399", "yds_allow_400_449", "yds_allow_450_499", "yds_allow_500_549",
                "yds_allow_550p");
        for (int i = 0; i < points.size(); i++) {
            wholeDefense(pointsAllowed.get(i), points.get(i));
            wholeDefense(187 + i, points.get(i)); // the same ten again, as "D/ST points allowed"
            wholeDefense(127 + i, yards.get(i));
        }
    }

    /** Three numbers in a row for one distance: made, tried and missed. */
    private static void distance(int made, String... yards) {
        List<String> good = Arrays.stream(yards).map("fgm_"::concat).toList();
        List<String> missed = Arrays.stream(yards).map("fgmiss_"::concat).toList();
        List<String> tried = new ArrayList<>(good);
        tried.addAll(missed);
        KICKING.put(made, good);
        KICKING.put(made + 1, List.copyOf(tried));
        KICKING.put(made + 2, missed);
    }

    private static void wholeDefense(int statId, String setting) {
        TEAM_DEFENSE.put(statId, List.of(setting));
        WHOLE_DEFENSE.add(statId);
    }

    private final RulesetValidator validator;

    public EspnScoringMapper(RulesetValidator validator) {
        this.validator = validator;
    }

    /**
     * @param byCategory the league counts who won each stat, so its numbers are not points and there is no ruleset
     * @param items      no two with the same stat number
     */
    public LeagueScoring map(boolean byCategory, Collection<Item> items) {
        League league = new League(items);
        if (byCategory) {
            return new LeagueScoring(null, "it counts wins by category, and Fantasy Kai scores points", league.settings(),
                    List.of());
        }
        league.offense();
        league.kicking();
        league.defense();
        try {
            return new LeagueScoring(validator.validate(league.ruleset()), null, league.settings(), league.notes);
        } catch (InvalidRulesetException e) {
            return new LeagueScoring(null, e.getMessage(), league.settings(), league.notes);
        }
    }

    /** One league's items, and whose price of each has found a place in our scoring. */
    private static final class League {

        private final Map<Integer, Item> items = new TreeMap<>();
        private final Map<Integer, Set<Integer>> placed = new HashMap<>();
        private final Map<StatKey, double[]> rates = new EnumMap<>(StatKey.class);
        private final List<Bonus> bonuses = new ArrayList<>();
        /** Kicking and defense, by the names {@code StreamerRules} reads. */
        private final Map<String, Double> streamers = new TreeMap<>();
        private final List<String> notes = new ArrayList<>();

        League(Collection<Item> items) {
            for (Item item : items) {
                Map<Integer, Double> overrides = new TreeMap<>();
                item.overrides().forEach((position, points) -> overrides.put(position, round(points)));
                this.items.put(item.statId(), new Item(item.statId(), round(item.points()), overrides));
            }
        }

        void offense() {
            OFFENSE.forEach((id, stats) -> stats.forEach(stat -> rate(id, stat, 1)));
            YARD_STEPS.forEach((first, stat) -> {
                for (int i = 0; i < STEPS.length; i++) {
                    rate(first + i, stat, STEPS[i]);
                    noteStep(first + i, SKILL);
                }
            });
            RANGES.forEach(this::range);

            Item kickoff = item(KICKOFF_TD);
            if (SKILL.stream().allMatch(position -> samePrice(KICKOFF_TD, PUNT_TD, position))) {
                rate(KICKOFF_TD, StatKey.RET_TD, 1);
                place(PUNT_TD, SKILL);
                // A blocked kick run back is in the same stat of ours, so at the same price it is scored already.
                if (SKILL.stream().allMatch(position -> samePrice(KICKOFF_TD, BLOCKED_KICK_TD, position))) {
                    place(BLOCKED_KICK_TD, SKILL);
                }
                if (kickoff.points() != 0) {
                    notes.add("Kickoff, punt and other special-teams touchdowns are scored together as return touchdowns, "
                            + "at " + format(kickoff.points()) + " points.");
                }
            }
            rate(ANY_RETURN_TD, StatKey.RET_TD, 1);
        }

        void kicking() {
            KICKING.forEach((id, settings) -> {
                pay(id, KICKER, settings, 1);
                placeEverybodyToo(id, KICKER);
            });
            for (int i = 0; i < STEPS.length; i++) {
                pay(KICK_STEPS + i, KICKER, List.of("fgm_yds"), STEPS[i]);
                placeEverybodyToo(KICK_STEPS + i, KICKER);
                noteStep(KICK_STEPS + i, List.of(KICKER));
            }
        }

        void defense() {
            TEAM_DEFENSE.forEach((id, settings) -> pay(id, DEFENSE, settings, 1));
            WHOLE_DEFENSE.forEach(id -> placeEverybodyToo(id, DEFENSE));
            if (samePrice(INTERCEPTION_TD, FUMBLE_TD, DEFENSE)) {
                pay(INTERCEPTION_TD, DEFENSE, List.of("def_td"), 1);
                place(FUMBLE_TD, List.of(DEFENSE));
            }
            if (samePrice(KICKOFF_TD, PUNT_TD, DEFENSE)) {
                pay(KICKOFF_TD, DEFENSE, List.of("def_st_td"), 1);
                place(PUNT_TD, List.of(DEFENSE));
                if (samePrice(KICKOFF_TD, BLOCKED_KICK_TD, DEFENSE)) {
                    place(BLOCKED_KICK_TD, List.of(DEFENSE));
                }
            }
        }

        /** Both bonuses or neither: the second is what the first one leaves to add. */
        private void range(Range range) {
            Item low = item(range.low());
            Item high = item(range.high());
            double rest = round(high.points() - low.points());
            boolean oneForAll = SKILL.stream().allMatch(position ->
                    low.paid(position) == low.points() && high.paid(position) == high.points());
            if (oneForAll && Math.abs(low.points()) <= MAX_BONUS && Math.abs(rest) <= MAX_BONUS) {
                bonus(range.stat(), range.from(), low.points());
                bonus(range.stat(), range.above(), rest);
                place(range.low(), SKILL);
                place(range.high(), SKILL);
            }
        }

        private void bonus(StatKey stat, int from, double points) {
            if (points != 0) {
                bonuses.add(new Bonus(stat, from, points));
            }
        }

        private void rate(int id, StatKey stat, int size) {
            double[] row = rates.computeIfAbsent(stat, ignored -> new double[SKILL.size()]);
            for (int position : SKILL) {
                row[position] += item(id).paid(position) / size;
            }
            place(id, SKILL);
        }

        private void pay(int id, int position, List<String> settings, int size) {
            double points = item(id).paid(position) / size;
            settings.forEach(setting -> streamers.merge(setting, points, Double::sum));
            place(id, List.of(position));
        }

        private boolean samePrice(int one, int other, int position) {
            return item(one).paid(position) == item(other).paid(position);
        }

        private Item item(int id) {
            return items.getOrDefault(id, new Item(id, 0, Map.of()));
        }

        private void place(int id, Collection<Integer> positions) {
            placed.computeIfAbsent(id, ignored -> new HashSet<>()).addAll(positions);
        }

        /** Only {@code position} earns this, so the price for everybody is news only when it is another price. */
        private void placeEverybodyToo(int id, int position) {
            if (item(id).points() == item(id).paid(position)) {
                place(id, List.of(EVERYBODY));
            }
        }

        private void noteStep(int id, Collection<Integer> positions) {
            if (positions.stream().anyMatch(position -> item(id).paid(position) != 0)) {
                String label = EspnStats.label(id);
                notes.add("Points for " + Character.toLowerCase(label.charAt(0)) + label.substring(1)
                        + " are scored yard by yard, so part of the way there earns part of the points.");
            }
        }

        Ruleset ruleset() {
            Map<StatKey, Double> base = new EnumMap<>(StatKey.class);
            Map<String, Map<StatKey, Double>> overrides = new TreeMap<>();
            rates.forEach((stat, row) -> {
                if (Arrays.stream(row).allMatch(rate -> rate == 0)) {
                    return;
                }
                base.put(stat, round(row[EVERYBODY]));
                for (int position : SKILL) {
                    if (round(row[position]) != round(row[EVERYBODY])) {
                        overrides.computeIfAbsent(SKILL_NAMES.get(position), ignored -> new EnumMap<>(StatKey.class))
                                .put(stat, round(row[position]));
                    }
                }
            });
            bonuses.sort((a, b) -> a.stat() != b.stat()
                    ? a.stat().compareTo(b.stat()) : Integer.compare(a.gte(), b.gte()));
            return new Ruleset(Ruleset.CURRENT_VERSION, base, overrides, bonuses);
        }

        /** Everything the ruleset has no place for: kicking and defense as we read them, and the rest as ESPN numbers it. */
        Map<String, Double> settings() {
            Map<String, Double> settings = new TreeMap<>();
            streamers.forEach((setting, points) -> {
                if (round(points) != 0) {
                    settings.put(setting, round(points));
                }
            });
            items.forEach((id, item) -> {
                Set<Integer> done = placed.getOrDefault(id, Set.of());
                if (item.points() != 0 && !done.contains(EVERYBODY)) {
                    settings.put(EspnStats.key(id), item.points());
                }
                item.overrides().forEach((position, points) -> {
                    // A kicker's or a defense's own price is said even when it is everybody's: it is another notice.
                    boolean theirs = position == KICKER || position == DEFENSE || points != item.points();
                    if (points != 0 && theirs && !done.contains(position)) {
                        settings.put(EspnStats.key(id, position), points);
                    }
                });
            });
            return settings;
        }
    }

    private static String format(double value) {
        return BigDecimal.valueOf(value).stripTrailingZeros().toPlainString();
    }
}
