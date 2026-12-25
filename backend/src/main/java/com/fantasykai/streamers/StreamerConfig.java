package com.fantasykai.streamers;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** No servlet types: the headless one-shot pull needs this too. */
@Configuration(proxyBeanMethods = false)
class StreamerConfig {

    /** Read once, at startup, so a missing or broken file stops the application and not a pull. */
    @Bean
    StreamerModel streamerModel() {
        return StreamerModel.load(StreamerModel.CURRENT);
    }
}
