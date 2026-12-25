package com.fantasykai.projection;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import com.fantasykai.projection.RecentRole.Game;
import com.fantasykai.projection.SignalV2Backtest.Measure;
import java.util.List;
import org.junit.jupiter.api.Test;

class RecentRoleTests {

    /** One game later weighs this much more: half-life four games. */
    private static final double OLDER = Math.pow(0.5, 0.25);

    private static Game game(Double snapShare, double chances, double epa, double plays) {
        return new Game(snapShare, chances, epa, plays);
    }

    @Test
    void aNewerGameCountsMore() {
        RecentRole role = RecentRole.of(List.of(game(0.8, 12, 3, 10), game(0.4, 6, -1, 5)));

        assertThat(role.snapShare()).isCloseTo((0.8 + OLDER * 0.4) / (1 + OLDER), within(1e-12));
        assertThat(role.chances()).isCloseTo((12 + OLDER * 6) / (1 + OLDER), within(1e-12));
        assertThat(role.epaPerPlay()).as("over his plays, not over his games")
                .isCloseTo((3 - OLDER) / (10 + OLDER * 5), within(1e-12));
    }

    @Test
    void theChangeIsHisLastTwoGamesLessTheOnesBeforeThem() {
        RecentRole role = RecentRole.of(List.of(game(0.9, 0, 0, 0), game(0.7, 0, 0, 0), game(0.5, 0, 0, 0),
                game(0.3, 0, 0, 0)));

        assertThat(role.snapChange()).isCloseTo(0.8 - (0.5 + OLDER * 0.3) / (1 + OLDER), within(1e-12));
    }

    @Test
    void aGameNobodyCountedIsLeftOutAndAGameWithNoSnapsIsAZero() {
        assertThat(RecentRole.of(List.of(game(null, 0, 0, 0), game(0.6, 0, 0, 0))).snapShare())
                .isCloseTo(0.6, within(1e-12));
        assertThat(RecentRole.of(List.of(game(0.0, 0, 0, 0), game(0.6, 0, 0, 0))).snapShare())
                .isCloseTo(OLDER * 0.6 / (1 + OLDER), within(1e-12));
    }

    @Test
    void whatCannotBeWorkedOutIsUnknownNotZero() {
        RecentRole role = RecentRole.of(List.of(game(0.6, 0, 0, 0), game(0.5, 0, 0, 0), game(null, 0, 0, 0)));

        assertThat(role.snapChange()).as("two games, and none before them").isNull();
        assertThat(role.epaPerPlay()).as("no plays").isNull();
        assertThat(RecentRole.of(List.of(game(null, 1, 1, 1))).snapShare()).isNull();
    }

    @Test
    void anInputIsMeasuredAgainstWhatIsTypicalAndKeptInsideWhatWasFitted() {
        // Typical at 10 usual points: 0.2 + 0.03 x 10 = 0.5.
        Measure snaps = new Measure(0.4, 0.2, 0.03, -0.3, 0.2);

        assertThat(snaps.change(0.6, 10)).isCloseTo(0.4 * 0.1, within(1e-12));
        assertThat(snaps.change(0.9, 10)).as("no more than the most it was fitted on").isCloseTo(0.4 * 0.2, within(1e-12));
        assertThat(snaps.change(0.0, 10)).as("no less than the least").isCloseTo(-0.4 * 0.3, within(1e-12));
        assertThat(snaps.change(Double.NaN, 10)).as("nobody knows").isZero();
    }
}
