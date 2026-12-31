# Design

Fantasy Kai turns what changed this week into points. **Points are light.** More points, more light. A player who isn't playing is dark. How good a figure is, against what is normal, is the color of its box: green, amber or red.

Pictures of the pages from before 2026-12-27: `docs/kai/design/`, with their exact CSS in `docs/kai/design/source/`. Rankings, Games and Injuries were redrawn after them. When this file and a picture disagree, this file wins.

## Color

Dark, Light and Auto, for every page but the landing, which is always dark. The switch is in the header, and on the More page where the header has no room for it. Dark is what a new visitor gets. Auto follows the computer. The choice stays in the browser.

| Token | Dark | Light | Use |
|---|---|---|---|
| night | `#0f1714` | `#f2f5f2` | Page |
| board | `#151f1b` | `#ffffff` | Selected row, detail panel, tab bar |
| raise | `#1d2924` | `#e6ede8` | Chosen row, or a chosen cell inside a panel |
| line | `#22302a` | `#dde5df` | Row lines |
| edge | `#697b70` | `#78877e` | Button borders |
| text | `#e6e0d2` | `#14201a` | Text |
| soft | `#b7bfb3` | `#3d4b43` | Second line |
| mute | `#8d998f` | `#59675f` | Labels |
| lit | `#ffe2b4` | `#8a4b00` | Words and lines that are light: points gained, the page you are on |
| fill | `#ffe2b4` | `#ffc95c` | Grounds that are light: the primary button (text on it `#1b1509`), a lamp |
| hot | `#fff3dd` | `#e79a1e` | The part of a beam gained this week |
| figure | `#3b4d44` | `#c3cfc7` | The drawing of a hurt player |
| ache | `#ff9a42` | `#f07a1a` | The light where he is hurt, and nothing else |
| RB | `#ff8f3d` | `#ad4300` | A position, never a status |
| QB | `#ffe0a3` | `#7d5a00` | The same |
| TE | `#d9c6ff` | `#6a41c4` | The same |
| WR | `#5caeff` | `#0a5fc0` | The same |
| part-qb | `#ffd98a` | `#ffd98a` | A quarterback's part of a team bar. All four are the same in both themes |
| part-rb | `#ff9d57` | `#ff9d57` | The same, for running backs |
| part-wr | `#74baff` | `#74baff` | The same, for receivers |
| part-te | `#d3bdff` | `#d3bdff` | The same, for tight ends |
| on-part | `#14110a` | `#14110a` | Words on any of the four |

A stat box, its ground and then the figure on it:

| Box | Dark | Light | A game's points, in PPR | Chance to play |
|---|---|---|---|---|
| great, on-great | `#1f5b39` `#c9f5d6` | `#9fdcb4` `#0b3a1e` | 20 or more | 90% or more |
| good, on-good | `#27432f` `#aee0bd` | `#d3efdb` `#1a4a2d` | 14 or more | 60% or more |
| fair, on-fair | `#4d4120` `#f2dca4` | `#fbe6a9` `#574000` | 8 or more | 30% or more |
| poor, on-poor | `#4c2628` `#f3bdb8` | `#f8d0cb` `#7a1f18` | Under 8 | Under 30%, and Out |

- Green, amber and red are for stat boxes and nothing else. The figure is always in the box, so the color is never the only cue, and the page says once what the colors mean. An error is said in words, in `lit`.
- The points move with the scoring, by what the same games come to under it: 18, 12 and 7 in Half PPR, 15, 11 and 6 with nothing for a catch. The page prints the ones it used.
- A change is not graded. A gain is lit. A loss is soft, with a minus sign.
- Every text color is 4.5 to 1 or better on every ground it sits on, in both themes. Borders and the focus ring are 3 to 1.
- A night picture stays night on a light page: the map, a stadium and the bulb on a player's page hold the dark colors, and so does everything written on them.
- A team's own color is on its chip and over its stadium, the same in both themes. Letters on it are black or white, whichever reads better.
- In dark, a page averages under 10% brightness.

## Type

Mona Sans variable, self-hosted. `kai-zero.woff2` goes first in the stack: it's a plain zero.

| Role | Size | Width | Weight |
|---|---|---|---|
| Hero | 70 to 108px, line height .98 | 125% | 560 |
| Page title | 46 to 68px, 38 on phones | 125% | 560 |
| Section | 40 to 60px, 33 on phones | 125% | 560 |
| A list page's name | 26px | 118% | 620 |
| Row title | 21px | 118% | 600 |
| Name in a list | 17px | 100% | 580 |
| Body | 16 to 18px, line height 1.5 | 100% | 420 |
| Small | 14 to 15px, never under 12 | 100% | 420 |

