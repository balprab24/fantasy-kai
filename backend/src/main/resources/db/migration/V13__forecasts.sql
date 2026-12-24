-- V13: forecasts (docs/kai/plan.md, roadmap P2).
--
-- games.temp and games.wind are filled in after the game, so nothing said what the weather was
-- expected to be. weather.gov (free, United States only) forecasts each hour about six and a half
-- days ahead, and does not sell back a forecast it has replaced.
--
-- Raw facts only: no points, no "bad weather" flag. No index past the primary keys, and none on
-- player_game_stats.


-- Where a game is played. nflverse's own id, not derived from the home team: a "home" game can be
-- in London. NULL until the next schedule pull. No foreign key: stadiums abroad are not in venues.
ALTER TABLE games
    ADD COLUMN stadium_id VARCHAR(8),    -- 5 characters in all 7,548 rows, never blank
    -- 'Home' or 'Neutral', nothing else in 27 seasons. Needed because nflverse files some games
    -- abroad under the home team's OWN stadium: all seven in 2025, and Philadelphia at
    -- Jacksonville in London in 2026. Neutral, at the home team's usual stadium, and not a Super
    -- Bowl means the stadium is wrong (ForecastIngestor).
    ADD COLUMN location   VARCHAR(8);


-- The 30 stadiums in the United States with a home team in 2026, from docs/kai/data/venues.csv
-- (ForecastTests holds the two together).
CREATE TABLE venues (
    stadium_id   VARCHAR(8)   NOT NULL,
    name         TEXT         NOT NULL,
    lat          NUMERIC(7,4) NOT NULL,
    lon          NUMERIC(7,4) NOT NULL,
    -- The building, not a game. The csv's five 'open' and 'closed' roofs all move, so they are
    -- 'retractable' here; games.roof says how one was on the day, and is blank until the game.
    -- Their forecasts are saved, and count for nothing unless the roof is known to be open (owner
    -- decision 2026-12-23).
    roof         VARCHAR(12)  NOT NULL,
    -- weather.gov's hourly forecast for the grid square the stadium is in. Asked for once and kept.
    forecast_url TEXT,
    CONSTRAINT pk_venues PRIMARY KEY (stadium_id),
    CONSTRAINT ck_venues_roof CHECK (roof IN ('outdoors', 'dome', 'retractable'))
);

INSERT INTO venues (stadium_id, name, lat, lon, roof) VALUES
    ('SEA00', 'Lumen Field', 47.5952, -122.3316, 'outdoors'),
    ('SFO01', 'Levi''s Stadium', 37.403, -121.9698, 'outdoors'),
    ('LAX01', 'SoFi Stadium', 33.9535, -118.3392, 'dome'),
    ('VEG00', 'Allegiant Stadium', 36.0909, -115.1833, 'dome'),
    ('PHO00', 'State Farm Stadium', 33.5276, -112.2626, 'retractable'),
    ('DEN00', 'Empower Field at Mile High', 39.7439, -105.0201, 'outdoors'),
    ('KAN00', 'GEHA Field at Arrowhead Stadium', 39.0489, -94.4839, 'outdoors'),
    ('DAL00', 'AT&T Stadium', 32.7473, -97.0945, 'retractable'),
    ('HOU00', 'Reliant Stadium', 29.6847, -95.4107, 'retractable'),
    ('NOR00', 'Caesars Superdome', 29.9511, -90.0812, 'dome'),
    ('MIN01', 'U.S. Bank Stadium', 44.9737, -93.2575, 'dome'),
    ('GNB00', 'Lambeau Field', 44.5013, -88.0622, 'outdoors'),
    ('CHI98', 'Soldier Field', 41.8623, -87.6167, 'outdoors'),
    ('DET00', 'Ford Field', 42.34, -83.0456, 'dome'),
    ('IND00', 'Lucas Oil Stadium', 39.7601, -86.1639, 'retractable'),
    ('CIN00', 'Paycor Stadium', 39.0955, -84.5161, 'outdoors'),
    ('NAS00', 'Nissan Stadium', 36.1665, -86.7713, 'outdoors'),
    ('ATL97', 'Mercedes-Benz Stadium', 33.7554, -84.4009, 'retractable'),
    ('CAR00', 'Bank of America Stadium', 35.2258, -80.8528, 'outdoors'),
    ('JAX00', 'EverBank Stadium', 30.3239, -81.6373, 'outdoors'),
    ('TAM00', 'Raymond James Stadium', 27.9759, -82.5033, 'outdoors'),
    ('MIA00', 'Hard Rock Stadium', 25.958, -80.2389, 'outdoors'),
    ('WAS00', 'Northwest Stadium', 38.9076, -76.8645, 'outdoors'),
    ('BAL00', 'M&T Bank Stadium', 39.278, -76.6227, 'outdoors'),
    ('PHI00', 'Lincoln Financial Field', 39.9008, -75.1675, 'outdoors'),
    ('NYC01', 'MetLife Stadium', 40.8135, -74.0745, 'outdoors'),
    ('BOS00', 'Gillette Stadium', 42.0909, -71.2643, 'outdoors'),
    ('BUF00', 'Highmark Stadium', 42.7738, -78.787, 'outdoors'),
    ('PIT00', 'Acrisure Stadium', 40.4468, -80.0158, 'outdoors'),
    ('CLE00', 'Huntington Bank Field', 41.5061, -81.6995, 'outdoors');


-- One row per forecast weather.gov issued for a game, over the three hours from kickoff.
-- A column is NULL when weather.gov gave no value for one of those hours: unknown, never 0.
CREATE TABLE game_forecast (
    game_id     BIGINT      NOT NULL,
    issued_at   TIMESTAMPTZ NOT NULL,    -- its updateTime, not when we asked
    -- The kickoff these hours were read for, and part of the key: one issue read for the old time
    -- must not block the same issue read for the new one. A game that moves keeps its old rows: the forecast
    -- for a game is its newest issued_at whose kickoff_at is still the game's.
    kickoff_at  TIMESTAMPTZ NOT NULL,
    temp        SMALLINT,                -- lowest, in Fahrenheit
    wind        SMALLINT,                -- highest, in mph
    rain_chance SMALLINT,                -- highest, in percent. Any precipitation, snow included
    short_text  TEXT,                    -- the hour of kickoff; longest 41 over 30 stadiums
    fetched_at  TIMESTAMPTZ NOT NULL,    -- when we first read it: what we knew, and when. Not an order:
                                         -- a cache can hand us an older forecast after a newer one
    CONSTRAINT pk_game_forecast PRIMARY KEY (game_id, kickoff_at, issued_at),
    CONSTRAINT fk_game_forecast_game FOREIGN KEY (game_id) REFERENCES games (id),
    CONSTRAINT ck_game_forecast_rain CHECK (rain_chance BETWEEN 0 AND 100)
);

-- An issued forecast is what was said at the time. Nothing may edit or remove one.
CREATE FUNCTION refuse_forecast_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'the forecast for game % issued at % is a record and is never changed', OLD.game_id, OLD.issued_at
        USING ERRCODE = 'integrity_constraint_violation';
END;
$$;

CREATE TRIGGER trg_game_forecast_kept
    BEFORE UPDATE OR DELETE ON game_forecast
    FOR EACH ROW EXECUTE FUNCTION refuse_forecast_change();
