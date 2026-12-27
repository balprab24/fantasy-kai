package com.fantasykai.leagues;

import static org.assertj.core.api.Assertions.assertThat;

import com.fantasykai.leagues.LeagueRepository.LeagueRow;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** When a league's season ends: what it told us, or what follows from its playoffs for one read before we kept that. */
class LeagueWeeksTests {

    @ParameterizedTest(name = "said {0}, playoffs from {1} with {2}: week {3}")
    @CsvSource({
        // What the league said, whatever else we have.
        "16, 14, 4, 16",
        "15, , , 15",
        // Six teams are three rounds, eight are three, four are two and two are one.
        ", 15, 6, 17",
        ", 15, 8, 17",
        ", 16, 8, 18",
        ", 16, 4, 17",
        // Two weeks each, as far as we can tell: most leagues end in week 17, so never before it.
        ", 14, 4, 17",
        ", 17, 2, 17",
        ", 18, 2, 18",
        // No playoffs at all, and nothing known about them.
        ", 15, 0, 14",
        ", 15, , 17",
        ", , , 18",
        ", 0, 6, 18",
        ", 19, 0, 18"})
    void theLastWeek(Integer said, Integer playoffsStart, Integer teams, int last) {
        LeagueRow league = new LeagueRow(1, null, "espn", "1", 2026, "Made-Up League", 12, "REDRAFT", null, null, "{}", teams,
                playoffsStart, said, null, null, "[]", null);

        assertThat(LeagueWeeks.last(league)).isEqualTo(last);
    }
}