Big type is tracked in by 2.2 to 3.5%. Numbers are tabular.

## On a laptop

The signed-in site is smaller from 761px wide, with a mouse or a trackpad. The public pages, phones and touch screens keep the sizes above. The sizes in this table are one list in `globals.css` ("Sizes on a laptop"), so changing one there changes it on every page.

| | Size |
|---|---|
| The page's name | 20px |
| A player's or a team's name, body text, a figure in a box | 14px |
| Labels, notes, buttons, column names | 13px |
| What comes after a name | 12.5px, and nothing is smaller |
| The figure a row is about | 15.5px |
| The figure a panel is about | 32px, 36 for a chance to play |
| Top bar | 46px |
| A player's row, a tier, a day | 42px |
| Column names | 38px |
| A row two players share, on Matchup | 54px |
| A team on League | 50px, with 10px to the next |
| A button, a field | 32px |
| A segment | 28px |
| A stat box, and a team's square | 28px, 26px |
| The panel beside a list | 330px, 360 on Games, 370 on My Teams |
| The sides of the page | 32px at 1710 wide, 24 at 1280 |
| A list from its panel | 24px at 1710 wide, 18 at 1280 |
| The sides of a panel or a dialog | 22px |

- A player is one line: his name, his rank or position, his team. So are the opponent and the kickoff. What doesn't fit ends in an ellipsis, and pointing at it says the rest. Matchup keeps two lines. In a window under 1280px, a list with a panel beside it has his position and team under his name, in a row no taller.
- What a column holds is said once, over the column, and not on every row. On Matchup and Roster a word stands beside a number only when it isn't a projection: scored, started, out, not counted. A screen reader hears "projected" too.
- A list's heading, its columns' names and the first thing in each row start at the same place.
- No headline is bigger than the page's name.
- Nothing you press is under 24px, and two side by side are 28px or more.
- Rankings shows at least 16 players at 1710 by 951 and 11 at 1280 by 720. At 1710 by 951 Waivers shows at least 16 free players, both lists counted, and League at least 8 teams with the member's own open. `tests/laptop.test.ts` measures all of this in a browser.

## Layout

- Content is 1312px wide at 1440 and grows to 1800. Margins are 64px, 20 on phones.
- A list page is one screen, up to 1880px wide: its controls in one row, the list, and a 372px panel about the chosen row (330 on a laptop). The list and the panel scroll inside it, and the page itself stays still, so "Data sources" is at the end of the list. Rankings and Injuries.
- Under 1180px the panel is a sheet over the whole screen, and pressing a row opens it. On phones the page scrolls instead of the list, with the top bar and the column names staying at the top, and a row keeps one figure. The rest is in the sheet.
- Games is one screen too: the map, a strip of every game under it, and a 420px panel about the open one, with "Data sources" at its end, or under the map on a laptop from 1500px. Under 1180px the panel comes after the strip and the page scrolls.
- Lists are rows with one line between them, 48 to 78px tall, and 42 on a laptop. No cards around rows. One panel per page at most.
- My Teams is a list page about one league, with four views in one row, each with its own address: League, Matchup, Roster, Waivers. A picker beside the name changes the league and keeps the view. League is rows that open where they are. The other three have a panel beside the list, 380px, and 440 from 1500 (370 on a laptop). Settings is a dialog.
- Nav: My Teams, Rankings, Trades, Games, Injuries, Kickers and defenses, Rookies, Scoring. Phone tabs: My Teams, Rankings, Games, Injuries, More. A page joins the day it ships. This week is part of Rankings, and Waivers is a view of My Teams.
- Anything you tap is at least 44px tall on phones, and on a touch screen of any width.
- No signed-in page explains itself under its list, at any width. What the numbers are, what the colors mean and when they came in is behind the info button in the page's bar. The page says only what a member could go wrong without, in one line, when it applies: players we couldn't match, a playoff round of two weeks, figures that are missing or old.
- Every signed-in page ends with one small link, "Data sources", to `/sources`. That page opens without signing in and names every source and license. The licenses ask for the link, so it is never hidden or cut off. The landing page, sign-in and sign-up have the credits themselves.
- `/privacy` opens without signing in too, and looks like `/sources`: a name on the left, plain words on the right. It is linked from the landing page, sign-in, sign-up, More and the end of `/sources`. It says only what the code does today, so a change to what we keep changes the page and its date.
- `/delete-account` opens without signing in as well, and is linked from `/privacy` and More. It lists what goes, asks for the password, and stays open to say that it's done. Signed out, it has a way to sign in and the address to write to.

