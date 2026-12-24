import type { IconName } from "@/components/ui/Icon";

/**
 * One definition of the navigation, read by the top nav and the phone's tab bar
 * alike, so the two cannot drift.
 */
export interface NavItem {
  label: string;
  href: string;
  icon: IconName;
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
  { label: "Rankings", href: "/rankings", icon: "rankings" },
  { label: "My Teams", href: "/teams", icon: "teams" },
  { label: "Scoring", href: "/profiles", icon: "scoring" },
];

/**
 * A phone shows five at most, and there are six: what a member opens on a Sunday, then "More". The
 * design gives the fourth tab to Waivers; Rankings holds it until that page ships.
 */
const ON_THE_BAR = 4;
export const MORE: NavItem = { label: "More", href: "/more", icon: "more" };
export const TAB_NAV: NavItem[] = [...PRIMARY_NAV.slice(0, ON_THE_BAR), MORE];

const ABOUT: Record<string, string> = {
  "/teams": "Your leagues, and where each one is short",
  "/profiles": "Score by your league’s own rules",
};
/** The rest, as the More page lists them. */
export const MORE_NAV = PRIMARY_NAV.slice(ON_THE_BAR).map((item) => ({ ...item, about: ABOUT[item.href] }));

/** `/` would otherwise match every path. */
export function isActive(href: string, pathname: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
