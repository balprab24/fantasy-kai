---
version: 2
slug: "frontend-src-app-site-page-tsx"
primary_target: "frontend/src/app/(site)/page.tsx"
related_targets: ["frontend/src/app/(site)/login/page.tsx","frontend/src/app/(site)/register/page.tsx","frontend/src/app/(site)/layout.tsx"]
---

# Surface brief: the public pages, on the product's own ground

Scope: `/` (Persuade), plus `/login` and `/register`, which share its frame. Since 2026-10-19 they
stand on the product's own ground; since 2026-12-24 that ground and everything on it is the root
`DESIGN.md`'s ("points are light"). The briefs this replaces are in git history.
Audience: fantasy managers deciding whether to join. Job: show that a game's line and forecast are
numbers you can read at a glance, on a real week, then ask. One action, "Join the Kai".
Constraints: no player photo and no team logo, here or in the product (owner, 2026-12-24); captured real data only
(`heroData.ts`, `scripts/capture-landing.mjs`), with its week and day said on the page; only live
features are claimed, so the design's bulbs, moves, defenses and rookies wait for theirs; CSP unchanged.
Themes (since 2026-12-27): the header has Dark, Light and Auto. In light, the hero map, the three bulbs and the
closing picture stay night, and the rest of the page is light. The sign-in form is on light ground beside the picture.

## Direction contract

THESIS: The country at night, a light for every game. The hero is the map with the headline on it and
a card that reads one game out; the page ends on the same country from the ground with the ask over it
(docs/kai/design/Landing-1440.webp). Refuses phone mockups, feature-card grids, social proof and stat
tiles.

OWN-WORLD: `night` (#0f1714) with rows and hairlines straight on it and one panel at most; beams and
lamps, brighter for more points; Mona Sans, its wide cut as the voice; `lit` only for points and the
one action in view.

MOTION: the ring travels to the stadium you pick, in 350ms. Nothing moves by itself, on load or on
scroll, and nothing at all under reduced motion.
