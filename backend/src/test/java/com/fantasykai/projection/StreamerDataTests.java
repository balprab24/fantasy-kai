package com.fantasykai.projection;

import static org.assertj.core.api.Assertions.assertThat;

import com.fantasykai.projection.StreamerBacktest.Week;
import com.fantasykai.projection.StreamerData.Row;
import com.fantasykai.projection.StreamerData.Slot;
import java.util.List;
import org.junit.jupiter.api.Test;

class StreamerDataTests {

    @Test
    void everySourceAgreesOnATeamAndAName() {
        assertThat(StreamerData.today("LAR")).isEqualTo(StreamerData.today("STL")).isEqualTo("LA");
        assertThat(StreamerData.today("OAK")).isEqualTo("LV");
        assertThat(StreamerData.plain("Matthew Wright Jr.")).isEqualTo(StreamerData.plain("matthew wright"));
        assertThat(StreamerData.plain("Ka'imi Fairbairn")).isEqualTo("kaimifairbairn");
    }

    @Test
    void aKickFallsInItsDistance() {
        assertThat(List.of(18.0, 20.0, 39.0, 40.0, 59.0, 66.0)).extracting(StreamerData::distance)
                .containsExactly(0, 1, 2, 3, 4, 5);
    }

    /** The pick is the best projection nobody drafted, and it is graded on what it scored. */
    @Test
    void aDraftedDefenseIsNeverOurPick() {
        Slot slot = new Slot(2030, 1, "any");
        List<Row> rows = List.of(row(slot, "A", 12, 3), row(slot, "B", 9, 7), row(slot, "C", 8, 20),
                row(slot, "D", 1, 5));
        List<Week> weeks = StreamerBacktest.grade(rows, 2030, 1, List.of("A", "D"), r -> r.inputs()[0],
                r -> r.line()[0]);
        assertThat(weeks).containsExactly(new Week(2030, 1, "B", 9, 7, 4));
    }

    private static Row row(Slot slot, String name, double projected, double scored) {
        return new Row(slot, name, new double[] {projected}, new double[] {scored});
    }
}
