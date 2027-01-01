# Product

<!-- impeccable:product-schema 1 -->

A design-facing digest of product truth, written for design work (Impeccable reads it before any
visual change). It owns no facts: scope and decisions live in
[`docs/north-star.md`](docs/north-star.md), engineering rationale in
[`docs/fantasy-platform-handoff.md`](docs/fantasy-platform-handoff.md). Where this file and those
disagree, they win and this file is what gets fixed.

## Platform

web

## Users

People who play fantasy football and want a ranking that is right for *their* league: managers
checking a board and a player's week-by-week record during the NFL season, most often in the
evening and on the weekend, on a laptop or a phone. An account is an email and a password; the whole
product sits behind one (north-star §2).

## Product Purpose

A free fantasy football tool that tells you why, not just what, and computes it for your league
rather than a generic 12-team PPR (north-star §1). Today that means: every player's box scores since
2020, scored against any ruleset (presets or your own), refreshed every morning of the season, shown
as a tiered rankings board and a per-player workspace. Success is a manager trusting the board
enough to act on it, because every number can be traced to the stat lines that produced it.

## Positioning

- **Store raw stat lines, never fantasy points; compute points on demand against a ruleset.** One
  season has several correct answers and the ruleset decides which, so switching scoring re-orders
  the board rather than filtering it (docs/architecture.md, "The one idea").
- **Explained, not asserted.** Every ranked number carries its parts (north-star §1 claim 2).
- **No expert rankings, ever.** Consensus means the market: real drafts, real rosters, real lines
  (north-star §4).
- **Free with no tier.** No paywall, no ads, no sportsbook links, no affiliate (north-star §1).

## Operating Context

- Data: nflverse's open data (CC BY 4.0), pulled every morning at 06:00 ET; attribution is required
  wherever the data appears, which is why every page carries the footer.
- Scoring presets are shown as 0 PPR, Half PPR, PPR and TE Premium; members can build their own.
- A board is tiered by natural breaks over its top 60; positional ranks and a per-game quality band
  (against a 12-team league's starters) are derived in the browser from the rows the API returns.
- Fantasy leagues score the regular season only; the game log still lists playoff games.

## Capabilities and Constraints

- Live: Rankings (this week's projections under the member's ruleset, with kickers and defenses, and any
  season's totals), Games (each team's expected
  points, the line and the forecast, on a map), Injuries, Kickers and defenses, player workspace (weekly chart, game
  log, career), scoring ruleset builder, landing page, My Teams (Sleeper league import, with team needs from rest-of-season projections).
- Built and not live: ESPN league import, by link for a public league and from a saved file for a private
  one. It never asks for an ESPN password or cookie. And the league pages: every team ranked by the points its
  best lineup should score, the week's matchup, the member's best lineup with up to three things to do next,
  and waivers, where a move can be tried before it is made.
- Not built, and never presented as working: Yahoo league import, live scoring, a chance of winning, trades, market consensus, draft tools, a player index, the iPhone app.
- Every page renders per request under a nonce-based CSP: images and fonts only from the site itself,
  no third-party script.
- v1 scores and ranks QB, RB, WR and TE only; every position is stored.

## Brand Commitments

- Name `fantasy-kai`; the call to action is "Join the Kai".
- **Points are light** ([`DESIGN.md`](DESIGN.md), since 2026-12-24): more points, more light. It
  owns every colour, size and piece; what follows is only what a brand question needs.
- The logo is five lamps in a row, brightest in the middle, warm to cool, beside the name in Mona Sans.
- `lit`, a warm pale gold, means points gained and the one thing to do. Green, amber and red mean how good a
  figure is, only in a stat box, and always with the figure (since 2026-12-27).
- Position colours are semantic data colours (RB orange, QB pale gold, TE lilac, WR blue), never
  decoration and never a status.
- Dark, light, or whichever the computer is on: one choice for every page, the sign-in pages too, and dark until
  somebody chooses (since 2026-12-27). The landing is always dark, and so is the picture a shared link shows. A
  night picture stays night on a light page. Lists are rows with one line between them, and a page has one panel at
  most. The landing is the product's front room.
- Identity, in this order: premium fantasy analytics, sports broadcast / data terminal, subtle anime
  energy. The anime influence stays subtle enough that someone unfamiliar with anime still reads the
  product as a sports product; no copyrighted characters.
- No player photos and no team logos, anywhere (owner decision 2026-12-24, north-star §10). It
  replaces 2026-10-20's, which kept ESPN's inside the member area. A stadium's photo is allowed, from our own
  files and with its author and licence under it, and so is a team's own colour.
- Owner decisions of 2026-09-29: the landing hero stays free of any real player's likeness (now true
  of the whole product); the hero headline is "Every story has a number."
  (2026-12-24; it was "Ranked by your rules."). That day's navigation -- a top bar with one "Coming" entry for everything
  unbuilt -- is superseded: since 2026-11-30 no unbuilt section is shown in the product at all
  (docs/frontend-rescope.md).

## Evidence on Hand

- Real captured API rows for the landing page, in `frontend/src/components/landing/heroData.ts`:
  one week's games with their lines and forecasts, and the top 60 of the season under Half PPR.
  Written by `frontend/scripts/capture-landing.mjs`, which lists every request; the page says which
  week and which day it is from.
- No licensed player photography, no testimonials, no customer logos, no usage numbers. None may be
  invented, and no metric the product does not compute may be shown.

## Product Principles

1. The ruleset is the argument: any screen that shows a number should make it obvious which rules
   produced it, and switching rules should visibly move things.
2. Show the parts. A number with its derivation beats a bigger number.
3. Never claim what the product cannot do yet. Inside the product an unbuilt thing is not shown at
   all, not even disabled (2026-11-30); the landing may name what is next, saying it is not built.
4. Dense where people work, expressive where people decide: the board is a tool, the landing page
   is a pitch.

## Accessibility & Inclusion

WCAG 2.1 AA as the floor: text contrast measured (not estimated) against every surface it sits on,
3:1 for control boundaries, colour and light never the only cue (a position is always in letters, a beam
or a lamp has its figure beside it, movement carries arrows and numbers), full keyboard use including the chart, and `prefers-reduced-motion`
honoured.
