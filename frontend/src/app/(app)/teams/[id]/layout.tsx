import { LeagueShell } from "@/components/leagues/LeagueShell";

/** One league: the frame its four views share. */
export default async function LeagueLayout({ params, children }: { params: Promise<{ id: string }>; children: React.ReactNode }) {
  // Its own `params` and not useParams(): with a player open over this page the address is his (docs/development.md).
  const { id } = await params;
  // An address with something else in it is a league nobody has.
  const league = /^\d+$/.test(id) ? Number(id) : 0;
  // Keyed, so what was open or pressed in one league is not carried into another.
  return (
    <LeagueShell key={id} id={league}>
      {children}
    </LeagueShell>
  );
}
