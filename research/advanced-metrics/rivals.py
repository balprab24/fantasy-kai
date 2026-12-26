"""The pickup list against usual points, and against the most rostered players still free. 2018-2025 only; 2026 is used up.
Each season is predicted by a fit on the seasons before it. The margin redraws players, then weeks, and the wider one is shown."""
import sys; sys.argv = ["rivals", "pickup"]
from engine import *
from sklearn.ensemble import HistGradientBoostingClassifier as HG
assert last_season() == 2025, "2026 is used up"
pos = ["RB","WR","TE"]; C = np.column_stack([std(d[c].values.astype(float)) for c in ("gone_tue","back_tue","age","pick")])
d["list"] = walk_fast(np.column_stack([B0, C]), pos, 2015); d["role"] = walk_fast(B0, pos, 2015)
full = table("decide")[["player_id","season","at","own"]]; d = d.merge(full.assign(at=full["at"]+1).rename(columns={"own":"own_before"}), on=["player_id","season","at"], how="left"); d["own_before"] = d.own_before.fillna(0)
def top(u, c, n): return u[u[c].notna()].sort_values(["season","at",c,"player_id"], ascending=[True,True,False,True]).groupby(["season","at"]).head(n)
def less(a, b):
    z = pd.concat([a.assign(s=1.), b.assign(s=0.)]); v, s = z.y.values, z.s.values; r = []
    for by in (z.cl, z.season*100+z["at"]):
        c, k = pd.factorize(by); f = lambda h: np.bincount(c, h, len(k)); W = np.random.default_rng(7).multinomial(len(k), np.ones(len(k))/len(k), 4000)
        r.append(np.nanpercentile((W@f(v*s))/(W@f(s)) - (W@f(v*(1-s)))/(W@f(1-s)), [2.5,97.5]))
    lo, hi = max(r, key=lambda q: q[1]-q[0]); return v[s==1].mean()-v[s==0].mean(), lo, hi
F = lambda t: "%+.2f (%+.2f to %+.2f)" % t
def show(nm, u, rivals, n=5):
    a = top(u, "list", n); print(f"  {nm:36s} list {a.y.mean():.2f}", " | ".join(f"{lab} {top(u,c,n).y.mean():.2f}, list by {F(less(a, top(u,c,n)))}" for lab, c in rivals.items()))
R = {"usual":"usual","most rostered":"own"}; real = d[(d.season >= 2020) & (d.own < 50)]
print(f"1. REAL AVAILABILITY, 2020-2025, weeks 2-13. {len(real)} free player weeks. points a week over his team's next three games, a missed one is 0")
for n in (3,5,10): show(f"top {n} a week", real, R, n)
a = top(real,"list",5); print("  of the list's five, also in the rival's five:", {k: f"{100*a.index.isin(top(real,c,5).index).mean():.0f}%" for k, c in R.items()})
print("  average 10 or more over the three weeks, top 5:", {k: f"{100*(top(real,c,5).y>=10).mean():.0f}%" for k, c in {"list":"list",**R}.items()})
print("  against role alone, top 5:", F(less(a, top(real,"role",5))))
print("  seasons:"); wins = {k: 0 for k in R}
for s in range(2020,2026):
    u = real[real.season==s]; show(str(s), u, R)
    for k, c in R.items(): wins[k] += top(u,"list",5).y.mean() > top(u,c,5).y.mean()
print("  list ahead in", wins, "of 6"); weeks = lambda c: top(real,c,5).groupby(["season","at"]).y.mean()
for k, c in R.items(): q = weeks("list")-weeks(c); print(f"  weeks: list ahead {100*(q>0).mean():.0f}%, level {100*(q==0).mean():.0f}%, {k} ahead {100*(q<0).mean():.0f}% of {len(q)}")
for p in pos: show(p + ", top 3", real[real.position==p], R, 3)
for nm, u in {"under 60% of teams":d[(d.season>=2020)&(d.own<60)],"under 30%":real[real.own<30],"under 10%":real[real.own<10],"weeks 2-5":real[real["at"]<=5],"weeks 6-9":real[real["at"].between(6,9)],"weeks 10-13":real[real["at"]>=10]}.items(): show(nm, u, R)
print("\n2. IF SLEEPER'S NUMBER CAME LATE: the same with the number from a week earlier, which nobody could have changed after the game")
late = d[(d.season >= 2020) & (d["at"] >= 3) & (d.own_before < 50)]; show("free, and rostered, a week earlier", late, {"usual":"usual","most rostered":"own_before"}); show("free by both numbers", late[late.own < 50], {"usual":"usual","most rostered":"own_before"})
print("\n3. 2018 AND 2019: Sleeper has no numbers. Free is a guess, learned from 2020-2025")
X = ["usual","ppg","last_ppg","pts","xp","snap","u_snap","u_xp","gp","at","age","pick","exp","tgt_sh","car_sh"]; e = table("decide"); e = e[(e.season >= 2018) & (e["last"] == e["at"]) & (e.position != "QB") & e["at"].between(2,13)].reset_index(drop=True); y = (e.own >= 50).values
mk = lambda: HG(max_iter=150, learning_rate=.06, min_samples_leaf=40, random_state=1); g = np.full(len(e), np.nan)
for s in range(2020,2026): t = (e.season >= 2020) & (e.season != s); g[e.season == s] = mk().fit(e.loc[t, X], y[t]).predict_proba(e.loc[e.season == s, X])[:,1]
t = e.season >= 2020; g[~t] = mk().fit(e.loc[t, X], y[t]).predict_proba(e.loc[~t, X])[:,1]; e["g"] = g; d = d.merge(e[["player_id","season","at","g"]], on=["player_id","season","at"], how="left")
q = d[(d.season >= 2020) & (d.g < .5)]; print(f"  how good the guess is, on seasons it did not learn from: right {100*((e.g[t]>=.5)==y[t]).mean():.0f}% of the time; of the list's five by the guess, really free {100*(top(q,'list',5).own<50).mean():.0f}%")
U = {"usual":"usual"}; show("2020-2025 by the guess, to compare", q, U); show("2018-2019 by the guess", d[(d.season < 2020) & (d.g < .5)], U)
for s in (2018,2019): show(str(s), d[(d.season == s) & (d.g < .5)], U)
