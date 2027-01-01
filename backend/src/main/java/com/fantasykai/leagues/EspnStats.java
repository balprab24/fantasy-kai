package com.fantasykai.leagues;

import com.fantasykai.leagues.Unmodeled.Group;
import com.fantasykai.leagues.Unmodeled.Item;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * What each of ESPN's scoring numbers counts, in our words, for the ones a league pays and we do not score.
 *
 * <p>ESPN publishes the numbers its own default leagues use and no list of what they mean. These meanings come from
 * two community clients (cwendt94/espn-api, ffverse/ffscrapr), which agree with each other and with the defaults. A
 * number that is not here is reported by its number.
 */
final class EspnStats {

    /** Ours: {@code espn_99} is what everybody is paid for stat 99, and {@code espn_99_DST} what a defense is. */
    static final String PREFIX = "espn_";

    /** ESPN's position ids, which are not its lineup slot ids: a receiver is 3 here and starts in slot 4. */
    static final int QB = 1;
    static final int RB = 2;
    static final int WR = 3;
    static final int TE = 4;
    static final int KICKER = 5;
    static final int DEFENSE = 16;

    private static final Map<Integer, String> POSITIONS = Map.ofEntries(Map.entry(QB, "QB"), Map.entry(RB, "RB"),
            Map.entry(WR, "WR"), Map.entry(TE, "TE"), Map.entry(KICKER, "K"), Map.entry(7, "P"), Map.entry(9, "DT"),
            Map.entry(10, "DE"), Map.entry(11, "LB"), Map.entry(12, "CB"), Map.entry(13, "S"), Map.entry(14, "HC"),
            Map.entry(DEFENSE, "DST"));

    /** Lineup slots that start one defender: a league with any of them scores defenders one by one. */
    static final Set<String> DEFENDER_SLOTS = Set.of("DT", "DE", "LB", "DL", "CB", "S", "DB", "DP", "ER");

