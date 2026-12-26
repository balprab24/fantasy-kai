"""Try to break: players whose chances were worth more than they scored do better afterwards."""
from common import *
d = table("decide"); d = d[(d.season >= 2015) & (d["last"] == d["at"])].copy(); d["gap"] = d.xppg - d.ppg; d["ps"] = d.player_id + d.season.astype(str); d["lp"] = d.last_ppg
d["rz"] = d.cal4
def eff(x, y="ros", ctl=("ppg",), n=500):
    """points a game afterwards for each point of gap, and for a typical unlucky-half player against a lucky one"""
    x = x[x[y].notna() & x.gap.notna()]
    if len(x) < 60: return None
    X = x[["gap", *ctl]].astype(float); X = X.fillna(X.mean()); X = X.assign(c=1.).values; Y = x[y].values.astype(float)
    res = X[:,0] - X[:,1:] @ np.linalg.lstsq(X[:,1:], X[:,0], rcond=None)[0]; sp = res[res > np.median(res)].mean() - res[res <= np.median(res)].mean()
    codes, u = pd.factorize(x.ps); XX = np.zeros((len(u), X.shape[1], X.shape[1])); XY = np.zeros((len(u), X.shape[1]))
    np.add.at(XX, codes, X[:,:,None]*X[:,None,:]); np.add.at(XY, codes, X*Y[:,None])
    b = np.linalg.solve(XX.sum(0), XY.sum(0))[0]; r = np.random.default_rng(7); W = r.multinomial(len(u), np.ones(len(u))/len(u), n)
    bs = [np.linalg.lstsq(np.tensordot(w, XX, 1), w @ XY, rcond=None)[0][0] for w in W]
    return b*sp, *(np.percentile(bs, [2.5,97.5])*sp), len(u)
sh = lambda nm, xs: print(f"{nm:44s}" + " ".join("      -        " if v is None else f"{v[0]:+.2f} ({v[1]:+.2f},{v[2]:+.2f})" for v in xs))
B = d[(d.gp >= 4) & d["at"].between(5,12) & (d.ppg >= 8)]
row = lambda nm, x, **k: sh(nm, [eff(x[x.position == p], **k) for p in ("WR","TE","RB","QB")])
print("Points a game over the rest of the season, unlucky half less lucky half. 95% range, players redrawn (not weeks: the same man counts once)")
print(f"{'':44s}{'WR':20s}{'TE':20s}{'RB':20s}{'QB':20s}")
row("his test: same points so far", B)
print("- other cutoffs"); 
for m in (5,6,10,12): row(f"{m}+ a game", d[(d.gp>=4)&d["at"].between(5,12)&(d.ppg>=m)])
for a, b in ((3,4),(5,6),(7,8),(9,10),(11,12)): row(f"weeks {a}-{b}", d[(d.gp>=2)&d["at"].between(a,b)&(d.ppg>=8)])
row("one row a player: week 8 only", d[(d["at"]==8)&(d.gp>=4)&(d.ppg>=8)])
print("- is it only that he was better, or used more, before?")
row("same points, and last season's", B, ctl=("ppg","lp")); row("same usual points too", B, ctl=("ppg","usual","lp"))
row("and the same role", B, ctl=("ppg","usual","lp","u_snap","tgt_sh","car_sh")); row("and age and draft pick", B, ctl=("ppg","usual","lp","u_snap","tgt_sh","car_sh","age","pick"))
print("- expected points that had not seen the season (model trained on 2006-2020)")
row("2015-2020", B[B.season<=2020]); row("2021-2025", B[B.season>=2021])
print("- players you would have to trade for: on 80%+ of Sleeper teams, 2020 on")
T = B[(B.season>=2020)&(B.own1>=80)]; row("same points", T); row("same points, and as often started", T, ctl=("ppg","start1"))
row("same points, usual points, started %", T, ctl=("ppg","usual","start1"))
print("- counting missed games as zero, next four team games"); row("same points", B, y="rz")
print("- each season, same points (WR, TE, RB, QB)")
out = {}
for s in range(2015,2026): row(str(s), B[B.season==s])
print("\nBuy and sell apart: rest of season less what his points so far say, by fifth from luckiest to unluckiest")
for p in ("WR","TE","RB","QB"):
    x = B[(B.position==p)&B.ros.notna()].copy(); r = lambda c: x[c]-np.polyval(np.polyfit(x.ppg,x[c],1),x.ppg); x["u"], x["e"] = r("gap"), r("ros")
    print(p, " ".join(f"{v:+.2f}" for v in x.groupby(pd.qcut(x.u,5,labels=False)).e.mean()), " | scored a game before and after, luckiest fifth", " -> ".join(f"{v:.1f}" for v in x[x.u>=0].iloc[0:0].ppg) or "", "%.1f -> %.1f, unluckiest %.1f -> %.1f" % sum(((q.ppg.mean(), q.ros.mean()) for q in (x[x.u<=x.u.quantile(.2)], x[x.u>=x.u.quantile(.8)])), ()))
