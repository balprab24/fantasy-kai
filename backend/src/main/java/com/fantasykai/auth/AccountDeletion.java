package com.fantasykai.auth;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Deletes a member and everything of theirs, all of it or none. */
@Service
class AccountDeletion {

    private static final Logger log = LoggerFactory.getLogger(AccountDeletion.class);

    private final UserRepository users;
    private final RefreshTokenRepository tokens;

    AccountDeletion(UserRepository users, RefreshTokenRepository tokens) {
        this.users = users;
        this.tokens = tokens;
    }

    /**
     * The sign-ins go first, though deleting the user would take them too. A refresh in another tab locks its token
     * and then the user. In the other order the two could each hold what the other waits for.
     *
     * <p>The log line has the number and nothing else: it is how the owner finds who to delete again after a backup
     * is restored (deploy/README.md section 11).
     */
    @Transactional
    void delete(long userId) {
        tokens.deleteAllOf(userId);
        if (users.delete(userId)) {
            log.info("account {} deleted by its member", userId);
        }
    }
}