    private static final Map<Integer, String> LABELS = """
            0 Pass attempts
            1 Completions
            2 Incompletions
            3 Passing yards
            4 Passing touchdowns
            5 Every 5 passing yards
            6 Every 10 passing yards
            7 Every 20 passing yards
            8 Every 25 passing yards
            9 Every 50 passing yards
            10 Every 100 passing yards
            11 Every 5 completions
            12 Every 10 completions
            13 Every 5 incompletions
            14 Every 10 incompletions
            15 Passing touchdowns of 40+ yards
            16 Passing touchdowns of 50+ yards
            17 Games of 300 to 399 passing yards
            18 Games of 400+ passing yards
            19 Passing 2-point conversions
            20 Interceptions thrown
            21 Completion percentage
            22 Passing yards per game
            23 Rushing attempts
            24 Rushing yards
            25 Rushing touchdowns
            26 Rushing 2-point conversions
            27 Every 5 rushing yards
            28 Every 10 rushing yards
            29 Every 20 rushing yards
            30 Every 25 rushing yards
            31 Every 50 rushing yards
            32 Every 100 rushing yards
            33 Every 5 rushing attempts
            34 Every 10 rushing attempts
            35 Rushing touchdowns of 40+ yards
            36 Rushing touchdowns of 50+ yards
            37 Games of 100 to 199 rushing yards
            38 Games of 200+ rushing yards
            39 Rushing yards per attempt
            40 Rushing yards per game
            41 Receptions
            42 Receiving yards
            43 Receiving touchdowns
            44 Receiving 2-point conversions
            45 Receiving touchdowns of 40+ yards
            46 Receiving touchdowns of 50+ yards
            47 Every 5 receiving yards
            48 Every 10 receiving yards
            49 Every 20 receiving yards
            50 Every 25 receiving yards
            51 Every 50 receiving yards
            52 Every 100 receiving yards
            53 Receptions
            54 Every 5 receptions
            55 Every 10 receptions
            56 Games of 100 to 199 receiving yards
            57 Games of 200+ receiving yards
            58 Targets
            59 Yards after the catch
            60 Receiving yards per catch
            61 Receiving yards per game
            62 2-point conversions
            63 Fumbles recovered for a touchdown
            64 Sacks taken
            65 Fumbles while passing
            66 Fumbles while rushing
            67 Fumbles while receiving
            68 Fumbles, lost or not
            69 Fumbles lost while passing
            70 Fumbles lost while rushing
            71 Fumbles lost while receiving
            72 Fumbles lost
            73 Turnovers
            74 Field goals made from 50+ yards
            75 Field goals tried from 50+ yards
            76 Field goals missed from 50+ yards
            77 Field goals made from 40 to 49 yards
            78 Field goals tried from 40 to 49 yards
            79 Field goals missed from 40 to 49 yards
            80 Field goals made from under 40 yards
            81 Field goals tried from under 40 yards
            82 Field goals missed from under 40 yards
            83 Field goals made
            84 Field goals tried
            85 Field goals missed
            86 Extra points made
            87 Extra points tried
            88 Extra points missed
            89 0 points allowed
            90 1 to 6 points allowed
            91 7 to 13 points allowed
            92 14 to 17 points allowed
            93 Blocked kicks returned for a touchdown
            94 Interceptions and fumbles returned for a touchdown
            95 Interceptions
            96 Fumbles recovered
            97 Blocked kicks
            98 Safeties
            99 Sacks
            100 Half sacks
            101 Kickoff return touchdowns
            102 Punt return touchdowns
            103 Interceptions returned for a touchdown
            104 Fumbles returned for a touchdown
            105 Return touchdowns of any kind
            106 Fumbles forced
            107 Assisted tackles
            108 Solo tackles
            109 Tackles
            110 Every 3 tackles
            111 Every 5 tackles
            112 Stuffs
            113 Passes defended
            114 Kickoff return yards
            115 Punt return yards
            116 Every 10 kickoff return yards
            117 Every 25 kickoff return yards
            118 Every 10 punt return yards
            119 Every 25 punt return yards
            120 Points allowed
            121 18 to 21 points allowed
            122 22 to 27 points allowed
            123 28 to 34 points allowed
            124 35 to 45 points allowed
            125 46+ points allowed
            126 Points allowed per game
            127 Yards allowed
            128 Under 100 yards allowed
            129 100 to 199 yards allowed
            130 200 to 299 yards allowed
            131 300 to 349 yards allowed
            132 350 to 399 yards allowed
            133 400 to 449 yards allowed
            134 450 to 499 yards allowed
            135 500 to 549 yards allowed
            136 550+ yards allowed
            137 Yards allowed per game
            138 Net punts
            139 Punt yards
            140 Punts inside the 10
            141 Punts inside the 20
            142 Punts blocked
            143 Punts returned
            144 Punt return yards given up
            145 Punt touchbacks
            146 Punts fair caught
            147 Punt average
            148 Punt average of 44+
            149 Punt average of 42 to 43.9
            150 Punt average of 40 to 41.9
            151 Punt average of 38 to 39.9
            152 Punt average of 36 to 37.9
            153 Punt average of 34 to 35.9
            154 Punt average under 34
            155 Team wins
            156 Team losses
            157 Team ties
            158 Team points
            159 Team points per game
            160 Margin of victory
            161 Wins by 25+
            162 Wins by 20 to 24
            163 Wins by 15 to 19
            164 Wins by 10 to 14
            165 Wins by 5 to 9
            166 Wins by 1 to 4
            167 Losses by 1 to 4
            168 Losses by 5 to 9
            169 Losses by 10 to 14
            170 Losses by 15 to 19
            171 Losses by 20 to 24
            172 Losses by 25+
            173 Margin of victory per game
            174 Winning percentage
            175 Passing touchdowns of 0 to 9 yards
            176 Passing touchdowns of 10 to 19 yards
            177 Passing touchdowns of 20 to 29 yards
            178 Passing touchdowns of 30 to 39 yards
            179 Rushing touchdowns of 0 to 9 yards
            180 Rushing touchdowns of 10 to 19 yards
            181 Rushing touchdowns of 20 to 29 yards
            182 Rushing touchdowns of 30 to 39 yards
            183 Receiving touchdowns of 0 to 9 yards
            184 Receiving touchdowns of 10 to 19 yards
            185 Receiving touchdowns of 20 to 29 yards
            186 Receiving touchdowns of 30 to 39 yards
            187 Points allowed by the defense
            188 0 points allowed by the defense
            189 1 to 6 points allowed by the defense
            190 7 to 13 points allowed by the defense
            191 14 to 17 points allowed by the defense
            192 18 to 21 points allowed by the defense
            193 22 to 27 points allowed by the defense
            194 28 to 34 points allowed by the defense
            195 35 to 45 points allowed by the defense
            196 46+ points allowed by the defense
            197 Points allowed per game by the defense
            198 Field goals made from 50 to 59 yards
            199 Field goals tried from 50 to 59 yards
            200 Field goals missed from 50 to 59 yards
            201 Field goals made from 60+ yards
            202 Field goals tried from 60+ yards
            203 Field goals missed from 60+ yards
            204 Offensive 2-point returns
            205 Defensive 2-point returns
            206 2-point returns
            207 Offensive 1-point safeties
            208 Defensive 1-point safeties
            209 1-point safeties
            210 Games played
            211 Passing first downs
            212 Rushing first downs
            213 Receiving first downs
            214 Yards of field goals made
            215 Yards of field goals missed
            216 Yards of field goals tried
            217 Every 5 yards of field goals made
            218 Every 10 yards of field goals made
            219 Every 20 yards of field goals made
            220 Every 25 yards of field goals made
            221 Every 50 yards of field goals made
            222 Every 100 yards of field goals made
            223 Every 5 yards of field goals missed
            224 Every 10 yards of field goals missed
            225 Every 20 yards of field goals missed
            226 Every 25 yards of field goals missed
            227 Every 50 yards of field goals missed
            228 Every 100 yards of field goals missed
            229 Every 5 yards of field goals tried
            230 Every 10 yards of field goals tried
            231 Every 20 yards of field goals tried
            232 Every 25 yards of field goals tried
            233 Every 50 yards of field goals tried
            234 Every 100 yards of field goals tried
            """.lines().map(line -> line.split(" ", 2))
            .collect(Collectors.toUnmodifiableMap(row -> Integer.valueOf(row[0]), row -> row[1]));

