import { redirect } from "next/navigation";

/**
 * This week was a page of its own. It is what Rankings opens on now, so an old link or bookmark goes there, with
 * the ruleset it named.
 */
export default async function WeekPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { profileId } = await searchParams;
  redirect(typeof profileId === "string" && /^[1-9]\d{0,9}$/.test(profileId) ? `/rankings?profileId=${profileId}` : "/rankings");
}
