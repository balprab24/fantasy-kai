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
 * puts Injuries, Waivers and the rest between This week and Rankings when they arrive.
 * Five is the most a phone shows without a "More", and this is five. My Teams and
 * Scoring stay in the nav (owner decision 2026-12-24).
 *
 * No "Home": `/` is the landing page, which a member is sent straight past.
 */
export const PRIMARY_NAV: NavItem[] = [
  { label: "This week", href: "/week", icon: "week" },
  { label: "Games", href: "/games", icon: "games" },
  { label: "Rankings", href: "/rankings", icon: "rankings" },
  { label: "My Teams", href: "/teams", icon: "teams" },
  { label: "Scoring", href: "/profiles", icon: "scoring" },
];

/** `/` would otherwise match every path. */
export function isActive(href: string, pathname: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
