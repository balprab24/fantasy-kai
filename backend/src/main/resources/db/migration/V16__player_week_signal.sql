-- V16: what moves a player off his usual numbers this week (docs/kai/plan.md, roadmap P7).
--
-- One row per player, week and signal: one multiplier on his usual stat line, and what it was made from.
-- Never points: one row serves every league's rules. A signal's points are the score after it less the
-- score before it, worked out when asked, in the order ck_signal_name lists them. The effects come from a
-- frozen file (resources/signals/<rates>.json, docs/perf/week-signals.md), and the row names it.
--
-- No row for a signal: it does not apply to him, or it is worth less than a tenth of a Half PPR point. One
-- that could not be worked out has a row that says why, so it never looks like one that does nothing.
--
-- Read one week at a time, the leading key columns. No other index, and none on player_game_stats.
CREATE TABLE player_week_signal (
    season             SMALLINT         NOT NULL,
    week               SMALLINT         NOT NULL CONSTRAINT ck_signal_week CHECK (week BETWEEN 1 AND 18),
    -- Whose stat line it multiplies: player_week_projection.provider.
    provider           VARCHAR(40)      NOT NULL,
    player_id          BIGINT           NOT NULL,
    signal             VARCHAR(16)      NOT NULL -- WeekSignal
        CONSTRAINT ck_signal_name CHECK (signal IN ('LINE', 'WEATHER', 'BACK', 'TEAMMATE')),
    game_id            BIGINT           NOT NULL,
    rates              VARCHAR(40)      NOT NULL,

    -- One of these two. NaN sorts above infinity in Postgres, so the upper bound refuses both.
    multiplier         DOUBLE PRECISION
        CONSTRAINT ck_signal_multiplier CHECK (multiplier > 0 AND multiplier < 'infinity'),
    skipped            VARCHAR(24)              -- WeekSignal.Skipped
        CONSTRAINT ck_signal_skipped CHECK (skipped IN ('NO_LINE', 'NO_FORECAST', 'ROOF_UNKNOWN',
                                                        'LAST_GAME_UNKNOWN', 'INJURIES_UNKNOWN')),
    CONSTRAINT ck_signal_or_why CHECK (num_nonnulls(multiplier, skipped) = 1),

    -- What the multiplier was made from, as it stood then: a line moves and a forecast is replaced. Each
    -- signal has its own columns, and they are empty on any other signal and on a skipped one.

    -- LINE: the points the betting line gives his team, and the same over his recent games.
    team_points        DOUBLE PRECISION,
    recent_team_points DOUBLE PRECISION,
    CONSTRAINT ck_signal_line CHECK (num_nonnulls(team_points, recent_team_points)
        = CASE WHEN signal = 'LINE' AND multiplier IS NOT NULL THEN 2 ELSE 0 END),

    -- WEATHER: from the row of game_forecast issued then. NULL is a value weather.gov did not give, never 0.
    issued_at          TIMESTAMPTZ,
    temp               SMALLINT,
    wind               SMALLINT,
    rain_chance        SMALLINT,
    CONSTRAINT ck_signal_weather CHECK ((issued_at IS NOT NULL) = (signal = 'WEATHER' AND multiplier IS NOT NULL)
        AND (issued_at IS NOT NULL) = (num_nonnulls(temp, wind, rain_chance) > 0)),

    -- BACK: the week his team last played, without him.
    missed_week        SMALLINT,
    CONSTRAINT ck_signal_back CHECK ((missed_week IS NOT NULL) = (signal = 'BACK' AND multiplier IS NOT NULL)
        AND missed_week BETWEEN 1 AND week - 1),

    -- TEAMMATE: who is out this week.
    teammate_id        BIGINT,
    CONSTRAINT ck_signal_teammate CHECK ((teammate_id IS NOT NULL) = (signal = 'TEAMMATE' AND multiplier IS NOT NULL)
        AND teammate_id <> player_id),

    -- BACK: how he was listed for the game he missed. TEAMMATE: how the teammate is listed for this one.
    listed             VARCHAR(16)
        CONSTRAINT ck_signal_listed CHECK (listed IN ('RESERVE', 'OUT', 'DOUBTFUL')
                                           OR listed = 'QUESTIONABLE' AND signal = 'BACK'),
    CONSTRAINT ck_signal_listed_who CHECK ((listed IS NOT NULL) = (num_nonnulls(missed_week, teammate_id) = 1)),

    generated_at       TIMESTAMPTZ      NOT NULL,
    -- The game's kickoff, once it has passed. From then on the row is what was said before the game.
    locked_at          TIMESTAMPTZ,

    CONSTRAINT pk_player_week_signal PRIMARY KEY (season, week, provider, player_id, signal),
    CONSTRAINT fk_signal_player   FOREIGN KEY (player_id)   REFERENCES players (id),
    CONSTRAINT fk_signal_teammate FOREIGN KEY (teammate_id) REFERENCES players (id),
    CONSTRAINT fk_signal_game     FOREIGN KEY (game_id)     REFERENCES games (id)
);


-- V7's rule for projections and V14's for injury calls, for the same reason: the track record (P13) grades
-- these rows, and it is only honest if nothing touched them after kickoff. WeekSignalJob never writes a
-- locked row; this holds for every other code path. A repair is one row at a time, by an operator, with a
-- reason that lasts one transaction (deploy/README.md section 8), and the row as it stood is kept first:
--
--   SET LOCAL fantasykai.signal_repair_reason = '<why, in a sentence>';
--
-- Locking is allowed: setting locked_at on an open row does not fire.
CREATE TABLE player_week_signal_repairs (
    id          BIGINT      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    repaired_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    operation   VARCHAR(6)  NOT NULL CONSTRAINT ck_signal_repairs_operation CHECK (operation IN ('UPDATE', 'DELETE')),
    reason      TEXT        NOT NULL CONSTRAINT ck_signal_repairs_reason CHECK (length(btrim(reason)) >= 10),
    db_user     TEXT        NOT NULL DEFAULT current_user,
    old_row     JSONB       NOT NULL
);

CREATE FUNCTION guard_locked_signal() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    -- missing_ok: NULL when never set; '' once a SET LOCAL has ended in this session.
    reason TEXT := current_setting('fantasykai.signal_repair_reason', true);
BEGIN
    IF reason IS NULL OR btrim(reason) = '' THEN
        RAISE EXCEPTION 'the % signal for player % in % week % was locked at % and is never rewritten by the application; a repair needs fantasykai.signal_repair_reason (deploy/README.md)',
            OLD.signal, OLD.player_id, OLD.season, OLD.week, OLD.locked_at
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    INSERT INTO player_week_signal_repairs (operation, reason, old_row) VALUES (TG_OP, reason, to_jsonb(OLD));
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_signal_locked
    BEFORE UPDATE OR DELETE ON player_week_signal
    FOR EACH ROW
    WHEN (OLD.locked_at IS NOT NULL)
    EXECUTE FUNCTION guard_locked_signal();
