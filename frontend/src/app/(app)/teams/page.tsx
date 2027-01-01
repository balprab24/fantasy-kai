"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Leagues } from "@/components/leagues/Leagues";
import { ListSkeleton } from "@/components/ui/ListTable";
import { PageBar } from "@/components/ui/PageBar";
import { LIST_PAGE } from "@/components/ui/SidePanel";
import { lastLeague, leagueToOpen } from "@/lib/lastLeague";
import { useLeagues } from "@/lib/queries";

/** My Teams opens on the league last open, or on bringing one in for a member who has none. */
export default function TeamsPage() {
  const router = useRouter();
  const leagues = useLeagues(true);
  const some = (leagues.data?.length ?? 0) > 0;

  useEffect(() => {
    const open = leagueToOpen(leagues.data ?? [], lastLeague());
    // In place of this address, so Back doesn't come here and be sent on again.
    if (open !== null) router.replace(`/teams/${open}`);
  }, [leagues.data, router]);

  if (!leagues.isPending && !some) return <Leagues />;
  return (
    <div className={LIST_PAGE}>
      <PageBar title="My Teams">
        <span className="h-11" />
      </PageBar>
      <ListSkeleton />
    </div>
  );
}
