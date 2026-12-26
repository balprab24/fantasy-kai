package com.fantasykai.projection;

import static org.assertj.core.api.Assertions.assertThat;

import com.fantasykai.projection.SignalData.Weather;
import org.junit.jupiter.api.Test;

/** Reading a play-by-play weather note. Each of these is one nflverse really has. */
class SignalDataTests {

    @Test
    void theNoteSaysWhetherItRainedAndFillsInWhatTheScheduleLeftBlank() {
        assertThat(SignalData.weather("", "", "Rain Temp: 59° F, Humidity: 79%, Wind: NNE 15 mph"))
                .isEqualTo(new Weather(59, 15, 100));
        assertThat(SignalData.weather("61", "8", "Cloudy, rain Temp: 69° F, Humidity: 87%, Wind: SW 16 mph"))
                .as("the schedule's own numbers win").isEqualTo(new Weather(61, 8, 100));
    }

    @Test
    void aChanceOfRainIsNotRain() {
        assertThat(SignalData.weather("88", "10", "30% Chance of Rain Temp: 88° F, Humidity: 68%, Wind: NE 10 mph"))
                .isEqualTo(new Weather(88, 10, 0));
        assertThat(SignalData.weather("50", "5", "Sunny Temp: 50° F, Humidity: 55%, Wind: S 5 mph"))
                .isEqualTo(new Weather(50, 5, 0));
    }

    @Test
    void whatNobodyWroteDownIsUnknownNotZero() {
        assertThat(SignalData.weather("", "", "")).isEqualTo(new Weather(null, null, null));
        assertThat(SignalData.weather("", "", "Temp: ° F, Wind: mph")).isEqualTo(new Weather(null, null, null));
    }
}
