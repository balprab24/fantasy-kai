import type { IconName } from "@/components/ui/Icon";

/**
 * One definition of the navigation, read by the top nav and the phone's tab bar
 * alike, so the two cannot drift.
 */
export interface NavItem {
  label: string;
  href: string;
  icon: IconName;
  /** What a phone calls it, on More, where there is room for all of it. */
  name?: string;
  /** Its page has "More" at the top of a phone's screen in place of the brand, as the design draws it. */
  back?: true;
}

/**
 * What exists, and only what exists (owner decision 2026-11-30, repeated for the new look on
 * 2026-12-24): a page joins this list in the change that ships it. The order is DESIGN.md's, which
 * puts Waivers and the rest between Games and Rankings when they arrive. My Teams and Scoring stay
 * in the nav (owner decision 2026-12-24).
 *
 * No "Home": `/` is the landing page, which a member is sent straight past.
 */
export const PRIMARY_NAV: NavItem[] = [
  { label: "This week", href: "/week", icon: "week" },
  { label: "Injuries", href: "/injuries", icon: "injuries" },
  { label: "Games", href: "/games", icon: "games" },
  { label: "Kickers, defenses", name: "Kickers and defenses", href: "/streamers", icon: "streamers", back: true },
  { label: "Rankings", href: "/rankings", icon: "rankings" },
  { label: "My Teams", href: "/teams", icon: "teams" },
  { label: "Scoring", href: "/profiles", icon: "scoring" },
];

/**
 * A phone shows five at most, and there are seven: what a member opens on a Sunday, then "More". The
 * design gives the fourth tab to Waivers; Rankings holds it until that page ships. The header does the
 * same on a tablet, which has no room for seven either.
 */
const ON_THE_BAR = ["/week", "/injuries", "/games", "/rankings"];
export const onTheBar = (item: NavItem) => ON_THE_BAR.includes(item.href);
export const MORE: NavItem = { label: "More", href: "/more", icon: "more" };
export const TAB_NAV: NavItem[] = [...PRIMARY_NAV.filter(onTheBar), MORE];

const ABOUT: Record<string, string> = {
  "/streamers": "Who to pick up this week, and why",
  "/teams": "Your leagues, and where each one is short",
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
