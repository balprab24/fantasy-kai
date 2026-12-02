# Frontend rescope (2026-11-30)

Goal for the rest of the 2026 season: on a phone on Sunday, a manager can see who to start under their league's scoring. Every frontend change is judged against that.

Order, one PR at a time, each merged before the next starts:
0. Cleanup: no unbuilt features in the nav, no hidden failures, a11y fixes.
1. Mobile row: one compact row for 390px (rank, player with pos·team, primary number, secondary number; everything else lives on the player page). The season board uses it below md. Core columns never need horizontal scroll.
2. This Week: a new top-level page /week ("This Week" in the nav), built on Slice 6.1's data layer and the step-1 row. Position tabs, client-side search, matchup plus kickoff plus lock, projected points. The typical-miss figure goes in the caption, with both figures in an info popover. Every API state is shown honestly.
3. Player panel: "Week N projection" at the top of the player page, visible without scrolling at 390, in both the overlay and the full page (Slice 6.2).

What this overrides in docs/projections-slice-6-plan.md: D6.6 flips to board-first, built as the /week page, and §5.3's fourth scope option is dropped in favor of a separate route. The 6.1 data layer and the honesty rules for states and error copy stand.

Dates: 1–3 merged by 12-07. Deploy after the first production job run on 12-08. Checkpoint on 12-15, per D6.6.

Parked: editing a saved ruleset (PUT /scoring-profiles/{id}), tiers on the week board, roster-level start/sit on My Teams, waivers/draft/trades.
