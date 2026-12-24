package com.fantasykai.ingest;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * weather.gov; defaults live in application.yml.
 *
 * @param baseUrl the API root. The forecast address it hands back must be under it
 * @param site    this site's address, sent in the User-Agent
 * @param contact an email in the User-Agent, which weather.gov asks for so it can reach whoever is
 *                misbehaving. Blank outside production; {@code compose.prod.yml} requires it
 * @param timeout bounds one request end to end
 */
@ConfigurationProperties(prefix = "fantasykai.forecast")
public record ForecastProperties(String baseUrl, String site, String contact, Duration timeout) {

    String userAgent() {
        return contact == null || contact.isBlank()
                ? "FantasyKai (%s)".formatted(site)
                : "FantasyKai (%s, %s)".formatted(site, contact.trim());
    }
}
