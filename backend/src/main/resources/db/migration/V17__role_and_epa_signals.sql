-- V17: a player's role and his own EPA as week signals (docs/perf/week-signals-v2.md).
--
-- Two tables of what they are made from, game by game, and their columns on player_week_signal. Nothing here is a
-- point value. Both tables are read by player, which their key starts with, and have no other index.

-- From nflverse's stat and snap files: every quarterback, running back, receiver and tight end who is in either.
CREATE TABLE player_game_role (
    player_id BIGINT           NOT NULL,
    game_id   BIGINT           NOT NULL,
    -- As in player_game_stats, which has it only for a game with a stat line. NULL is not recorded, never 0.
    snap_pct  NUMERIC(5,2)     CONSTRAINT ck_role_snap_pct CHECK (snap_pct BETWEEN 0 AND 100),
    -- Passes, sacks, carries and targets, and the expected points added on all of them.
    plays     SMALLINT         NOT NULL CONSTRAINT ck_role_plays CHECK (plays >= 0),
    epa       DOUBLE PRECISION NOT NULL,
    CONSTRAINT pk_player_game_role PRIMARY KEY (player_id, game_id),
    CONSTRAINT fk_role_player FOREIGN KEY (player_id) REFERENCES players (id),
    CONSTRAINT fk_role_game   FOREIGN KEY (game_id)   REFERENCES games (id)
);

-- The stat line an average player makes of the chances he had. From ffverse's ffopportunity, CC BY-SA 4.0: what is
-- shared of it is shared alike, so it is kept apart. Named as StatKey names them, and two short of its thirteen:
-- ffopportunity expects no lost fumbles and no return touchdowns.
CREATE TABLE player_game_expected_stats (
    player_id BIGINT           NOT NULL,
    game_id   BIGINT           NOT NULL,
    pass_yd   DOUBLE PRECISION NOT NULL,
    pass_td   DOUBLE PRECISION NOT NULL,
    pass_int  DOUBLE PRECISION NOT NULL,
    pass_2pt  DOUBLE PRECISION NOT NULL,
    rush_yd   DOUBLE PRECISION NOT NULL,
    rush_td   DOUBLE PRECISION NOT NULL,
    rush_2pt  DOUBLE PRECISION NOT NULL,
    rec       DOUBLE PRECISION NOT NULL,
    rec_yd    DOUBLE PRECISION NOT NULL,
    rec_td    DOUBLE PRECISION NOT NULL,
    rec_2pt   DOUBLE PRECISION NOT NULL,
    CONSTRAINT pk_player_game_expected_stats PRIMARY KEY (player_id, game_id),
    CONSTRAINT fk_expected_player FOREIGN KEY (player_id) REFERENCES players (id),
    CONSTRAINT fk_expected_game   FOREIGN KEY (game_id)   REFERENCES games (id)
);

ALTER TABLE player_week_signal
    DROP CONSTRAINT ck_signal_name,
    ADD CONSTRAINT ck_signal_name CHECK (signal IN ('LINE', 'WEATHER', 'BACK', 'TEAMMATE', 'ROLE', 'EPA')),
    DROP CONSTRAINT ck_signal_skipped,
    ADD CONSTRAINT ck_signal_skipped CHECK (skipped IN ('NO_LINE', 'NO_FORECAST', 'ROOF_UNKNOWN', 'LAST_GAME_UNKNOWN',
                                                        'INJURIES_UNKNOWN', 'GAMES_UNKNOWN')),

    -- ROLE. NULL is one that does not count at his position, or that nobody knows. A share is a fraction of 1, and
    -- typical is what a player with his usual points has. The ratio is what his chances were worth over what he usually
    -- makes: two scores under the same rules divided, so it is not a score.
    ADD COLUMN snap_share         DOUBLE PRECISION,
    ADD COLUMN typical_snap_share DOUBLE PRECISION,
    ADD COLUMN snap_change        DOUBLE PRECISION,
    ADD COLUMN chances_ratio      DOUBLE PRECISION,
    ADD CONSTRAINT ck_signal_role CHECK (
        (num_nonnulls(snap_share, snap_change, chances_ratio) > 0) = (signal = 'ROLE' AND multiplier IS NOT NULL)
        AND (snap_share IS NULL) = (typical_snap_share IS NULL)),

    -- EPA: on each play of his, and what is typical at his usual points.
    ADD COLUMN epa_per_play       DOUBLE PRECISION,
    ADD COLUMN typical_epa        DOUBLE PRECISION,
    ADD CONSTRAINT ck_signal_epa CHECK (num_nonnulls(epa_per_play, typical_epa)
        = CASE WHEN signal = 'EPA' AND multiplier IS NOT NULL THEN 2 ELSE 0 END);
