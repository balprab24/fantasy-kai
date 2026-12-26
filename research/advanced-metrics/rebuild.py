"""The owner's first tests, made again from kai-advanced-metrics.md because the scripts weren't there. Prints theirs beside ours."""
from common import *
w = table("weekly"); d = table("decide"); f = table("state")
print("A. THIS WEEK. RMSE smaller than usual points + line, 2018-2025, percent. theirs -> ours")
a = w[(w.season >= 2015) & (w.usual >= 5) & (w.n >= 3) & (w.zero == 0)].reset_index(drop=True); t = a[a.season >= 2018]
S = range(2018, 2026); print("player games", len(t), "(theirs: about 24,000)")
P = {"usual": walk(a,"pts",["usual"],S,2015), "base": walk(a,"pts",["usual","line"],S,2015)}
print("average miss: usual itself %.2f, fitted %.2f (5.51) | with line %.2f (5.41) | with role %.2f (5.33)" % ((t.pts-t.usual).abs().mean(), (t.pts-P["usual"][t.index]).abs().mean(), (t.pts-P["base"][t.index]).abs().mean(), (t.pts-walk(a,"pts",["usual","line"]+ROLE,S,2015)[t.index]).abs().mean()))
G = {"Snap share + last two":(["u_snap","d_snap"],"1.1 1.2 .9 .9"), "Targets, target share":(["u_tgt","tgt_sh"],"0 .1 .8 .7"), "Air yards share":(["ay_sh"],"-.1 .1 .8 .7"),
     "Expected points":(["u_xp"],".4 .3 .5 .7"), "First downs":(["fd_play"],"0 0 .4 .3"), "Own EPA":(["epa_play"],"-.1 0 .1 .1"), "Opponent EPA":(["d_epa"],".1 0 0 -.1"),
     "Points allowed, adjusted":(["d_adj"],".1 0 0 0"), "All role":(ROLE,"1.3 1.2 1.3 1.3")}
for k, (c, th) in G.items():
    q = walk(a, "pts", ["usual","line"]+c, S, 2015); r = lambda i, z: np.sqrt(((t.pts-z[t.index])[i]**2).mean())
    print(f"{k:26s}", "  ".join(f"{p} {float(h):+.1f} -> {100*(1-r(t.position==p,q)/r(t.position==p,P['base'])):+.1f}" for p, h in zip(POS, th.split())))
print("\nB. PICKUPS. under 8 usual, weeks 3-13, RB/WR/TE, ten a week, 2018-2025. hit = 10+ a game over his next four")
c = d[(d.season >= 2015) & (d.position != "QB") & (d.usual < 8) & d["at"].between(3,13) & (d["last"] == d["at"]) & d.next4.notna()].reset_index(drop=True)
c["hit"] = (c.next4 >= 10) * 1.0
last = f[["player_id","season","week","pts","snap","xp"]].rename(columns={"week":"at","pts":"lp","snap":"ls","xp":"lx"}); c = c.drop(columns=["pts","snap","xp"]).merge(last, on=["player_id","season","at"])
R = ["usual","lp","ls","lx"]+ROLE
for n, col, th in [("last week's points","lp",15.0),("last week's snaps","ls",17.3),("last week's expected","lx",19.0),("usual points","usual",23.4),("points, role","r",None),("points, role, age, pick","m",27.8),("plus EPA, separation, RYOE","e",27.3)]:
    if col in "rme": c[col] = walk(c, "hit", R + {"r":[],"m":["age","pick"],"e":["age","pick","epa_play","fd_play","sep","ryoe"]}[col], S, 2015, by=False)
    x = c[c.season >= 2018].sort_values(col, ascending=False).groupby(["season","at"]).head(10); c.loc[x.index, "k_"+col] = 1
    print(f"{n:28s} {th} -> {100*x.hit.mean():.1f}%")
print("\nC. BUY LOW. 8+ a game, weeks 5-12, 2015-2025: rest of season, unlucky half less lucky half at the same points so far")
b = d[(d.season >= 2015) & d["at"].between(5,12) & (d.ppg >= 8) & (d.gp >= 4) & d.ros.notna()].copy(); b["gap"] = b.xppg - b.ppg
for p, th in [("WR","+1.1, 11 of 11"),("TE","+1.0, 10 of 11"),("RB","+0.3, 8 of 11"),("QB","-")]:
    x = b[b.position == p].copy(); co = np.polyfit(x.ppg, x.gap, 1); x["u"] = x.gap - np.polyval(co, x.ppg); x["e"] = x.ros - np.polyval(np.polyfit(x.ppg, x.ros, 1), x.ppg)
    hi = x.u > x.groupby("season").u.transform("median"); y = x[hi].groupby("season").e.mean() - x[~hi].groupby("season").e.mean()
    print(p, th, f"-> {x[hi].e.mean()-x[~hi].e.mean():+.2f}, {(y>0).sum()} of {len(y)}")
print("\nD. BUST. 8-16 usual points, under 5 points; and 20 or more")
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
def logit(X, y, Z):
    m = np.nanmean(X,0); X = np.where(np.isnan(X),m,X); Z = np.where(np.isnan(Z),m,Z); s = StandardScaler().fit(X)
    return LogisticRegression(C=1.0, max_iter=500).fit(s.transform(X), y).predict_proba(s.transform(Z))[:,1]
h = w[(w.season >= 2015) & w.usual.between(8,16) & (w.n >= 3)].reset_index(drop=True)
for nm, lab, th in (("under 5", h.pts < 5, "1.7%, safest tenth 9, riskiest 45"), ("20 or more", h.pts >= 20, "0.7%, 4 to 23")):
    for z in (0, 1):
        k = h if z else h[h.zero == 0]; pr = {q: pd.Series(np.nan, k.index) for q in ("b","r")}
        for s in S:
            for p in POS:
                A = k[(k.season < s) & (k.position == p)]; B = k[(k.season == s) & (k.position == p)]
                for q, ft in (("b",["usual","line"]),("r",["usual","line"]+ROLE)): pr[q][B.index] = logit(A[ft].values.astype(float), lab[A.index], B[ft].values.astype(float))
        t = k[k.season >= 2018].index; br = lambda q: ((pr[q][t]-lab[t])**2).mean(); dec = pd.qcut(pr["r"][t], 10, labels=False); o = lab[t].groupby(dec).mean()
        print(f"{nm:10s} {'with' if z else 'without'} snap-only zeros, n={len(t)}: Brier smaller by {100*(1-br('r')/br('b')):.1f}%, tenths {100*o.iloc[0]:.0f} to {100*o.iloc[-1]:.0f}%   (theirs {th})")
