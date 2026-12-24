-- V14: will he play (docs/kai/plan.md, roadmap P5).
--
-- One row per hurt player per week: the odds he plays, what they rest on, and the man who gets his
-- work. Never points: both multipliers are for a raw stat line, so one row serves every league's rules.
-- The odds come from a frozen file (resources/injuries/<rates>.json, docs/perf/injury-odds.md), and the
-- row names it, so a call still says what it was made from after the rates move on.
--
-- Read one week at a time, the leading key columns. No other index, and none on player_game_stats.
CREATE TABLE player_week_call (
    season           SMALLINT         NOT NULL,
    -- Through the Super Bowl, as injury_report since V12. Projections stop at week 18, so a playoff
    -- call has odds and no points.
    week             SMALLINT         NOT NULL CONSTRAINT ck_call_week CHECK (week BETWEEN 1 AND 22),
    player_id        BIGINT           NOT NULL,
    game_id          BIGINT           NOT NULL,
    team_id          INT              NOT NULL,
    rates            VARCHAR(40)      NOT NULL,

    injury           TEXT,                      -- the report's own words, or Sleeper's before there is one
    body_part        VARCHAR(16)      NOT NULL, -- BodyPart: the group whose rates were used
    practice         VARCHAR(8)                 -- his last practice; NULL when there is none to go by
        CONSTRAINT ck_call_practice CHECK (practice IN ('FULL', 'LIMITED', 'NONE')),
    reason           VARCHAR(16)      NOT NULL  -- InjuryOdds.Reason: what the odds rest on
        CONSTRAINT ck_call_reason CHECK (reason IN ('RESERVE', 'OUT', 'DOUBTFUL', 'QUESTIONABLE',
                                                    'CLEARED', 'PRACTICE', 'NO_PRACTICE')),
    odds             DOUBLE PRECISION
        CONSTRAINT ck_call_odds CHECK (odds BETWEEN 0 AND 1),
    cases            INT              NOT NULL  -- past players behind the odds; 0 when they are a rule
        CONSTRAINT ck_call_cases CHECK (cases >= 0),
    -- Too early to say is NULL, never a zero and never a guess.
    CONSTRAINT ck_call_too_early CHECK ((odds IS NULL) = (reason = 'NO_PRACTICE')),

    -- On his own stat line if he plays: below 1 only when he is listed Questionable.
    plays_multiplier DOUBLE PRECISION NOT NULL
        CONSTRAINT ck_call_plays CHECK (plays_multiplier > 0 AND plays_multiplier <= 1),

    -- The healthy player behind him on the depth chart; NULL when the chart does not say.
    next_player_id   BIGINT,
    next_hurt        BOOLEAN,                   -- he is on the report himself
    -- On the next man's own stat line if the starter sits. NULL when that line is too thin to
    -- multiply, and for receivers and tight ends (docs/perf/injury-odds.md). NaN sorts above infinity
    -- in Postgres, so the upper bound refuses both.
    next_multiplier  DOUBLE PRECISION
        CONSTRAINT ck_call_next_multiplier CHECK (next_multiplier >= 1 AND next_multiplier < 'infinity'),
    CONSTRAINT ck_call_next CHECK (next_player_id <> player_id
        AND (next_player_id IS NULL) = (next_hurt IS NULL)
        AND (next_multiplier IS NULL OR next_player_id IS NOT NULL)),

    generated_at     TIMESTAMPTZ      NOT NULL,
    -- The game's kickoff, once it has passed. From then on the row is what was said before the game.
    locked_at        TIMESTAMPTZ,

    CONSTRAINT pk_player_week_call PRIMARY KEY (season, week, player_id),
    CONSTRAINT fk_call_player      FOREIGN KEY (player_id)      REFERENCES players (id),
    CONSTRAINT fk_call_next_player FOREIGN KEY (next_player_id) REFERENCES players (id),
    CONSTRAINT fk_call_game        FOREIGN KEY (game_id)        REFERENCES games (id),
    CONSTRAINT fk_call_team        FOREIGN KEY (team_id)        REFERENCES teams (id)
);


-- V7's rule for projections, for the same reason: the track record (P13) grades these rows, and it is
-- only honest if nothing touched them after kickoff. InjuryCallJob never writes a locked row; this holds
-- for every other code path. A repair is one row at a time, by an operator, with a reason that lasts one
-- transaction (deploy/README.md section 8), and the row as it stood is kept first:
--
--   SET LOCAL fantasykai.call_repair_reason = '<why, in a sentence>';
--
-- Locking is allowed: setting locked_at on an open row does not fire.
CREATE TABLE player_week_call_repairs (
    id          BIGINT      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    repaired_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    operation   VARCHAR(6)  NOT NULL CONSTRAINT ck_call_repairs_operation CHECK (operation IN ('UPDATE', 'DELETE')),
    reason      TEXT        NOT NULL CONSTRAINT ck_call_repairs_reason CHECK (length(btrim(reason)) >= 10),
    db_user     TEXT        NOT NULL DEFAULT current_user,
    old_row     JSONB       NOT NULL
);

CREATE FUNCTION guard_locked_call() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    -- missing_ok: NULL when never set; '' once a SET LOCAL has ended in this session.
    reason TEXT := current_setting('fantasykai.call_repair_reason', true);
BEGIN
    IF reason IS NULL OR btrim(reason) = '' THEN
        RAISE EXCEPTION 'the call for player % in % week % was locked at % and is never rewritten by the application; a repair needs fantasykai.call_repair_reason (deploy/README.md)',
            OLD.player_id, OLD.season, OLD.week, OLD.locked_at
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    INSERT INTO player_week_call_repairs (operation, reason, old_row) VALUES (TG_OP, reason, to_jsonb(OLD));
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_call_locked
    BEFORE UPDATE OR DELETE ON player_week_call
    FOR EACH ROW
    WHEN (OLD.locked_at IS NOT NULL)
    EXECUTE FUNCTION guard_locked_call();
