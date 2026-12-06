import type { IconName } from "@/components/ui/Icon";

/**
 * One definition of the navigation, read by the top bar and the mobile menu
 * alike, so the two cannot drift.
 */
export interface NavItem {
  label: string;
  href: string;
  icon: IconName;
}

/**
 * What exists, and only what exists: an unbuilt section is not listed, not even
 * as disabled text (owner decision 2026-11-30, docs/frontend-rescope.md). No
 * "Home": `/` is the landing page, which a member is sent straight past, so a
 * Home item would be a link that bounces. The board is where the product
 * starts, and the wordmark goes there too.
 */
export const PRIMARY_NAV: NavItem[] = [
  { label: "Rankings", href: "/rankings", icon: "rankings" },
  { label: "This Week", href: "/week", icon: "week" },
  { label: "My Teams", href: "/teams", icon: "teams" },
  { label: "Scoring", href: "/profiles", icon: "scoring" },
];

/** `/` would otherwise match every path. */
export function isActive(href: string, pathname: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
