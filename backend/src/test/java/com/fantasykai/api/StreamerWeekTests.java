package com.fantasykai.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import com.fantasykai.api.StreamerWeek.Defense;
import com.fantasykai.api.StreamerWeek.Kicker;
import com.fantasykai.api.StreamerWeek.Moved;
import com.fantasykai.api.StreamerWeek.Why;
import com.fantasykai.projections.ProjectionDatabase;
import com.fantasykai.query.StreamerQueryRepository.KickerFacts;
import com.fantasykai.query.StreamerQueryRepository;
import com.fantasykai.scoring.StreamerScore;
import com.fantasykai.streamers.StreamerModel;
import com.fantasykai.streamers.StreamerModel.Reason;
import com.fantasykai.streamers.StreamerRows;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** {@code GET /api/v1/streamers} from stored lines. LeagueApiTests has the league half and ReadApiTests the HTTP. */
class StreamerWeekTests {

    private static final Instant SUNDAY = Instant.parse("2026-12-27T18:00:00Z");
    private static final Instant THURSDAY = Instant.parse("2026-12-24T11:05:00Z");

    private final ProjectionDatabase db = ProjectionDatabase.get();
    private int phi;
    private int hou;
    private long kicker;

    @BeforeEach
    void seed() {
        db.reset();
        phi = db.team("PHI");
        hou = db.team("HOU");
        long game = db.game(2026, 16, phi, hou, SUNDAY);
        kicker = db.player("Jake Elliott", "K", phi);
        db.charted(kicker, THURSDAY, "K", 1, null);
        db.jdbc.update("UPDATE player_day SET rostered_pct = 41.5");
        new StreamerRows(2026).defense(16, phi, game, 24.0).defense(16, hou, game, 14.0)
                .kicker(16, kicker, phi, game, 27).save(db.jdbc, THURSDAY);
    }

    @Test
    void theBestIsFirstWithItsGameAndWhatTheLineSays() {
        StreamerWeek week = week();
        assertThat(week.updatedAt()).isEqualTo(THURSDAY);
        assertThat(week.league()).as("nobody's league: Sleeper's defaults").isNull();
        assertThat(week.defenses()).extracting(Defense::rank, Defense::team, Defense::opponentPoints)
                .containsExactly(org.assertj.core.groups.Tuple.tuple(1, "HOU", 14.0),
                        org.assertj.core.groups.Tuple.tuple(2, "PHI", 24.0));
        assertThat(week.defenses().getFirst().game())
                .isEqualTo(new StreamerWeek.Game("PHI", false, SUNDAY, null));
        Kicker elliott = week.kickers().getFirst();
        assertThat(elliott.rosteredPct()).isEqualByComparingTo("41.5");
        assertThat(elliott.game().home()).isTrue();
        assertThat(elliott.owner()).isNull();
    }

    /** The parts and the reasons are two ways to the same number. */
    @Test
    void theReasonsAndThePartsAddUpToThePoints() {
        StreamerWeek week = week();
        for (Defense defense : week.defenses()) {
            assertThat(defense.why().moved()).extracting(Moved::reason)
                    .containsExactly(Reason.LINE, Reason.OPPONENT, Reason.PRESSURE, Reason.PACE, Reason.WEATHER,
                            Reason.STARTERS_OUT, Reason.FORM);
            adds(defense.why(), defense.parts(), defense.points());
            assertThat(defense.why().moved()).filteredOn(m -> m.reason() != Reason.LINE).as("an average team, but for its line")
                    .allSatisfy(m -> assertThat(m.points()).isZero());
        }
        assertThat(week.defenses().getFirst().why().moved().getFirst().points()).isPositive();
        assertThat(week.defenses().getLast().why().moved().getFirst().points()).isNegative();
        Kicker elliott = week.kickers().getFirst();
        adds(elliott.why(), elliott.parts(), elliott.points());
        assertThat(elliott.why().moved()).extracting(Moved::reason)
                .containsExactly(Reason.LINE, Reason.WEATHER, Reason.FORM);
    }

