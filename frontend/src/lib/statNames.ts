import type { StatKey } from "./types";

/** Every scorable stat in words, for the ruleset builder. */
export const STAT_NAMES: Record<StatKey, string> = {
  pass_yd: "Passing yards",
  pass_td: "Passing touchdowns",
  pass_int: "Interceptions",
  pass_2pt: "Passing 2-pt conversions",
  rush_yd: "Rushing yards",
  rush_td: "Rushing touchdowns",
  rush_2pt: "Rushing 2-pt conversions",
  rec: "Receptions",
  rec_yd: "Receiving yards",
  rec_td: "Receiving touchdowns",
  rec_2pt: "Receiving 2-pt conversions",
  fum_lost: "Fumbles lost",
  ret_td: "Return touchdowns",
};
