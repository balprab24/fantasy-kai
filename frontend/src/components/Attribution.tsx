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
 * Until 2026-12-24 it also said where photos and logos loaded from. The product shows neither now.
 */
export function Attribution({ width = "page-width" }: { width?: "page-width" | "auth-width" }) {
  return (
    <footer className="pt-9 pb-7 text-[13.5px] leading-5 text-mute md:pt-14 md:pb-10 md:text-[14.5px] md:leading-[22px]">
      <div className={width}>
        <p className="max-w-[66em]">
        Stats, injuries and lines from{" "}
        <a href="https://github.com/nflverse/nflverse-data" className={LINK_QUIET}>
          nflverse
        </a>
        , used under{" "}
        <a href="https://creativecommons.org/licenses/by/4.0/" className={LINK_QUIET}>
          CC BY 4.0
        </a>
        . Expected points from{" "}
        <a href="https://github.com/ffverse/ffopportunity" className={LINK_QUIET}>
          ffopportunity
        </a>{" "}
        by ffverse, used under{" "}
        <a href="https://creativecommons.org/licenses/by-sa/4.0/" className={LINK_QUIET}>
          CC BY-SA 4.0
        </a>
        . Our projections are partly made from them, and that part carries the same license. Forecasts from the{" "}
        <a href="https://www.weather.gov/" className={LINK_QUIET}>
          National Weather Service
        </a>
        . Map from{" "}
        <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" className={LINK_QUIET}>
          Mapzen terrain tiles
        </a>{" "}
        and the Census Bureau. Player identifiers from{" "}
        <a href="https://docs.sleeper.com/" className={LINK_QUIET}>
          Sleeper
        </a>
        . Draft position from{" "}
        <a href="https://fantasyfootballcalculator.com/" className={LINK_QUIET}>
          Fantasy Football Calculator
        </a>
        . Not affiliated with or endorsed by the NFL. No expert rankings are used anywhere: consensus here means
        the market, which is real drafts, real roster rates and real lines.
      </p>
      </div>
    </footer>
  );
}
