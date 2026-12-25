-- V17: kickers and team defenses (docs/kai/plan.md, roadmap P9; docs/perf/streamers.md).
--
-- player_game_stats already has every kick by distance and every defender's sacks, picks and touchdowns, and is not
-- touched. The first two tables hold only what it lacks, measured on the 2016 and 2025 files. Season and week come
-- from games, so they cannot drift from it. No index past the primary keys, and none on player_game_stats.


-- For a game he tried a kick in. The makes are in player_game_stats.
CREATE TABLE kicker_game_stats (
    player_id         BIGINT   NOT NULL,
    game_id           BIGINT   NOT NULL,
    -- A blocked kick is a miss from where it was tried, as Sleeper counts it.
    fg_missed_0_19    SMALLINT NOT NULL,
    fg_missed_20_29   SMALLINT NOT NULL,
    fg_missed_30_39   SMALLINT NOT NULL,
    fg_missed_40_49   SMALLINT NOT NULL,
    fg_missed_50_59   SMALLINT NOT NULL,
    fg_missed_60_plus SMALLINT NOT NULL,
    -- Some leagues pay by the yard, or by the yard past 30.
    fg_yards          SMALLINT NOT NULL,
    fg_yards_over_30  SMALLINT NOT NULL,
    CONSTRAINT pk_kicker_game_stats PRIMARY KEY (player_id, game_id),
    CONSTRAINT fk_kicker_game_player FOREIGN KEY (player_id) REFERENCES players (id),
    CONSTRAINT fk_kicker_game_game   FOREIGN KEY (game_id)   REFERENCES games (id)
);


-- Points allowed is not here because it is not a fact of its own: the opponent's score, less 6 for each touchdown its
-- defense scored and 2 for each safety.
CREATE TABLE defense_game_stats (
    team_id       INT      NOT NULL,
    game_id       BIGINT   NOT NULL,
    -- Touchdowns on the other team's fumbles. An offense that returns its own fumble is not here.
    fumble_td     SMALLINT NOT NULL,
    -- The team's, because some are credited to no player: 11 team games in 2016.
    safeties      SMALLINT NOT NULL,
    -- Passing yards less those lost on sacks, and rushing yards.
    yards_allowed SMALLINT NOT NULL,
    CONSTRAINT pk_defense_game_stats PRIMARY KEY (team_id, game_id),
    CONSTRAINT fk_defense_game_team FOREIGN KEY (team_id) REFERENCES teams (id),
    CONSTRAINT fk_defense_game_game FOREIGN KEY (game_id) REFERENCES games (id)
);


-- A projected RAW line for each team's kicker and each defense, never points: one row scores under every league's
-- settings. The stat columns are exactly StreamerStat's names. The rest of the regular season is written every run,
-- because a league's rest-of-season lineups need it. A week with no betting line yet assumes an average game.
--
-- steps is the reasons, still as raw lines: the average line first, then the line after each thing that moves it, in
-- order, ending just short of the row's own. Points for a reason are one line's score less the one before it, under
-- the reader's league. The columns after it are what a reason names, NULL when not known and never 0.
CREATE TABLE kicker_week_projection (
    season    SMALLINT    NOT NULL,
    week      SMALLINT    NOT NULL CONSTRAINT ck_kicker_projection_week CHECK (week BETWEEN 1 AND 18),
    -- The frozen model: resources/streamers/<provider>.json. Same shape as player_week_projection's.
    provider  VARCHAR(40) NOT NULL
        CONSTRAINT ck_kicker_projection_provider CHECK (provider ~ '^[a-z0-9]+(-[a-z0-9]+)*-v[0-9]+$'),
    player_id BIGINT      NOT NULL,
    game_id   BIGINT      NOT NULL,
    team_id   INT         NOT NULL,

    fg_made_0_19      DOUBLE PRECISION NOT NULL,
    fg_made_20_29     DOUBLE PRECISION NOT NULL,
    fg_made_30_39     DOUBLE PRECISION NOT NULL,
    fg_made_40_49     DOUBLE PRECISION NOT NULL,
    fg_made_50_59     DOUBLE PRECISION NOT NULL,
    fg_made_60_plus   DOUBLE PRECISION NOT NULL,
    fg_missed_0_19    DOUBLE PRECISION NOT NULL,
    fg_missed_20_29   DOUBLE PRECISION NOT NULL,
    fg_missed_30_39   DOUBLE PRECISION NOT NULL,
    fg_missed_40_49   DOUBLE PRECISION NOT NULL,
    fg_missed_50_59   DOUBLE PRECISION NOT NULL,
    fg_missed_60_plus DOUBLE PRECISION NOT NULL,
    fg_yards          DOUBLE PRECISION NOT NULL,
    fg_yards_over_30  DOUBLE PRECISION NOT NULL,
    pat_made          DOUBLE PRECISION NOT NULL,
    pat_missed        DOUBLE PRECISION NOT NULL,

    steps        JSONB            NOT NULL,
    team_points  DOUBLE PRECISION,          -- what the line says his team scores
    indoors      BOOLEAN          NOT NULL, -- a moving roof nobody has called yet counts as closed
    wind         DOUBLE PRECISION,          -- the forecast; NULL indoors too

    generated_at TIMESTAMPTZ      NOT NULL,
    locked_at    TIMESTAMPTZ,               -- the kickoff, once it has passed

    CONSTRAINT pk_kicker_week_projection PRIMARY KEY (season, week, provider, player_id),
    -- One kicker a team, or the list would show a man and his replacement.
    CONSTRAINT uq_kicker_projection_team UNIQUE (season, week, provider, team_id),
    CONSTRAINT fk_kicker_projection_player FOREIGN KEY (player_id) REFERENCES players (id),
    CONSTRAINT fk_kicker_projection_game   FOREIGN KEY (game_id)   REFERENCES games (id),
    CONSTRAINT fk_kicker_projection_team   FOREIGN KEY (team_id)   REFERENCES teams (id)
);

