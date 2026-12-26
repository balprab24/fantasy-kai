"""Try to break: role, age and draft pick find pickups. Real availability from Sleeper, 2020 on."""
from common import *
from sklearn.ensemble import HistGradientBoostingRegressor as GB
f = table("state"); d = table("decide")
d = d[(d.season >= 2015) & (d["last"] == d["at"]) & d["at"].between(2,13)].drop(columns=["pts","snap","xp"])
d = d.merge(f[["player_id","season","week","pts","snap","xp"]].rename(columns={"week":"at","pts":"lp","snap":"ls","xp":"lx"}), on=["player_id","season","at"])
d["pick_new"] = d.pick * (d.exp <= 1); d["rook_wk"] = d.rookie * d["at"]; d["ps"] = d.player_id + d.season.astype(str); d["hit"] = (d.next4 >= 10)*1.; d = d.reset_index(drop=True)
R = ["usual","ppg","lp","ls","lx"] + ROLE; AP = ["age","pick"]
def fit(c, y, ft, S, by, gb=False):
    if not gb: return walk(c, y, ft, S, 2015, by=by)
    o = pd.Series(np.nan, c.index)
    for s in S:
        a = c[(c.season < s) & c[y].notna()]; b = c[c.season == s]; z = lambda q: q[ft].assign(p=q.position.map({k:i for i,k in enumerate(POS)}))
        o[b.index] = GB(max_iter=120, learning_rate=.05, min_samples_leaf=60, max_leaf_nodes=12, random_state=1).fit(z(a), a[y]).predict(z(b))
    return o
def top(c, col, n, once=False):
    c = c[c[col].notna()].sort_values(["season","at",col], ascending=[True,True,False])
    if not once: return c.groupby(["season","at"]).head(n)
    keep = []
    for _, y in c.groupby("season"):
        had = set()
        for _, w in y.groupby("at"):
            k = w[~w.player_id.isin(had)].head(n); had |= set(k.player_id); keep.append(k)
    return pd.concat(keep)
def diff(a, b, y):
    """mean of the picks under a less under b, players redrawn"""
    z = pd.concat([a.assign(s=1), b.assign(s=0)]); z = z[z[y].notna()]; v = z[y].values; s = z.s.values
    g, u = pd.factorize(z.ps); A, B, C, E = [np.bincount(g, q, len(u)) for q in (v*s, s, v*(1-s), 1-s)]
    W = np.random.default_rng(7).multinomial(len(u), np.ones(len(u))/len(u), 1000); r = np.percentile((W@A)/(W@B)-(W@C)/(W@E), [2.5,97.5])
    return v[s==1].mean()-v[s==0].mean(), *r
if sys.argv[1] == "1":
    print("1. HIS TEST, other ways to fit it. under 8 usual, weeks 3-13, ten a week, 2018-2025, hit rate %")
    c = d[(d.position != "QB") & (d.usual < 8) & (d["at"] >= 3) & d.next4.notna()].reset_index(drop=True); S = range(2018,2026)
    print(f"{'':34s}{'role':>7s}{'+age':>7s}{'+pick':>7s}{'+both':>7s}{'+both,new':>10s}")
    for nm, y, by, gb in [("chance of a hit, one fit","hit",0,0),("chance of a hit, fit a position","hit",1,0),("points, one fit","next4",0,0),("points, fit a position","next4",1,0),("chance of a hit, boosted trees","hit",0,1),("points, boosted trees","next4",0,1)]:
        o = []
        for x in ([], ["age"], ["pick"], AP, AP+["pick_new","rookie"]):
            c["m"] = fit(c, y, R+x, S, by, gb); o.append(100*top(c[c.season>=2018],"m",10).hit.mean())
        print(f"{nm:34s}" + "".join(f"{v:7.1f}" for v in o))
    sys.exit()
print("\n2. ONLY PLAYERS WHO WERE FREE. rostered in under half of Sleeper leagues before that week's games, 2020-2025, RB/WR/TE, weeks 2-13")
S = range(2020,2026); c = d[(d.position != "QB") & ((d.usual < 11) | (d.own < 50))].reset_index(drop=True)
M = {"most rostered (the crowd)":"own","last week's points":"lp","last week's snaps":"ls","last week's expected":"lx","usual points":"usual"}
for nm, x in {"model: points only":["usual","ppg","lp"],"model: + role":R,"model: + role, age":R+["age"],"model: + role, pick":R+["pick"],"model: + role, age, pick":R+AP}.items():
    k = "m%d" % len(M); c[k] = walk(c, "cal3", x, S, 2015); M[nm] = k
free = c[(c.season >= 2020) & (c.own < 50)]
print("free player weeks", len(free), "| of his 'under 8 usual' rows 2020+, already on half of teams or more:", f"{100*(d[(d.season>=2020)&(d.position!='QB')&(d.usual<8)].own>=50).mean():.0f}%", "| of his ten a week by the full model:", end=" ")
z = c[(c.season>=2020)&(c.usual<8)&(c["at"]>=3)&c.next4.notna()]; print(f"{100*(top(z,M['model: + role, age, pick'],10).own>=50).mean():.0f}%")
print(f"{'':28s}{'top 3':>8s}{'top 5':>8s}{'top 10':>8s}{'hit, 10':>9s}   points a week over his team's next three games, a missed game is 0")
for nm, k in M.items(): print(f"{nm:28s}" + "".join(f"{top(free,k,n).cal3.mean():8.2f}" for n in (3,5,10)) + f"{100*top(free[free.next4.notna()],k,10).hit.mean():8.1f}%")
b = top(free, M["model: + role"], 5)
print("\nmargins, top 5 a week, 95%:")
for a, e in [("model: + role","usual points"),("model: + role","last week's points"),("model: + role","model: points only"),("model: + role","most rostered (the crowd)"),("model: + role, age","model: + role"),("model: + role, pick","model: + role"),("model: + role, age, pick","model: + role"),("model: + role, age, pick","model: points only")]:
    print(f"  {a:26s} less {e:25s}", "%+.2f (%+.2f to %+.2f)" % diff(top(free,M[a],5), top(free,M[e],5), "cal3"))
print("\n3. CUTOFFS. role model less last week's points / less usual / age+pick less role. top 5, points a week")
k = lambda u, n=5, **o: tuple(diff(top(u,M[a],n,**o), top(u,M[e],n,**o),"cal3") for a, e in [("model: + role","last week's points"),("model: + role","usual points"),("model: + role, age, pick","model: + role")])
sh = lambda nm, u, **o: print(f"  {nm:30s}" + "   ".join("%+.2f (%+.2f to %+.2f)" % v for v in k(u, **o)))
for a, u in {"under 60% rostered":c[(c.season>=2020)&(c.own<60)],"under 30%":free[free.own<30],"under 10%":free[free.own<10],"weeks 2-5":free[free["at"]<=5],"weeks 6-9":free[free["at"].between(6,9)],"weeks 10-13":free[free["at"]>=10],"RB":free[free.position=="RB"],"WR":free[free.position=="WR"],"TE":free[free.position=="TE"],"rookies and second year":free[free.exp<=1]}.items(): sh(a, u, n=3 if a in ("TE","RB","WR","under 10%") else 5)
sh("each player once a season", free, once=True)
for s in S: sh(str(s), free[free.season == s])
print("hits at other bars, top 10 (role / + age and pick / usual / last week's points):")
for h in (8,10,12,15): print("  ", h, " ".join(f"{100*(top(free[free.next4.notna()],M[q],10).next4>=h).mean():6.1f}" for q in ("model: + role","model: + role, age, pick","usual points","last week's points")))
