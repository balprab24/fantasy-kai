import type { Metadata } from "next";
import Link from "next/link";
import { EmailStart } from "@/components/landing/EmailStart";
import { FOLLOWED, RECEIPT_GAME } from "@/components/landing/heroData";
import { PlayerShowcase } from "@/components/landing/PlayerShowcase";
import { Receipt } from "@/components/landing/Receipt";
import { RuleMixer } from "@/components/landing/RuleMixer";
import { RulesSheet } from "@/components/landing/RulesSheet";
import { BUTTON_JOIN } from "@/components/ui/buttons";
import { formatPoints } from "@/lib/board";
import { CLOSING_ID, HERO_JOIN_ID } from "@/lib/landing";
import { teamNickname } from "@/lib/teams";

export const metadata: Metadata = {
  title: "Fantasy Kai",
  description:
    "Fantasy football rankings and player pages, scored by your league's exact settings: PPR, half PPR, 0 PPR or your own. Free, with no ads.",
};

const WORDS = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen", "Twenty"];
/** A small count as a word for a headline; a larger one as digits. */
const word = (n: number) => WORDS[n] ?? String(n);

/** Every section after the first: a line, and the room around it. */
const SECTION = "scroll-mt-[76px] border-t border-line";
const ROOM = "page-width py-16 md:py-24 lg:py-28";
const LEAD = "text-[17px] leading-[26px] text-pretty text-soft";
const NOTE = "type-small text-mute";

/**
 * The front door, for people deciding whether to join. The product is behind
 * an account, so this page shows it rather than serving it, and every figure
 * on it is a capture from the real API (`heroData.ts`, written by
 * `scripts/capture-landing.mjs`, which lists the requests).
 *
 * One argument, told four ways, each with its own composition:
 *   - the hero: your league's rules rewrite the rankings -- the season's real
 *     board with two settings as dials;
 *   - the receipt: why -- one real game, stat by stat, priced three ways;
 *   - the player: what a member opens -- one season, week by week and under
 *     every ruleset;
 *   - your league, everywhere: build it once and every page follows; then the
 *     ask.
 *
 * Same dark ground as the product: the landing is the product's front room,
 * not a different building. Its own rebuild, with the map, is a later step
 * (docs/kai/prompts.md, prompt 13); this is the page as it was in the new look.
 */
export default function Landing() {
  const g = RECEIPT_GAME;
  return (
    <>
      <section aria-labelledby="hero-title" className="page-width pt-6 pb-16 md:pt-12 md:pb-24">
        <h1 id="hero-title" className="type-hero">
          Ranked by your rules.
        </h1>
        <div className="mt-7 grid gap-x-[clamp(48px,6.5vw,104px)] gap-y-12 md:mt-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
          <div className="min-w-0">
            <p className={`max-w-[32em] ${LEAD}`}>
              Fantasy football rankings and player pages, scored by your league&rsquo;s exact settings. Change one
              rule and the whole board changes with it.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-3">
              <Link id={HERO_JOIN_ID} href="/register" className={`${BUTTON_JOIN} w-full sm:w-auto`}>
                Join the Kai
              </Link>
              <p className="text-soft">Free. No ads, no paywall.</p>
            </div>
            <p className={`mt-8 max-w-[34em] border-t border-line pt-5 ${NOTE}`}>
              Every NFL game since 2020, scored when you ask against the rules you choose, and refreshed every
              morning of the season.
            </p>
          </div>
          <div id="rankings" className="min-w-0 scroll-mt-[100px]">
            <RuleMixer />
          </div>
        </div>
      </section>

      {/* Mirrored against the hero: the working part on the left. */}
      <section id="scoring" aria-labelledby="scoring-title" className={SECTION}>
        <div className={`${ROOM} grid items-center gap-x-[clamp(48px,6.5vw,104px)] gap-y-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]`}>
          <div className="min-w-0 lg:order-2">
            <h2 id="scoring-title" className="type-section">
              <span className="block">{word(g.stats.rec)} catches.</span>
              <span className="block">Three answers.</span>
            </h2>
            <p className={`mt-5 max-w-[34em] ${LEAD}`}>
              In Week {g.week}
              {g.opponent && ` ${g.home ? "against" : "at"} the ${teamNickname(g.opponent)}`}, {FOLLOWED.name} caught{" "}
              {g.stats.rec} passes for {g.stats.rec_yd} yards. Under 0 PPR that game is worth{" "}
              <span className="font-semibold text-text">{formatPoints(g.points[0])}</span> points; under PPR,{" "}
              <span className="font-semibold text-text">{formatPoints(g.points[1])}</span>. Same game, same stats: one
              line of your league&rsquo;s settings decides.
            </p>
            <p className={`mt-5 max-w-[34em] ${NOTE}`}>
              No point is stored. Every one is worked out from the box score when you ask, so changing a rule
              re-prices every game at once.
            </p>
          </div>
          <div className="min-w-0 lg:order-1">
            <Receipt />
          </div>
        </div>
      </section>

      <section id="players" aria-labelledby="players-title" className={SECTION}>
        <div className={ROOM}>
          <h2 id="players-title" className="type-section">
            Every player. Every week.
          </h2>
          <p className={`mt-5 max-w-[44em] ${LEAD}`}>
            Open anyone on the board: his season under your scoring, every week charted, every game in the log,
            and the same stats under every ruleset you use, side by side.
          </p>
          <div className="mt-12 md:mt-16">
            <PlayerShowcase />
          </div>
        </div>
      </section>

      <section aria-labelledby="league-title" className={SECTION}>
        <div className={`${ROOM} grid items-center gap-x-[clamp(48px,6.5vw,104px)] gap-y-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]`}>
          <div className="min-w-0">
            <h2 id="league-title" className="type-section">
              <span className="block">Your league.</span>
              <span className="block">Everywhere.</span>
            </h2>
            <p className={`mt-5 max-w-[32em] ${LEAD}`}>
              Set the rates your league actually uses and save them once. The rankings, every player page and
              every game log are then scored by them, not by a generic 12-team PPR.
            </p>
            <p className={`mt-5 max-w-[32em] ${NOTE}`}>
              No expert picks go in, now or later. The numbers are the box scores and your rules.
            </p>
          </div>
          <div className="min-w-0">
            <RulesSheet />
          </div>
        </div>
      </section>

      {/* One last ask, at full width. */}
      <section id={CLOSING_ID} aria-labelledby="join-title" className={SECTION}>
        <div className={ROOM}>
          <h2 id="join-title" className="type-hero">
            Join the Kai.
          </h2>
          <p className={`mt-6 max-w-[36em] ${LEAD}`}>
            Free, and it stays that way: no ads, no paywall, nothing to upgrade to.
          </p>
          <div className="mt-9">
            <EmailStart />
          </div>
          {/* What is coming, as a footnote to the ask rather than a pitch of its own. */}
          <p className={`mt-10 max-w-[44em] ${NOTE}`}>
            Coming next: ESPN league import, start/sit and waivers, trades. None of it is built yet.
          </p>
        </div>
      </section>
    </>
  );
}
