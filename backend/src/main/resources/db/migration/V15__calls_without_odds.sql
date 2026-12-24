-- V15: hurt players we list and give no odds for (owner decision 2026-12-24).
--
-- The rates were counted on players with 7 or more usual points, so nobody under that has odds. One on
-- half of Sleeper's teams or more is listed all the same, as LOW_USUAL: Jeremiyah Love, 2026 week 16, was
-- on 79.9 percent of them with 6.9 usual points, and was missing from the list.
--
-- V14 is on main, so it is not edited. Every row it took is still a good one.
ALTER TABLE player_week_call
    DROP CONSTRAINT ck_call_reason,
    ADD CONSTRAINT ck_call_reason CHECK (reason IN ('RESERVE', 'OUT', 'DOUBTFUL', 'QUESTIONABLE', 'CLEARED',
                                                    'PRACTICE', 'NO_PRACTICE', 'LOW_USUAL')),
    DROP CONSTRAINT ck_call_too_early,
    ADD CONSTRAINT ck_call_no_odds CHECK ((odds IS NULL) = (reason IN ('NO_PRACTICE', 'LOW_USUAL'))),
    -- What his team or a reserve list says of him; NULL when neither has said. Only on a LOW_USUAL row:
    -- on every other the reason is already the status.
    ADD COLUMN status VARCHAR(16)
        CONSTRAINT ck_call_status CHECK (status IN ('RESERVE', 'OUT', 'DOUBTFUL', 'QUESTIONABLE')),
    ADD CONSTRAINT ck_call_status_once CHECK (status IS NULL OR reason = 'LOW_USUAL');
