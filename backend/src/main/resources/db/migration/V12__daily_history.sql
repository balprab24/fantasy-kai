-- V12: save it before it's gone (docs/kai/plan.md, roadmap P1).
--
-- Every pull overwrites the last one, so Monday's practice report, Tuesday's line and Wednesday's
-- depth chart were gone a day later, and no source sells them back. Three tables, one row per day:
-- a second pull the same day updates the row, a new day adds one, and nothing deletes any.
--
-- seen_on is the US Eastern date our pull read the source, never the server's date: 8:00 PM
-- Eastern is already tomorrow in UTC. It is when WE saw it, not when a team said it. A source that
-- has not moved since yesterday is saved again under today's date, because "still limited on
-- Thursday" is what the source said on Thursday.
--
-- Raw facts only: no points, no rank. No index past the primary keys, and none on
-- player_game_stats. No ON DELETE CASCADE either: deleting a player or a game that has saved days
-- fails instead of taking them with it.
--
-- Every width was measured on the live files on 2026-12-23.


-- The body part. report_primary_injury (V9's report_injury) is blank until the final report: on
-- 2026-12-23 all 126 week 16 rows were blank there and all 126 had practice_primary_injury.
-- Both are kept as shipped: where both were filled in 2026 (2,115 rows) they differed in 4, three
-- of them a rest day on the practice side.
-- TEXT like report_injury: 38 characters is the longest in 2026, 80 in 2024.
ALTER TABLE injury_report ADD COLUMN practice_injury TEXT;   -- source `practice_primary_injury`

-- The playoffs. V9 stopped at week 18 because only the regular season is projected, but nflverse
-- reports injuries through the Super Bowl (weeks 19-22 in every season 2022-25), and a playoff
-- practice week is as unrecoverable as any other. Projections ask for weeks 1-18 by number and
-- never see these.
ALTER TABLE injury_report DROP CONSTRAINT ck_injury_report_week;
ALTER TABLE injury_report ADD CONSTRAINT ck_injury_report_week CHECK (week BETWEEN 1 AND 22);


-- injury_report as it stood each day. Same types as the table it is copied from, so a copy cannot
-- overflow. At most 376 rows a day (2026's largest week).
CREATE TABLE injury_day (
    season          SMALLINT    NOT NULL,
    week            SMALLINT    NOT NULL,
    player_id       BIGINT      NOT NULL,
    seen_on         DATE        NOT NULL,
    practice_status VARCHAR(48),          -- longest 33
    report_status   VARCHAR(16),          -- longest 12; NULL until the team posts a game status
    practice_injury TEXT,
    report_injury   TEXT,
    seen_at         TIMESTAMPTZ NOT NULL, -- the day's last pull: tells a morning from an evening
    CONSTRAINT pk_injury_day PRIMARY KEY (season, week, player_id, seen_on),
    CONSTRAINT fk_injury_day_player FOREIGN KEY (player_id) REFERENCES players (id)
);


-- games' line as it stood each day, before kickoff only. games keeps the closing number.
CREATE TABLE line_day (
    game_id     BIGINT       NOT NULL,
    seen_on     DATE         NOT NULL,
    spread_line NUMERIC(4,1),             -- as games (V4): half points, never more than 1 dp
    total_line  NUMERIC(4,1),
    seen_at     TIMESTAMPTZ  NOT NULL,
    CONSTRAINT pk_line_day PRIMARY KEY (game_id, seen_on),
    CONSTRAINT fk_line_day_game FOREIGN KEY (game_id) REFERENCES games (id)
);


-- Sleeper, once a day: 12,229 players in the file, about 3,100 with anything below to say.
--
-- Sleeper's strings are TEXT, with the longest seen in the comment. The vocabulary is not
-- documented, and one longer word must not cost the whole day's rows.
--
-- rostered_pct and adds come from two other endpoints, and either can be down while the day is
-- still saved. A list that was read always names somebody, so if a column is NULL on EVERY row of
-- a day, that list was not read: ignore the column for that day. If it is NULL on some, those
-- players were not listed.
CREATE TABLE player_day (
    player_id              BIGINT      NOT NULL,
    seen_on                DATE        NOT NULL,
    depth_chart_order      SMALLINT,      -- 1-40
    -- Which chart the order is on. Receivers have three (LWR, RWR, SWR), so a team has three
    -- receivers at order 1 and the number means nothing without this.
    depth_chart_position   TEXT,          -- longest 4
    injury_status          TEXT,          -- longest 12: IR, Questionable, NA, Out, PUP, Doubtful, Sus, COV
    injury_body_part       TEXT,          -- longest 19
    -- Almost always NULL: 1 player of 12,229 had one. injury_day holds the practice history.
    practice_participation TEXT,          -- longest 3
    rostered_pct           NUMERIC(4,1),  -- 1.0-98.4, 1 dp. NULL: Sleeper did not list him, not 0
    -- Leagues that added him in the last 24 hours. Up to 1,014,183, so not SMALLINT. Sleeper lists
    -- only the top 100 (the 100th had 7,588): NULL is "not in the top 100", never 0.
    adds                   INTEGER,
    seen_at                TIMESTAMPTZ NOT NULL,
    CONSTRAINT pk_player_day PRIMARY KEY (player_id, seen_on),
    CONSTRAINT fk_player_day_player FOREIGN KEY (player_id) REFERENCES players (id)
);
