package com.fantasykai.injuries;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** No servlet types: the headless one-shot pull needs this too. */
@Configuration(proxyBeanMethods = false)
class InjuryConfig {

    /** Read once, at startup, so a missing or broken file stops the application and not a pull. */
    @Bean
    InjuryRates injuryRates() {
        return InjuryRates.load(InjuryRates.CURRENT);
    }
}
