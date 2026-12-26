-- V18: what streamers-v3 knows about a defense's game that streamers-v2 did not (docs/perf/streamers-factors.md).
--
-- Raw counts, so a rate is made when it is read. Both tables hold the season being played and the two before it: form
-- looks at 34 games, which is two seasons. No index past the primary keys, and none on player_game_stats.


-- One offense in one game, counted from nflverse's play-by-play.
CREATE TABLE team_game_plays (
    team_id      INT      NOT NULL,
    game_id      BIGINT   NOT NULL,
    dropbacks    SMALLINT NOT NULL,
    -- Its quarterback was hit or sacked.
    pressured    SMALLINT NOT NULL,
    -- Pairs of snaps in a row in one drive, before the fourth quarter with the score within 8, and the clock between them.
    snap_gaps    SMALLINT NOT NULL,
    gap_seconds  SMALLINT NOT NULL,
    CONSTRAINT pk_team_game_plays PRIMARY KEY (team_id, game_id),
    CONSTRAINT fk_team_game_plays_team FOREIGN KEY (team_id) REFERENCES teams (id),
    CONSTRAINT fk_team_game_plays_game FOREIGN KEY (game_id) REFERENCES games (id),
    CONSTRAINT ck_team_game_plays_pressured CHECK (pressured BETWEEN 0 AND dropbacks)
);


-- Its fourth downs at the opponent's 37 or closer, by situation (PlayCounter names them), and how many it ran or passed on.
-- Only shown, beside what the league does in the same situations. No projection is made from it.
CREATE TABLE team_game_fourth_downs (
    team_id   INT         NOT NULL,
    game_id   BIGINT      NOT NULL,
    situation VARCHAR(20) NOT NULL,
    tries     SMALLINT    NOT NULL,
    went      SMALLINT    NOT NULL,
    CONSTRAINT pk_team_game_fourth_downs PRIMARY KEY (team_id, game_id, situation),
    CONSTRAINT fk_team_game_fourth_downs_team FOREIGN KEY (team_id) REFERENCES teams (id),
    CONSTRAINT fk_team_game_fourth_downs_game FOREIGN KEY (game_id) REFERENCES games (id),
    CONSTRAINT ck_team_game_fourth_downs_went CHECK (tries > 0 AND went BETWEEN 0 AND tries)
);


-- A man on the field for a defense, with or without a stat. player_game_stats.snap_pct is the offense's share.
CREATE TABLE defense_game_snaps (
    player_id BIGINT       NOT NULL,
    game_id   BIGINT       NOT NULL,
    team_id   INT          NOT NULL,
    snap_pct  NUMERIC(5,2) NOT NULL CONSTRAINT ck_defense_game_snaps_pct CHECK (snap_pct > 0 AND snap_pct <= 100),
    CONSTRAINT pk_defense_game_snaps PRIMARY KEY (player_id, game_id),
    CONSTRAINT fk_defense_game_snaps_player FOREIGN KEY (player_id) REFERENCES players (id),
    CONSTRAINT fk_defense_game_snaps_game   FOREIGN KEY (game_id)   REFERENCES games (id),
    CONSTRAINT fk_defense_game_snaps_team   FOREIGN KEY (team_id)   REFERENCES teams (id)
);


-- What the new reasons name. NULL is not known, never 0, and every row written before this migration has them NULL.
ALTER TABLE defense_week_projection
    ADD COLUMN pressure_allowed DOUBLE PRECISION, -- share of the opponent's dropbacks, its recent games
    ADD COLUMN opponent_pace    DOUBLE PRECISION, -- seconds between the opponent's snaps, its recent games
    ADD COLUMN own_pace         DOUBLE PRECISION, -- the same for the defense's own offense
    ADD COLUMN indoors          BOOLEAN,          -- a moving roof nobody has called yet counts as closed
    ADD COLUMN wind             DOUBLE PRECISION, -- the forecast; NULL indoors too, as are the next two
    ADD COLUMN temp             DOUBLE PRECISION,
    ADD COLUMN rain_chance      DOUBLE PRECISION, -- percent
    ADD COLUMN starters_out     SMALLINT;


-- Facts to show beside a projection that it was NOT made from: each was tried and missed (docs/perf/streamers-factors.md).
-- On the row so that they lock with it. NULL is not known.
ALTER TABLE defense_week_projection
    ADD COLUMN opponent_backup_qb BOOLEAN;

ALTER TABLE kicker_week_projection
    ADD COLUMN goes_for_it        DOUBLE PRECISION, -- share of his team's fourth downs in range
    ADD COLUMN goes_for_it_normal DOUBLE PRECISION, -- the league's share in the same situations
    ADD COLUMN accuracy           JSONB;            -- [{distance, made, tries, normal}], only distances he has tried
