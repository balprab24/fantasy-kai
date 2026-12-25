package com.fantasykai.streamers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import java.util.stream.IntStream;
import org.assertj.core.data.Offset;
import org.junit.jupiter.api.Test;

class StreamerModelTests {

    @Test
    void theNewestGameWeighsMost() {
        // Weights 1, then .5 one half-life later.
        assertThat(StreamerModel.form(List.of(3.0, 0.0), 1)).isEqualTo(2, Offset.offset(1e-12));
        assertThatThrownBy(() -> StreamerModel.form(List.of(), 4)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void formStopsAtThirtyFourGames() {
        List<Double> games = IntStream.range(0, 60).mapToObj(i -> i < 34 ? 2.0 : 100.0).toList();
        assertThat(StreamerModel.form(games, 16)).isEqualTo(2, Offset.offset(1e-12));
    }

    @Test
    void aFitNeverSaysLessThanNothing() {
        assertThat(new StreamerModel.Fit(1, new double[] {-1}).at(new double[] {5})).isZero();
    }

    /** A line that is not out yet, or no forecast: an average game, and never a zero. */
    @Test
    void anInputNobodyKnowsIsTheTypicalOne() {
        StreamerModel model = StreamerModel.load(StreamerModel.CURRENT);
        double[] typical = model.defenseTypical();
        double[] unknown = typical.clone();
        unknown[0] = Double.NaN;
        unknown[1] = Double.NaN;
        assertThat(model.defenseLine(unknown)).isEqualTo(model.defenseLine(typical));
        assertThat(typical[0]).as("points an offense is expected to score").isBetween(20.0, 25.0);
        assertThat(model.kickerTypical()[3]).as("wind outdoors").isBetween(6.0, 10.0);
        assertThat(model.seasons()).containsExactlyElementsOf(IntStream.rangeClosed(2015, 2025).boxed().toList());
    }
}
