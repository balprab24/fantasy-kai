import { LINK_QUIET } from "./ui/buttons";

/**
 * Owed since Phase 0, and not optional: nflverse ships under CC BY 4.0, which
 * requires attribution wherever the data is shown, and Fantasy Football
 * Calculator asks for the same. ffopportunity's CC BY-SA 4.0 also asks that
 * what is made from its data carries the same license, so its line says that.
 * This is the licence being honoured, not a courtesy -- which is why every
 * route-group layout carries it, the product's (via AppShell), the landing
 * page's and the sign-in pages', rather than any one page.
 *
 * On a laptop a list page is one screen that doesn't scroll, so there they are at the end of what does
 * (`ListCredits`), and the footer goes only while something on the page is marked as carrying them. The mark says from
 * which width: md for a list, and `wide` for Games, which is one screen only with its panel beside the map.
 *
 * Until 2026-12-24 it also said where photos and logos loaded from. The product shows neither now.
 */
function Credits() {
  return (
    <p className="max-w-[66em]">
      Stats, injuries and lines from{" "}
      <a href="https://github.com/nflverse/nflverse-data" className={LINK}>
        nflverse
      </a>
      , used under{" "}
      <a href="https://creativecommons.org/licenses/by/4.0/" className={LINK}>
        CC BY 4.0
      </a>
      . Expected points from{" "}
      <a href="https://github.com/ffverse/ffopportunity" className={LINK}>
        ffopportunity
      </a>{" "}
      by ffverse, used under{" "}
      <a href="https://creativecommons.org/licenses/by-sa/4.0/" className={LINK}>
        CC BY-SA 4.0
      </a>
      . Our projections are partly made from them, and that part carries the same license. Forecasts from the{" "}
      <a href="https://www.weather.gov/" className={LINK}>
        National Weather Service
      </a>
      . Map from{" "}
      <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" className={LINK}>
        Mapzen terrain tiles
      </a>{" "}
      and the Census Bureau. Player identifiers from{" "}
      <a href="https://docs.sleeper.com/" className={LINK}>
        Sleeper
      </a>
      . Draft position from{" "}
      <a href="https://fantasyfootballcalculator.com/" className={LINK}>
        Fantasy Football Calculator
      </a>
      . Not affiliated with or endorsed by the NFL. No expert rankings are used anywhere: consensus here means
      the market, which is real drafts, real roster rates and real lines.
    </p>
  );
}

/** A sentence's own links, 24px tall to a mouse: the padding is over and under the words, and moves nothing. */
const LINK = `lap:py-[3.5px] ${LINK_QUIET}`;

const LOOK = "text-[13.5px] leading-5 text-mute min-[48rem]:text-[14.5px] min-[48rem]:leading-[22px] lap:text-fine lap:leading-[1.45]";

export function Attribution({ width = "page-width" }: { width?: "page-width" | "auth-width" }) {
  return (
    <footer className={`pt-9 pb-7 md:in-[body:has([data-list-credits=md])]:hidden min-[48rem]:pt-14 min-[48rem]:pb-10 lap:pt-8 lap:pb-5 wide:in-[body:has([data-list-credits=wide])]:hidden ${LOOK}`}>
      <div className={width}>
        <Credits />
      </div>
    </footer>
  );
}

/** The same credits at the end of a list or a panel, from the width where that is what scrolls. */
export function ListCredits({ from = "md" }: { from?: "md" | "wide" }) {
  return (
    <div data-list-credits={from} className={`mt-5 lap:mt-3 ${from === "md" ? "max-md:hidden" : "max-wide:hidden"} ${LOOK}`}>
      <Credits />
    </div>
  );
}
