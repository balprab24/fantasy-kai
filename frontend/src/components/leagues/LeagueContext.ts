import { createContext, useContext } from "react";
import type { PointBands } from "@/lib/bands";
import type { League } from "@/lib/types";

/** What every view of a league needs of it, from the frame round them (`LeagueShell`). */
export interface LeagueHere {
  id: number;
  league: League;
  /** What a week's points are judged by under its scoring; null until that is known. */
  bands: PointBands | null;
  /** Says which team is the member's. */
  chooseTeam: (externalTeamId: string) => void;
  choosing: boolean;
  /** What the page is, in a line. A narrower bar has no room for it, and then the page's dialog says it. */
  hint?: string | null;
}

export const LeagueContext = createContext<LeagueHere | null>(null);

export function useLeagueHere(): LeagueHere {
  const here = useContext(LeagueContext);
  if (here === null) throw new Error("a league's view is drawn outside its frame");
  return here;
}
