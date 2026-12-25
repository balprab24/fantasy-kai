package com.fantasykai.projection;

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
}