CREATE TABLE defense_week_projection (
    season    SMALLINT    NOT NULL,
    week      SMALLINT    NOT NULL CONSTRAINT ck_defense_projection_week CHECK (week BETWEEN 1 AND 18),
    provider  VARCHAR(40) NOT NULL
        CONSTRAINT ck_defense_projection_provider CHECK (provider ~ '^[a-z0-9]+(-[a-z0-9]+)*-v[0-9]+$'),
    team_id   INT         NOT NULL,
    game_id   BIGINT      NOT NULL,

    sacks             DOUBLE PRECISION NOT NULL,
    interceptions     DOUBLE PRECISION NOT NULL,
    fumbles_recovered DOUBLE PRECISION NOT NULL,
    fumbles_forced    DOUBLE PRECISION NOT NULL,
    defense_td        DOUBLE PRECISION NOT NULL,
    return_td         DOUBLE PRECISION NOT NULL,
    safeties          DOUBLE PRECISION NOT NULL,
    blocked_kicks     DOUBLE PRECISION NOT NULL,
    -- The middle of a spread. The provider's file has the spread, which a tier table is averaged over.
    points_allowed    DOUBLE PRECISION NOT NULL,
    yards_allowed     DOUBLE PRECISION NOT NULL,

    steps                JSONB            NOT NULL,
    opponent_points      DOUBLE PRECISION,          -- what the line says the opponent scores
    sacks_given_up       DOUBLE PRECISION NOT NULL, -- the opponent's recent games
    interceptions_thrown DOUBLE PRECISION NOT NULL,

    generated_at TIMESTAMPTZ      NOT NULL,
    locked_at    TIMESTAMPTZ,

    CONSTRAINT pk_defense_week_projection PRIMARY KEY (season, week, provider, team_id),
    CONSTRAINT fk_defense_projection_game FOREIGN KEY (game_id) REFERENCES games (id),
    CONSTRAINT fk_defense_projection_team FOREIGN KEY (team_id) REFERENCES teams (id)
);


-- V7's rule, for the same reason: after kickoff a row is the record of what was said before the game. One log and one
-- setting for both tables. A repair is one row at a time, by an operator (deploy/README.md section 8):
--
--   SET LOCAL fantasykai.streamer_repair_reason = '<why, in a sentence>';
CREATE TABLE streamer_projection_repairs (
    id          BIGINT      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    repaired_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    table_name  TEXT        NOT NULL,
    operation   VARCHAR(6)  NOT NULL CONSTRAINT ck_streamer_repairs_operation CHECK (operation IN ('UPDATE', 'DELETE')),
    reason      TEXT        NOT NULL CONSTRAINT ck_streamer_repairs_reason CHECK (length(btrim(reason)) >= 10),
    db_user     TEXT        NOT NULL DEFAULT current_user,
    old_row     JSONB       NOT NULL
);

CREATE FUNCTION guard_locked_streamer() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    -- missing_ok: NULL when never set; '' once a SET LOCAL has ended in this session.
    reason TEXT := current_setting('fantasykai.streamer_repair_reason', true);
BEGIN
    IF reason IS NULL OR btrim(reason) = '' THEN
        RAISE EXCEPTION '% for team % in % week % was locked at % and is never rewritten by the application; a repair needs fantasykai.streamer_repair_reason (deploy/README.md)',
            TG_TABLE_NAME, OLD.team_id, OLD.season, OLD.week, OLD.locked_at
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    INSERT INTO streamer_projection_repairs (table_name, operation, reason, old_row)
    VALUES (TG_TABLE_NAME, TG_OP, reason, to_jsonb(OLD));
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_kicker_projection_locked
    BEFORE UPDATE OR DELETE ON kicker_week_projection
    FOR EACH ROW
    WHEN (OLD.locked_at IS NOT NULL)
    EXECUTE FUNCTION guard_locked_streamer();

CREATE TRIGGER trg_defense_projection_locked
    BEFORE UPDATE OR DELETE ON defense_week_projection
    FOR EACH ROW
    WHEN (OLD.locked_at IS NOT NULL)
    EXECUTE FUNCTION guard_locked_streamer();
