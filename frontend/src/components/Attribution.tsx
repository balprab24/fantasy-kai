import Link from "next/link";
import type { ReactNode } from "react";
import { LINK_QUIET } from "./ui/buttons";

/** A sentence's own links, 24px tall to a mouse: the padding is over and under the words, and moves nothing. */
const LINK = `lap:py-1 ${LINK_QUIET}`;
const To = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} className={LINK}>
    {children}
  </a>
);

/**
 * Who the data is from. Owed since Phase 0, and not optional: nflverse ships under CC BY 4.0, which requires attribution,
 * and Fantasy Football Calculator asks for the same. ffopportunity's CC BY-SA 4.0 also asks that what is made from its
 * data carries the same license, so its line says that.
 *
 * The one copy of the words. The public pages have all of them in their footer (`Attribution`), and every signed-in page
 * ends with one link to `/sources`, which has them a line each (`SourcesLink`; owner, 2026-12-31). CC BY 4.0 §3(a)(2) takes
 * a link to a page with the credits, so that link is on every page and is never hidden or cut off.
 */
export const CREDITS: readonly { name: string; say: ReactNode }[] = [
  {
    name: "Stats, injuries and lines",
    say: (
      <>
        Stats, injuries and lines from <To href="https://github.com/nflverse/nflverse-data">nflverse</To>, used under{" "}
        <To href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</To>.
      </>
    ),
  },
  {
    name: "Expected points",
    say: (
      <>
        Expected points from <To href="https://github.com/ffverse/ffopportunity">ffopportunity</To> by ffverse, used under{" "}
        <To href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</To>. Our projections are partly made from them, and that
        part carries the same license.
      </>
    ),
  },
  { name: "Weather", say: <>Forecasts from the <To href="https://www.weather.gov/">National Weather Service</To>.</> },
  {
    name: "The map",
    say: (
      <>
        Map from <To href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Mapzen terrain tiles</To> and the Census Bureau.
      </>
    ),
  },
  { name: "Player identifiers", say: <>Player identifiers from <To href="https://docs.sleeper.com/">Sleeper</To>.</> },
  { name: "Draft position", say: <>Draft position from <To href="https://fantasyfootballcalculator.com/">Fantasy Football Calculator</To>.</> },
  { name: "The NFL", say: "Not affiliated with or endorsed by the NFL." },
  {
    name: "Expert rankings",
    say: "No expert rankings are used anywhere: consensus here means the market, which is real drafts, real roster rates and real lines.",
  },
];

/** All of it, at the foot of the landing page and the sign-in pages. A form has its own link to /privacy, beside it. */
export function Attribution({ width = "page-width", privacy = false }: { width?: "page-width" | "auth-width"; privacy?: boolean }) {
  return (
    <footer className="pt-9 pb-7 text-[13.5px] leading-5 text-mute min-[48rem]:pt-14 min-[48rem]:pb-10 min-[48rem]:text-[14.5px] min-[48rem]:leading-[22px]">
      <div className={width}>
        <p className="max-w-[66em]">
          {CREDITS.map(({ name, say }, i) => (
            <span key={name}>
              {i > 0 && " "}
              {say}
            </span>
          ))}
        </p>
        {privacy && (
          <Link href="/privacy" prefetch={false} className={`mt-2 inline-flex min-h-11 items-center ${LINK_QUIET}`}>
            Privacy
          </Link>
        )}
      </div>
    </footer>
  );
}

const EndLink = ({ href, children }: { href: string; children: string }) => (
  <Link
    href={href}
    prefetch={false}
    className="inline-flex min-h-11 items-center text-[14px] text-mute hover:text-lit hover:transition-colors lap:min-h-6 lap:text-fine"
  >
    {children}
  </Link>
);
const SourcesLink = () => <EndLink href="/sources">Data sources</EndLink>;

/**
 * The end of a signed-in page. On a laptop a list page is one screen that doesn't scroll, so there the link is at the end
 * of what does (`ListSources`), and the footer goes only while something on the page is marked as having it. The mark says
 * from which width: md for a list, and `wide` for Games, which is one screen only with its panel beside the map.
 */
export function SourcesFooter() {
  return (
    <footer className="pt-6 pb-4 md:in-[body:has([data-sources=md])]:hidden lap:pt-9 lap:pb-5 wide:in-[body:has([data-sources=wide])]:hidden">
      <div className="page-width">
        <SourcesLink />
      </div>
    </footer>
  );
}

/** What /sources ends with in its place. */
export function PrivacyFooter() {
  return (
    <footer className="pt-6 pb-4 lap:pt-9 lap:pb-5">
      <div className="page-width">
        <EndLink href="/privacy">Privacy</EndLink>
      </div>
    </footer>
  );
}

/** The same link at the end of a list or a panel, from the width where that is what scrolls. */
export function ListSources({ from = "md" }: { from?: "md" | "wide" }) {
  return (
    <div data-sources={from} className={from === "md" ? "max-md:hidden" : "max-wide:hidden"}>
      <SourcesLink />
    </div>
  );
}
