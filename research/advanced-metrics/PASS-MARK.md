# Pass mark for 2026

Written December 26, 2026 and committed before any 2026 file was downloaded for this work. `download.sh`, `build.py` and
`final.py` all refuse 2026 until this file is committed. 2026 is read **once**, by `final.py 2026`. Nothing is changed after it.

**What is frozen.** The code in this commit. Everything is fitted on 2015 to 2024. What goes in was chosen by the rule in
`sweep.py` and `step.py`: better on 2018 to 2024 together, in more than half of those seasons, and on 2025, with a 95% range above
zero, tested beside everything already in.

**What is tested.** 2026, weeks 1 to 15, Half PPR.

| Mark | What is compared | It passes if |
|---|---|---|
| **1. Start** | Usual points, line, role and own EPA (about what the site has), against the same plus teammates out and back, age, draft pick and points the opponent allows his position | RMSE at least 0.25% smaller, its 95% range above zero, **and** more pairs of players within 2 usual points in the right order |
| **2a. Pick up: role** | Points, against points and role, for players on under half of Sleeper teams before that week's games, weeks 2 to 12 | RMSE range above zero, **and** the top five a week score at least 0.4 a week more than last week's five top scorers |
| **2b. Pick up: the rest** | Role, against role plus teammates (as known on Tuesday), age and draft pick | RMSE range above zero |
| **3a. Trade: role** | Points so far, usual points and last season's, against the same plus role, for the rest of the season | RMSE at least 1% smaller, range above zero |
| **3b. Trade: touchdown luck** | That, plus touchdowns over expected | RMSE range above zero |
| **3c. Buy low** | Receivers with the same points so far: the unlucky half less the lucky half | At least +0.5 a game |
| **4a. Risk: role** | Odds of under 5 points at 8 to 16 usual: usual points and line, against the same plus role | Brier at least 1% smaller, range above zero, and no fifth of players more than 6 points off what was said |
| **4b. Risk: the rest** | That, plus teammates out and back and first downs a play | Brier range above zero |

**What I expect.** The same code run on 2025, which was used to choose, misses 2b, 3a and 3b. One season is too short to prove
small gains there. The marks were left where they are, because a gain that can't be seen in a season isn't worth much on a page.

**Nothing is tested on 2026 for the fantasy playoffs**: no metric passed, and weeks 16 and 17 aren't finished.

**2026 is not perfectly fresh.** The line, role and EPA were read on 2026 by the week signals tests (December 24 and 25), and
that is why role is in the baseline of mark 1. Teammates out, age, draft pick, pickups, trades and bust odds have not been.
