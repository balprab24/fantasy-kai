"""When in the week was Sleeper's rostered % taken? If week w's number were taken after week w's games, it would already show their
breakouts. 2020-2025 only."""
import json
from common import *
assert last_season() == 2025, "2026 is used up"
f = table("state"); f = f[(f.season >= 2020) & (f.position != "QB")]
g = rd("games"); g = g[(g.season >= 2020) & (g.game_type == "REG")]; fix = {"OAK":"LV","SD":"LAC","STL":"LA"}
day = pd.concat([g[["season","week","weekday",c]].rename(columns={c:"team"}) for c in ("home_team","away_team")]).replace({"team":fix})
ids = pd.concat([rd("roster_weekly", y, columns=["gsis_id","sleeper_id"]) for y in range(2020,2026)]).dropna().drop_duplicates("sleeper_id").set_index("sleeper_id").gsis_id
o = [(ids.get(a), y, k, v.get("owned") or 0, v.get("started") or 0) for y in range(2020,2026) for k in range(1,19) for a, v in (json.load(open(os.path.join(D,"sleeper",f"owned_{y}_{k}.json"))) or {}).items()]
o = pd.DataFrame(o, columns=["player_id","season","week","own","start"]).dropna(subset=["player_id"]).drop_duplicates(["player_id","season","week"])
x = f[["player_id","name","season","week","team","pts","usual"]].copy(); x["before"] = x.groupby("player_id").usual.shift(1)
for n, h in (("prev",-1),("own",0),("next",1)): x = x.merge(o.assign(week=o.week-h)[["player_id","season","week","own"]].rename(columns={"own":n}), on=["player_id","season","week"], how="left")
x = x[x.week.between(2,16)].fillna({"prev":0,"own":0,"next":0}).merge(day, on=["season","week","team"]); x["gap"] = x.pts - x.before.fillna(0)
b = x[(x.prev < 30) & (x.pts >= 18) & (x.gap >= 10)]
print("Breakouts: under 30% of teams the week before, then 18+ points and 10+ over his usual. Average % of teams, week before / his week's number / the week after")
for nm, q in [("all", b)] + [(d, b[b.weekday == d]) for d in ("Thursday","Saturday","Sunday","Monday")]:
    if len(q): print(f"  {nm:9s} n={len(q):4d}  {q.prev.mean():5.1f} -> {q.own.mean():5.1f} -> {q.next.mean():5.1f}")
e = x[(x.prev < 30) & (x.pts < 5)]; print(f"  same kind of player, under 5 points: n={len(e)}  {e.prev.mean():.1f} -> {e.own.mean():.1f} -> {e.next.mean():.1f}")
c = x[(x.prev > 0) | (x.own > 0)]; print("correlation of points over usual in a week with the change INTO that week's number %.3f, and with the change after it %.3f (n=%d)" % (c.gap.corr(c.own-c.prev), c.gap.corr(c.next-c.own), len(c)))
for d in ("Thursday","Sunday","Monday"): q = c[c.weekday == d]; print(f"  {d}: {q.gap.corr(q.own-q.prev):+.3f} into, {q.gap.corr(q.next-q.own):+.3f} after")
print("by season, breakouts:", {int(s): (round(q.prev.mean(),1), round(q.own.mean(),1), round(q.next.mean(),1), len(q)) for s, q in b.groupby("season")})
j = b[b.own - b.prev > 25]; print("breakouts whose own week's number had already jumped 25+:", len(j), "of", len(b)); print(j[["name","season","week","weekday","prev","own","next","pts"]].head(14).round(1).to_string(index=False))
# Is the small rise in his own week news from before the game, or people adding him after it? Take players with no reason to be added:
# under 5 points the week before, nobody ahead of him newly out, and snaps not up. Compare a breakout with a quiet game.
w = table("weekly")[["player_id","season","week","gone","d_snap"]]; k = x.merge(w, on=["player_id","season","week"], how="left"); k["lp"] = k.sort_values(["season","week"]).groupby(["player_id","season"]).pts.shift(1)
q = k[(k.prev < 30) & (k.prev > 0) & (k.lp < 5) & (k.gone.fillna(0) < .05) & (k.d_snap.fillna(0) < .05)]
print("\nNo news beforehand. change into his own week's number / change after it, in points of a percent")
for nm, r in (("breakout, 18+", q[q.pts >= 18]), ("12 to 18", q[q.pts.between(12,17.999)]), ("under 5", q[q.pts < 5])): print(f"  {nm:14s} n={len(r):5d}  {(r.own-r.prev).mean():+5.1f} (median {(r.own-r.prev).median():+.1f})   {(r.next-r.own).mean():+5.1f} (median {(r.next-r.own).median():+.1f})")
r = q[q.pts >= 12]; r0 = q[q.pts < 5]; a, b2 = (r.own-r.prev).values, (r0.own-r0.prev).values; g = np.random.default_rng(7); bs = [g.choice(a, len(a)).mean()-g.choice(b2, len(b2)).mean() for _ in range(2000)]
print("  12+ less under 5, change into his own week: %+.1f (%+.1f to %+.1f)" % (a.mean()-b2.mean(), *np.percentile(bs,[2.5,97.5])))
