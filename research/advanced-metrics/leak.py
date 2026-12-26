"""Could 'teammates out' know the result? If a man marked out before a game played in it, the file was saved after the fact."""
from common import *
m = table("mates"); f = table("state"); pl = set(zip(f.player_id, f.season, f.week, f.team)); s = table("sched")
inj = set(); ros = {}
for y in range(2015, last_season()+1):
    i = rd("injuries", y); i = i[(i.game_type=="REG") & i.report_status.isin(["Out","Doubtful"])]; inj |= set(zip(i.gsis_id, i.season.astype(int), i.week.astype(int)))
    r = rd("roster_weekly", y, columns=["season","week","gsis_id","status","game_type","team"]); r = r[(r.game_type=="REG") & r.gsis_id.notna()]; ros.update(zip(zip(r.gsis_id, r.season.astype(int), r.week.astype(int)), zip(r.status, r.team)))
v = m[(m.season>=2015) & (m.d > .3)].copy(); k = list(zip(v.mate, v.season, v.week)); v["played"] = [q in pl for q in zip(v.mate, v.season, v.week, v.team)]
v["why"] = ["injury report" if q in inj else ("roster " + ros[q][0] if q in ros and ros[q][0] not in ("ACT","INA") else ("other team" if q in ros else "not on a roster")) for q in k]
v = v[v.season >= 2016]; print("2016 on: newly out before a game, and played in it for that team anyway:"); print(v.groupby("why").played.agg(["size","mean"]).round(3).to_string())
only = v[v.why != "injury report"]; print("share of all 'newly out' work that rests on the roster file alone:", round((only.ts+only.cs).sum()/(v.ts+v.cs).sum(), 2))
# the strict version: injury report only
rep = m.copy(); rep["d"] = np.where((m.d > 0) & ~pd.Series([q in inj for q in zip(m.mate, m.season, m.week)], m.index), 0, m.d); rep.to_parquet(os.path.join(D, "mates_strict.built.parquet"))
x = table("weekly"); x = x[(x.season>=2018) & (x.usual>=5) & (x.n>=3) & (x.position!="QB")].copy(); pos = f.drop_duplicates("player_id").set_index("player_id").position
g = rep[rep.d > 0]
for nm, b, q in (("t","ts",g),("c","cs",g[g.mate.map(pos)=="RB"])):
    tot = (q.d*q[b]).groupby([q.season,q.week,q.team]).sum(); x["s_"+nm] = pd.Series(x.set_index(["season","week","team"]).index.map(tot.to_dict()), x.index).fillna(0).astype(float)
x["strict"] = np.where(x.position=="RB", x.s_c, x.s_t)
for p in ("RB","WR","TE"):
    q = x[x.position==p]; r = q.pts - q.usual; hi = q.gone >= .2; hs = q.strict >= .2
    print(p, f"scored against usual: nobody newly out {r[q.gone<.05].mean():+.2f} | work of a fifth or more freed {r[hi].mean():+.2f} (n={hi.sum()}) | the same by injury report alone {r[hs].mean():+.2f} (n={hs.sum()}) | a fifth or more coming back {r[q.back>=.2].mean():+.2f} (n={(q.back>=.2).sum()})")
