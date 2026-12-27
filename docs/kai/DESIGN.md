# Design

Fantasy Kai turns what changed this week into points. **Points are light.** More points, more light. A player who isn't playing is dark.

Pictures of every page: `docs/kai/design/`. Exact CSS: `docs/kai/design/source/`. When this file and a picture disagree, this file wins.

## Color

| Token | Hex | Use |
|---|---|---|
| night | `#0f1714` | Page |
| board | `#151f1b` | Selected row, detail panel, tab bar |
| raise | `#1d2924` | Chosen cell inside a panel |
| line | `#22302a` | Row lines |
| edge | `#697b70` | Button borders |
| text | `#e6e0d2` | Text |
| soft | `#b7bfb3` | Second line |
| mute | `#8d998f` | Labels, 4.5 to 1 at least |
| lit | `#ffe2b4` | Light: points gained, primary button (text on it `#1b1509`) |
| hot | `#fff3dd` | The part of a beam gained this week |
| RB, QB, TE, WR | `#ff8f3d` `#ffe0a3` `#d9c6ff` `#5caeff` | A position, never a status |

- No red or green. A gain is lit. A loss is soft, with a minus sign.
- Set `color-scheme: dark`. A page averages under 10% brightness.

## Type

Mona Sans variable, self-hosted. `kai-zero.woff2` goes first in the stack: it's a plain zero.

| Role | Size | Width | Weight |
|---|---|---|---|
| Hero | 70 to 108px, line height .98 | 125% | 560 |
| Page title | 46 to 68px, 38 on phones | 125% | 560 |
| Section | 40 to 60px, 33 on phones | 125% | 560 |
| Row title | 21px | 118% | 600 |
| Name in a list | 17px | 100% | 580 |
| Body | 16 to 18px, line height 1.5 | 100% | 420 |
| Small | 14 to 15px, never under 12 | 100% | 420 |

Big type is tracked in by 2.2 to 3.5%. Numbers are tabular.

## Layout

- Content is 1312px wide at 1440 and grows to 1800. Margins are 64px, 20 on phones.
- Lists are rows with one line between them, 48 to 78px tall. No cards around rows. One panel per page at most.
- Desktop nav: This week, Injuries, Games, Kickers and defenses, Waivers, Trades, Rookies, Rankings, My Teams, Scoring. Phone tabs: This week, Injuries, Waivers, Games, More. A page joins the day it ships. While there are five or fewer, the phone shows them all and needs no More.
- Anything you tap is at least 44px tall on phones.

## Pieces

- **Beam.** A bar from zero. Position color fades in from the left. Points gained this week are `hot`. Points lost are an empty dashed end.
- **Practice lamp.** Full is lit, limited is half lit, none is a ring, today is a dashed ring, later days are dark.
- **Odds fork.** Three cells for full, limited and none, each with a chance to play. The current one sits on `raise`.
- **Week lamps.** One lamp a week. Brighter and bigger for more points, a ring when he didn't play, a speck for the bye.
- **Stat tile.** A figure in the player's tables, in four bands from brightest to darkest: `lit` over `night` at 25%, 14% and 6%, then `board`. The figure is always printed.
- **Bulb.** A real bulb photo with a lit layer on top at `(chance)^1.7`. For the one chance that matters on the page, never as decoration.
- **Map.** Stadiums lit by how many points are expected there. Landing and Games only.
- **Change list.** Usual, each reason with its sign, total. The reasons always add up to the total.

Rings are drawn with a radial gradient. Firefox drops inset shadows that thin.

## Motion

- 350ms or less, and only in answer to the person. Nothing moves on load or on scroll.
- Turn it all off for `prefers-reduced-motion`.

## Words

- The headline is the answer: "Pick up the Saints. Keep your kicker." Never the name of the page.
- Plain words and short sentences. A missed practice is "None", not "DNP" or "Out": "Out" is a player ruled out of the game. "Should score 15", not "implied total 14.75".
- Every number has a reason beside it. If nothing changed, say "Nothing new".
- Say how sure we are: "17%, as it stands", "from 95 cases like his".
- Weather gets a mention at 60% rain or 15 mph wind. Otherwise it stays quiet.
- Expected team scores are whole numbers. Player points have one decimal.

## Don't

- No player photos, team logos or outside scripts and fonts.
- No feature on the landing page before it's live. No number we can't trace.
- No "most accurate". No "lock", "must-start" or "guaranteed".
- No other person's words, posts or rankings. Link to them.
