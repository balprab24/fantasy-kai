package com.fantasykai.signals;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** No servlet types: the headless one-shot pull needs this too. */
@Configuration(proxyBeanMethods = false)
class SignalConfig {

    /** Read once, at startup, so a missing or broken file stops the application and not a pull. */
    @Bean
    SignalRates signalRates() {
        return SignalRates.load(SignalRates.CURRENT);
    }
}
