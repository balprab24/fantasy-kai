import type { Metadata } from "next";
import Link from "next/link";
import { HERO_CAPTURED, HERO_GAMES } from "@/components/landing/heroData";
import { HeroMap } from "@/components/landing/HeroMap";
import { PracticeBulbs } from "@/components/landing/PracticeBulbs";
import { BUTTON_LANDING } from "@/components/ui/buttons";

export const metadata: Metadata = {
  title: "Fantasy Kai",
  description:
    "Every NFL game's betting line and forecast on one map, and every quarterback, back, receiver and tight end scored by your league's exact rules. Free, with no ads.",
};

/** "December 24" from the capture's `2026-12-24`: a day, so it is read and printed as UTC. */
const captured = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", timeZone: "UTC" }).format(new Date(HERO_CAPTURED));

/**
 * The front door, for people deciding whether to join. Every read needs an account, so the week on
 * the map is a capture of the real one (`heroData.ts`, written by `scripts/capture-landing.mjs`),
 * and the page says which week and which day.
 *
 * It claims only what a member can open today. The design's other sections (the moves, the
 * defenses, the rookies) arrive with the features they show (docs/kai/prompts.md).
 */
export default function Landing() {
  return (
    <div className="@container overflow-x-clip">
      <HeroMap week={HERO_GAMES} captured={captured}>
        <h1 id="hero-title" className="type-hero max-lg:text-[clamp(50px,9cqw,80px)] max-lg:leading-none lg:[text-wrap:wrap] lg:text-[min(clamp(70px,5.75cqw,108px),calc((var(--card)-var(--lm)-24px)/7.6))]">
          Every story has a number.
        </h1>
        <p className="mt-4 max-w-[35em] text-[17.5px] leading-[26px] text-soft lg:mt-[22px] lg:text-[19px] lg:leading-[29px]">
          The betting line, the rain, the wind. Fantasy Kai puts them on every game, and scores your players by your
          league&rsquo;s own rules.
        </p>
        <div className="mt-[22px] flex flex-wrap items-center gap-x-[22px] gap-y-3 lg:mt-[26px]">
          <Link href="/register" className={`${BUTTON_LANDING} max-sm:w-full`}>
            Join the Kai
          </Link>
          <p className="text-[15.5px] text-soft max-sm:w-full max-sm:text-center lg:text-[16px]">Free. No ads, no paywall.</p>
        </div>
      </HeroMap>

      <PracticeBulbs />

      {/* One last ask, over the same country seen from the ground. */}
      <section data-theme="dark" aria-labelledby="join-title" className="mt-20 flex bg-night flex-col lg:relative lg:mt-[110px] lg:block lg:aspect-[1920/1032] lg:max-h-[1100px] lg:w-full">
        <div aria-hidden className="relative h-[77cqw] overflow-hidden lg:absolute lg:inset-0 lg:h-auto">
          {/* eslint-disable-next-line @next/next/no-img-element -- our own file, already sized and compressed */}
          <img
            src="/map/low.webp"
            alt=""
            loading="lazy"
            className="absolute top-[-5cqw] left-[-38cqw] w-[154cqw] max-w-none lg:inset-0 lg:size-full lg:object-cover lg:object-[50%_100%]"
          />
          <div className="absolute inset-0 bg-[linear-gradient(transparent_70%,var(--night))] lg:bg-[linear-gradient(transparent_91%,var(--night))]" />
        </div>
        <div className="landing-width relative w-full pt-1.5 pb-4 lg:pt-[clamp(56px,6cqw,110px)]">
          <h2 id="join-title" className="type-section lg:max-w-[9.4em]">
            Know the game before kickoff.
          </h2>
          <p className="mt-3 text-[16.5px] leading-[25px] text-soft lg:mt-[18px] lg:text-[18px] lg:leading-7">
            An email and a password. Sleeper connects with just your username.
          </p>
          <Link href="/register" className={`mt-5 lg:mt-7 ${BUTTON_LANDING} max-sm:w-full`}>
            Join the Kai
          </Link>
        </div>
      </section>
    </div>
  );
}