    /** Two starters out cost it, a pressured quarterback helps it, and each is said on its own. */
    @Test
    void eachNewFactorIsAReasonWithItsPoints() {
        long game = db.game(2026, 17, phi, hou, SUNDAY.plusSeconds(604_800));
        new StreamerRows(2026).defense(17, phi, game, 22.0, 9, .20).defense(17, hou, game, 22.0, 16, 3).save(db.jdbc, THURSDAY);
        StreamerQueryRepository rows = new StreamerQueryRepository(db.jdbc);
        StreamerWeek week = StreamerWeek.of(2026, 17, rows.defenses(2026, 17, StreamerModel.CURRENT), List.of(), null);
        assertThat(week.defenses()).extracting(Defense::team).containsExactly("PHI", "HOU");
        assertThat(moved(week.defenses().getFirst(), Reason.PRESSURE)).isGreaterThan(.2);
        assertThat(moved(week.defenses().getFirst(), Reason.STARTERS_OUT)).isZero();
        assertThat(moved(week.defenses().getLast(), Reason.STARTERS_OUT)).isLessThan(-.4);
        assertThat(moved(week.defenses().getLast(), Reason.PRESSURE)).isZero();
        week.defenses().forEach(d -> adds(d.why(), d.parts(), d.points()));
    }

    /** Each fact goes out under a name that says it is not in the points, and moves none of them. */
    @Test
    void theFactsAreMarkedAsNotCounted() {
        StreamerWeek before = week();
        db.jdbc.update("UPDATE defense_week_projection SET opponent_backup_qb = TRUE");
        db.jdbc.update("UPDATE kicker_week_projection SET goes_for_it = .4, goes_for_it_normal = .3,"
                + " accuracy = '[{\"distance\": \"50-59\", \"made\": 3, \"tries\": 5, \"normal\": 0.68}]'");
        StreamerWeek after = week();
        assertThat(before.kickers().getFirst().notCounted()).isEqualTo(new KickerFacts(null, null, null));
        assertThat(before.defenses().getFirst().notCounted().opponentBackupQuarterback()).isNull();
        String json = tools.jackson.databind.json.JsonMapper.shared().writeValueAsString(after);
        assertThat(json).contains("\"notCounted\":{\"opponentBackupQuarterback\":true}")
                .contains("\"notCounted\":{\"goesForIt\":0.4,\"goesForItNormal\":0.3,"
                        + "\"accuracy\":[{\"distance\":\"50-59\",\"made\":3,\"tries\":5,\"normal\":0.68}]}");
        assertThat(after.kickers()).extracting(Kicker::points).isEqualTo(before.kickers().stream().map(Kicker::points).toList());
        assertThat(after.defenses()).extracting(Defense::why).isEqualTo(before.defenses().stream().map(Defense::why).toList());
    }

    private static double moved(Defense defense, Reason reason) {
        return defense.why().moved().stream().filter(m -> m.reason() == reason).findFirst().orElseThrow().points();
    }

    @Test
    void pointsAllowedPayByATableAndSoHaveNoRate() {
        assertThat(week().defenses().getFirst().parts()).filteredOn(p -> p.stat().equals("points_allowed"))
                .singleElement().satisfies(p -> assertThat(p.rate()).isNull());
        assertThat(week().defenses().getFirst().parts()).filteredOn(p -> p.stat().equals("sacks"))
                .singleElement().satisfies(p -> assertThat(p.rate()).isEqualTo(1.0));
    }

    @Test
    void aWeekNobodyIsProjectedForIsEmpty() {
        assertThat(StreamerWeek.of(2026, 17, List.of(), List.of(), null))
                .isEqualTo(new StreamerWeek(2026, 17, null, null, List.of(), List.of()));
    }

    private static void adds(Why why, List<StreamerScore.Part> parts, double points) {
        assertThat(why.average() + why.moved().stream().mapToDouble(Moved::points).sum()).isCloseTo(points, within(0.021));
        assertThat(parts.stream().mapToDouble(StreamerScore.Part::points).sum()).isCloseTo(points, within(0.0051));
    }

    private StreamerWeek week() {
        StreamerQueryRepository rows = new StreamerQueryRepository(db.jdbc);
        return StreamerWeek.of(2026, 16, rows.defenses(2026, 16, StreamerModel.CURRENT),
                rows.kickers(2026, 16, StreamerModel.CURRENT), null);
    }
}
