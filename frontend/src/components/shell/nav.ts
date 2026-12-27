/**
 * One definition of the navigation, read by the top nav and the phone's tab bar
 * alike, so the two cannot drift.
 */
export interface NavItem {
  label: string;
  href: string;
  /** What More calls it, where there is room for all of it. */
  name?: string;
  /** Its page has "More" at the top of a phone's screen in place of the brand. */
  back?: true;
}

/**
 * What exists, and only what exists (owner decision 2026-11-30, repeated for the new look on
 * 2026-12-24): a page joins this list in the change that ships it. The order is the signed-in design's of
 * 2026-12-27, which puts Waivers and Trades after Rankings when they arrive. This week is what Rankings opens on,
 * so it has no link of its own. Scoring stays in the nav (owner decision 2026-12-24).
 *
 * No "Home": `/` is the landing page, which a member is sent straight past.
 */
export const PRIMARY_NAV: NavItem[] = [
  { label: "My Teams", href: "/teams" },
  { label: "Rankings", href: "/rankings" },
  { label: "Games", href: "/games" },
  { label: "Injuries", href: "/injuries" },
  { label: "Kickers, defenses", name: "Kickers and defenses", href: "/streamers", back: true },
  { label: "Scoring", href: "/profiles", back: true },
];

/** A phone's bar has room for five, the last of them "More". A header narrower than a laptop's holds the same. */
const ON_THE_BAR = ["/teams", "/rankings", "/games", "/injuries"];
export const onTheBar = (item: NavItem) => ON_THE_BAR.includes(item.href);
export const MORE: NavItem = { label: "More", href: "/more" };
export const TAB_NAV: NavItem[] = [...PRIMARY_NAV.filter(onTheBar), MORE];

const ABOUT: Record<string, string> = {
  "/streamers": "Who to pick up this week, and why",
  "/profiles": "Score by your league’s own rules",
};
/** The rest, as the More page lists them. */
export const MORE_NAV = PRIMARY_NAV.filter((item) => !onTheBar(item)).map((item) => ({ ...item, label: item.name ?? item.label, about: ABOUT[item.href] }));

/** `/` would otherwise match every path. */
export function isActive(href: string, pathname: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

/** What a nav link says of itself on this page: that it is the page, that it leads to it, or nothing. */
export function currentOf(item: NavItem, pathname: string): "page" | "true" | undefined {
  if (isActive(item.href, pathname)) return "page";
  return item === MORE && MORE_NAV.some(({ href }) => isActive(href, pathname)) ? "true" : undefined;
}
