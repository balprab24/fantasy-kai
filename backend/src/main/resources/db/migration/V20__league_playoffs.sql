-- V20: a league's playoffs, and what the platform says each team has scored.
--
-- Until now a league ended the week before its playoffs: nothing said how long they last or who is in them, so the
-- week they began, every projection on its page went blank.
--
-- Everything here is added and nothing is changed, so the version before this one runs on it.

-- The last week the league plays: the second one, when its final lasts two. NULL for a league read before this
-- column, until it is read again.
ALTER TABLE leagues
    ADD COLUMN last_week SMALLINT CHECK (last_week BETWEEN 1 AND 18);

-- The platform's own numbers, shown as the platform's. V11 kept points out because one we store is right for a single
-- ruleset. These are not ours: nothing is ranked by them, and they are never added to a number we made. NULL is that
-- the platform did not say, never 0.
ALTER TABLE league_teams
    ADD COLUMN points_for     NUMERIC(8, 2),
    ADD COLUMN points_against NUMERIC(8, 2),
    -- 3 is three wins in a row, and -2 is two losses.
    ADD COLUMN streak         SMALLINT;

-- Which playoffs a game is in: the ones for the title, or the ones for everybody who is out of them. NULL is a
-- regular-season game, or one the platform did not say about.
ALTER TABLE league_matchups
    ADD COLUMN bracket VARCHAR(16) CHECK (bracket IN ('TITLE', 'CONSOLATION'));

-- Teams still in the playoffs with nobody to play that week. A team with no game and no row here is out.
CREATE TABLE league_byes (
    league_id        BIGINT      NOT NULL,
    user_id          BIGINT      NOT NULL,
    week             SMALLINT    NOT NULL CHECK (week BETWEEN 1 AND 18),
    external_team_id VARCHAR(64) NOT NULL,
    PRIMARY KEY (league_id, week, external_team_id),
    CONSTRAINT fk_league_byes_league FOREIGN KEY (league_id, user_id)
        REFERENCES leagues (id, user_id) ON DELETE CASCADE
);
