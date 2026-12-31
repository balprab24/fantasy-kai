package com.fantasykai.auth;

import java.time.Clock;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Once a day, the sign-ins that have run out. Every visit to the site writes one, and each says when a member was
 * here, so none is kept longer than it is any use. /privacy promises 31 days: 30 until it runs out, and up to one
 * more until this runs.
 */
@Component
class ExpiredTokenCleanup {

    private static final Logger log = LoggerFactory.getLogger(ExpiredTokenCleanup.class);

    private final RefreshTokenRepository tokens;
    private final Clock clock;

    ExpiredTokenCleanup(RefreshTokenRepository tokens, Clock clock) {
        this.tokens = tokens;
        this.clock = clock;
    }

    @Scheduled(cron = "${fantasykai.auth.token-cleanup-cron}", zone = "America/New_York")
    void run() {
        log.info("deleted {} expired sign-ins", tokens.deleteExpired(Instant.now(clock)));
    }
}