    private EspnStats() {}

    static String key(int statId) {
        return PREFIX + statId;
    }

    static String key(int statId, int position) {
        return key(statId) + "_" + POSITIONS.getOrDefault(position, String.valueOf(position));
    }

    static String label(int statId) {
        return LABELS.getOrDefault(statId, "ESPN scoring item " + statId);
    }

    /** @param defenders whether the league starts defenders one by one, and so means them by a tackle or a sack */
    static Item describe(String key, Double value, boolean defenders) {
        String[] parts = key.substring(PREFIX.length()).split("_", 2);
        int statId = Integer.parseInt(parts[0]);
        String position = parts.length < 2 ? "" : parts[1];
        String label = label(statId);
        return new Item(key, switch (position) {
            case "" -> label;
            case "DST" -> label + " (D/ST)";
            default -> label + " (" + position + ")";
        }, value, group(statId, position, defenders));
    }

    private static Group group(int statId, String position, boolean defenders) {
        if ("DST".equals(position)) {
            return Group.TEAM_DEFENSE;
        }
        if (DEFENDER_SLOTS.contains(position)) {
            return Group.DEFENSIVE_PLAYERS;
        }
        if (in(statId, 74, 88) || in(statId, 138, 154) || in(statId, 198, 203) || in(statId, 214, 234)) {
            return Group.KICKING;
        }
        boolean returns = statId == 101 || statId == 102 || statId == 105 || in(statId, 114, 119);
        if (!returns && (in(statId, 89, 137) || in(statId, 187, 197) || in(statId, 204, 209))) {
            return defenders ? Group.DEFENSIVE_PLAYERS : Group.TEAM_DEFENSE;
        }
        return Group.OFFENSE;
    }

    private static boolean in(int id, int from, int to) {
        return from <= id && id <= to;
    }
}