## Pieces

- **Stat box.** One figure on its color. A game's points go by the table above. Snaps, targets and the rest go by quarters at his position, from three seasons of games. Kickers and defenses go by quarters of this week's list. A figure nobody judges gets a plain box: a player's usual points, games played, a quarterback's snaps. A missing one gets a dash and no box.
- **Tier.** Where the points drop most, up to five groups in the top 60: Blazing, Bright, Lit, Glowing, Dim. Each has a lamp, brightest first.
- **Team bar.** One bar a team on League: as long as the points a week its best lineup should score, against the best team's. Its parts are the four positions, and each says where the team ranks in the league at it. Kickers and defenses are the plain end of it. A part too narrow for its rank says its position only.
- **Rank box.** "RB8": a player's place at his position for the rest of the season, on the color of how many teams of twelve start somebody like him.
- **Try.** Puts a free player in the lineup beside the list and takes the drop out, with Undo for each. It says that nothing changes in the real league.
- **Team chip.** The team's letters on its own color, before a name. The team is always written out beside it.
- **Stadium photo.** The top of a panel: where he plays this week, under his team's color, with his name over it. All 30 stadiums have one. The photo's author and license are always under it. A game played anywhere else has no picture: the panel starts on plain ground.
- **Beam.** A bar from zero. Position color fades in from the left. Points gained this week are `hot`. Points lost are an empty dashed end.
- **Practice lamp.** Full is lit, limited is half lit, none is a ring, today is a dashed ring, later days are dark.
- **Practice bars.** A bar a day in a hurt player's panel: tall for full, half for limited, a sliver for none, with the word under it.
- **Body figure.** A plain figure with a light where he is hurt. The injury is always in words beside it. Both sides are lit unless the report says which. A rest day, or an injury that names no part of the body, is the figure alone.
- **Odds fork.** On a player's page. Three cells for full, limited and none, each with a chance to play. The current one sits on `raise`. The Injuries panel says the same with three stat boxes, his outlined.
- **Week lamps.** One lamp a week. Brighter and bigger for more points, a ring when he didn't play, a speck for the bye.
- **Bulb.** A real bulb photo with a lit layer on top at `(chance)^1.7`. On the landing and a hurt player's own page, for the one chance that matters there, never as decoration. On a light page it hangs on a small dark plate.
- **Map.** Stadiums lit by how many points are expected there. Landing and Games only. On Games the member picks what lights it: points, weather, who is hurt, stars (16 points or more) or their own team. A stadium the layer isn't about is nearly out. What it counts is written by the stadium, and one sentence under the map says what the lights mean. For weather that is the forecast temperature at an open-air stadium, on a light that is half on or less. Only rain or wind still to come lights one all the way.
- **Change list.** Usual, each reason with its sign, total. The reasons always add up to the total.

Rings are drawn with a radial gradient. Firefox drops inset shadows that thin.

## Motion

- 350ms or less, and only in answer to the person. Nothing moves on load or on scroll.
- "Play the week" on Games goes through the days, 1.5 seconds each, because it was pressed. It turns into Stop, and choosing anything stops it.
- Turn it all off for `prefers-reduced-motion`.

## Words

- The headline is the answer: "Pick up the Saints. Keep your kicker." Never the name of the page. A list page has its name instead, small, because there the answer is the list.
- Plain words and short sentences. A missed practice is "None", not "DNP" or "Out": "Out" is a player ruled out of the game. "Should score 15", not "implied total 14.75".
- Every number has a reason beside it. If nothing changed, say "Nothing new".
- Say how sure we are: "17%, as it stands", "from 95 cases like his".
- Weather gets a mention at 60% rain or 15 mph wind. Otherwise it stays quiet.
- Expected team scores are whole numbers. Player points have one decimal.

## Don't

- No player photos, team logos or outside scripts and fonts. Every picture is a file of our own.
- No feature on the landing page before it's live. No number we can't trace.
- No "most accurate". No "lock", "must-start" or "guaranteed".
- No other person's words, posts or rankings. Link to them.
