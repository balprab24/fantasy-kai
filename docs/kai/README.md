# docs/kai

The plan for Fantasy Kai's new focus, and everything Claude Code needs to build it.

1. Unzip this so the folder sits at `docs/kai/` in your repo.
2. Open `prompts.md` and paste prompt 0.
3. After prompt 1 is merged, run the Deploy prompt the same day. Nothing is saved until the API is deployed.

| File | What it is |
|---|---|
| `plan.md` | What to build, in what order, and the database |
| `prompts.md` | 15 prompts, one PR each or as marked |
| `findings.md` | The tests behind every number |
| `DESIGN.md` | The same file as the one at the root |
| `design/` | Every page as a picture, at 1440 and 390 wide, as it was planned in December 2026. Rankings, Games, Injuries and the nav were redrawn on 2026-12-27, in dark and light, and `DESIGN.md` has the rules |
| `design/source/` | The same pages as code. `{{name}}` marks a value, and the logic is in the script at the bottom. Read it for exact sizes, colors and behavior. It isn't React, and it only runs on the canvas |
| `assets/map/` | The map, and each stadium at five brightness levels. `layers.json` has every position as a percent of the map |
| `assets/` | The bulb, lit and unlit, and the plain zero font |
| `data/venues.csv` | The 30 NFL stadiums with coordinates |

The design uses real week 16 data from December 23, 2026 and an example 12-team league.

Credit for the map: elevation from Mapzen's terrain tiles, borders from the Census Bureau.
