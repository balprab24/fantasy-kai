Recorded from weather.gov on 2026-12-24 at 05:15 UTC. `ForecastTests` uses them.

- `points-PHI00.json`, `points-ATL97.json`: `/points/{lat},{lon}`.
- `hourly-PHI00.json`, `hourly-ATL97.json`: the `forecastHourly` address each one gives, cut to the
  first 30 and 96 of 156 hours. Nothing else is changed but whitespace.
- `points-london.json`: the 404 for Wembley, whitespace included.
