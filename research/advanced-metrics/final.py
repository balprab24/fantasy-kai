"""The one read of 2026. Everything is fitted on 2015-2024 and frozen; PASS-MARK.md says what counts as a pass.
final.py 2025 is the dry run (2025 was used to choose, so it proves only that this works). final.py 2026 needs KAI_2026=1."""
import subprocess
from common import *
Y = int(sys.argv[1]); assert Y == 2025 or last_season() == 2026
LAST = 15        # the last finished week
W, DD = table("weekly"), table("decide")
def fit(d, y, sets):
    """Each set's prediction for season Y from a fit on 2015-2024, by position."""
    o = {k: pd.Series(np.nan, d.index) for k in sets}; A = d[(d.season <= 2024) & d[y].notna()]; B = d[d.season == Y]
    for p in POS:
        a, b = A[A.position == p], B[B.position == p]
        if len(a) and len(b):
            for k, c in sets.items(): o[k][b.index] = ridge(a[c], a[y], b[c])[0]
    return {k: v[B.index].values for k, v in o.items()}, B
F = lambda v, u="%": f"{v[0]:+.2f}{u} ({v[1]:+.2f} to {v[2]:+.2f})"
def order(B, y, near, ref, a, b, cl):
    """Of two at a position in the same week with nearly the same `ref`: how often the higher number scored more; b less a."""
    r = []
    for _, g in pd.DataFrame(dict(w=cl if "at" in B else B.week.values, p=B.position.values, c=cl, y=y, r=ref, a=a, b=b)).groupby(["w","p"]):
        i, j = np.triu_indices(len(g), 1); G = {k: g[k].values for k in g}; dy = G["y"][i]-G["y"][j]; m = (np.abs(G["r"][i]-G["r"][j]) <= near) & (dy != 0)
        r.append((G["w"][0], *[(((G[k][i]-G[k][j])*dy)[m] > 0).sum() + .5*((G[k][i]-G[k][j])[m] == 0).sum() for k in "ab"], m.sum()))
    t = pd.DataFrame(r, columns=["w","a","b","n"]).groupby("w").sum(); w = np.random.default_rng(7).multinomial(len(t), np.ones(len(t))/len(t), 2000)
    q = 100*(w@(t.b-t.a).values)/(w@t.n.values); return 100*t.a.sum()/t.n.sum(), 100*t.b.sum()/t.n.sum(), (100*(t.b-t.a).sum()/t.n.sum(), *np.percentile(q,[2.5,97.5])), int(t.n.sum())
L, OPP, AP = ["usual","cut","raise_"], ["d_adj"], ["age","pick"]
print(f"##### {Y}, weeks 1 to {LAST}, fitted on 2015-2024\n")
# 1. start
d = W[(W.season >= 2015) & (W.n >= 3) & (W.usual >= 5) & ((W.season < Y) | (W.week <= LAST))]; d = d.assign(gone=d.gone.where(d.position!="QB",0), back=d.back.where(d.position!="QB",0)).reset_index(drop=True)
base = L + ROLE + ["epa_play"]; SET = base + ["gone","back"] + AP + OPP
p, B = fit(d, "pts", dict(line=L, base=base, set=SET, mates=base+["gone","back"], noap=base+["gone","back"]+OPP)); y = B.pts.values; wk = B.week.values
g = rmse_gain(y, p["base"], p["set"], wk, 2000); o = order(B, y, 2, B.usual.values, p["base"], p["set"], wk)
print(f"1. START THIS WEEK. {len(y)} player games. Typical miss {np.sqrt(((y-p['base'])**2).mean()):.3f} -> {np.sqrt(((y-p['set'])**2).mean()):.3f}: {F(g)}\n   two within 2 usual points, right order {o[0]:.1f}% -> {o[1]:.1f}%: {F(o[2],' points')} of {o[3]} pairs")
print("   by position:", " | ".join(f"{q} {F(rmse_gain(y[i], p['base'][i], p['set'][i], wk[i], 2000))}" for q in POS for i in [B.position.values == q]))
print("   teammates alone:", F(rmse_gain(y, p["base"], p["mates"], wk, 2000)), "| age and pick on the rest:", F(rmse_gain(y, p["noap"], p["set"], wk, 2000)), "| role and EPA over the line:", F(rmse_gain(y, p["line"], p["base"], wk, 2000)))
print("   average miss: %.3f -> %.3f; average of number less points: %+.2f -> %+.2f" % (np.abs(y-p["base"]).mean(), np.abs(y-p["set"]).mean(), (p["base"]-y).mean(), (p["set"]-y).mean()))
print("   MARK 1:", "PASS" if g[0] >= .25 and g[1] > 0 and o[2][0] > 0 else "MISS")
# 2. pick up
d = DD[(DD.season >= 2015) & (DD["last"] == DD["at"]) & (DD.position != "QB") & DD["at"].between(2, 12) & ((DD.usual < 11) | (DD.own < 50))]
d = d[d.cal3.notna() & ((d.season < Y) | (d["at"] <= LAST-3))].reset_index(drop=True); pts = ["usual","ppg","pts"]; role = pts + ["snap","xp"] + ROLE
p, B = fit(d, "cal3", dict(points=pts, role=role, mates=role+["gone_tue","back_tue"], set=role+["gone_tue","back_tue"]+AP)); fr = (B.own < 50).values; C = B[fr].reset_index(drop=True); q = {k: v[fr] for k, v in p.items()}; y = C.cal3.values
g = rmse_gain(y, q["points"], q["role"], C.player_id, 2000); h = rmse_gain(y, q["role"], q["set"], C.player_id, 2000)
print(f"\n2. PICK UP. {len(C)} free player weeks (under half of Sleeper leagues before that week's games), weeks {C['at'].min()}-{C['at'].max()}\n   typical miss, role over points: {F(g)} | teammates, age and pick over role: {F(h)} | teammates alone: {F(rmse_gain(y, q['role'], q['mates'], C.player_id, 2000))} | age and pick on that: {F(rmse_gain(y, q['mates'], q['set'], C.player_id, 2000))}")
C = C.assign(last_points=C.pts, crowd=C.own, usual_points=C.usual, **{"m_"+k: v for k, v in q.items()}); top = lambda c, n=5: C.sort_values(c, ascending=False).groupby("at").head(n)
print("   top five a week, points a week over the next three:", " | ".join(f"{k} {top(k).cal3.mean():.2f}" for k in ("last_points","crowd","usual_points","m_points","m_role","m_set")))
def less(a, b, n=5):
    z = pd.concat([top(a,n).assign(s=1), top(b,n).assign(s=0)]); c, u = pd.factorize(z.player_id); f = lambda v: np.bincount(c, v, len(u)); v, s = z.cal3.values, z.s.values; w = np.random.default_rng(7).multinomial(len(u), np.ones(len(u))/len(u), 2000)
    return v[s==1].mean()-v[s==0].mean(), *np.percentile((w@f(v*s))/(w@f(s)) - (w@f(v*(1-s)))/(w@f(1-s)), [2.5,97.5])
t = less("m_set","last_points"); print("   the set less last week's points:", F(t," a week"), "| less the crowd:", F(less("m_set","crowd")," a week"), "| less usual:", F(less("m_set","usual_points")," a week"), "| less role alone:", F(less("m_set","m_role")," a week"))
print("   MARK 2a (role):", "PASS" if g[1] > 0 and t[0] >= .4 else "MISS", " MARK 2b (teammates, age, pick):", "PASS" if h[1] > 0 else "MISS")
# 3. trade
d = DD[(DD.season >= 2015) & (DD["last"] == DD["at"]) & (DD.gp >= 4) & DD["at"].between(4,12) & (DD.ppg >= 8) & DD.ros.notna()]; 
if Y == 2026: d = d[(d.season < Y) | (d.nros >= 3)]
d = d.reset_index(drop=True); s0 = ["ppg","usual","last_ppg"]; role = s0 + ["xppg"] + ROLE
p, B = fit(d, "ros", dict(simple=s0, role=role, set=role+["td_luck"])); y = B.ros.values; cl = B.player_id.values
g = rmse_gain(y, p["simple"], p["role"], cl, 2000); h = rmse_gain(y, p["role"], p["set"], cl, 2000); o = order(B, y, 1.5, B.ppg.values, p["simple"], p["set"], B["at"].values)
print(f"\n3. TRADE. {len(B)} player weeks, {len(set(cl))} players. Rest of season, role over points so far and last season's: {F(g)} | touchdown luck on that: {F(h)}\n   two within 1.5 points a game so far, right order {o[0]:.1f}% -> {o[1]:.1f}%: {F(o[2],' points')}")
for q, own in (("WR",0),("TE",0),("RB",0),("QB",0),("WR",80),("RB",80)):
    x = B[(B.position == q) & ((B.own1 >= own) | (own == 0))].copy(); r = lambda v: v - np.polyval(np.polyfit(x.ppg, v, 1), x.ppg); u = (r(x.xppg - x.ppg)); e = r(x.ros).values; s = (u > u.median()).values*1.
    c, k = pd.factorize(x.player_id); f = lambda v: np.bincount(c, v, len(k)); w = np.random.default_rng(7).multinomial(len(k), np.ones(len(k))/len(k), 2000); bs = (w@f(e*s))/(w@f(s)) - (w@f(e*(1-s)))/(w@f(1-s))
    print(f"   buy low, {q}{' on 80%+ of teams' if own else ''}: {F((e[s==1].mean()-e[s==0].mean(), *np.nanpercentile(bs,[2.5,97.5])),' a game')}, {len(k)} players", end="\n" if q != "x" else "")
    if q == "WR" and not own: bw = e[s==1].mean()-e[s==0].mean()
print("   MARK 3a (role):", "PASS" if g[0] >= 1 and g[1] > 0 else "MISS", " MARK 3b (touchdown luck):", "PASS" if h[1] > 0 else "MISS", " MARK 3c (buy low, receivers):", "PASS" if bw >= .5 else "MISS")
# 4. risk
from sklearn.linear_model import LogisticRegression
d = W[(W.season >= 2015) & (W.n >= 3) & W.usual.between(8,16) & ((W.season < Y) | (W.week <= LAST))]; d = d.assign(bust=(d.pts < 5)*1, gone=d.gone.where(d.position!="QB",0), back=d.back.where(d.position!="QB",0)).reset_index(drop=True)
A, B = d[d.season <= 2024], d[d.season == Y]; S = dict(line=L, role=L+ROLE, set=L+ROLE+["gone","back","fd_play"]); p = {k: pd.Series(np.nan, B.index) for k in S}
for q in POS:
    a, b = A[A.position == q], B[B.position == q]
    for k, c in S.items(): m, s = a[c].astype(float).mean(), a[c].astype(float).std().replace(0,1); z = lambda v: ((v[c].astype(float)-m)/s).fillna(0).values; p[k][b.index] = LogisticRegression(C=1., max_iter=400).fit(z(a), a.bust).predict_proba(z(b))[:,1]
p = {k: v.values for k, v in p.items()}; y = B.bust.values; cl = B.player_id.values
def br(a, b): c, u = pd.factorize(cl); f = lambda v: np.bincount(c, (v-y)**2, len(u)); w = np.random.default_rng(7).multinomial(len(u), np.ones(len(u))/len(u), 2000); return 100*(1-f(b).sum()/f(a).sum()), *np.percentile(100*(1-(w@f(b))/(w@f(a))),[2.5,97.5])
g, h = br(p["line"], p["role"]), br(p["role"], p["set"]); fi = pd.qcut(p["role"], 5, labels=False); said, got = [100*pd.Series(v).groupby(fi).mean() for v in (p["role"], y)]; o = order(B, -y, 1, B.usual.values, -p["line"], -p["role"], B.week.values)
print(f"\n4. RISK. {len(y)} player games, {100*y.mean():.1f}% under 5. Brier, role over usual points and the line: {F(g)} | teammates and first downs on that: {F(h)}")
print("   said / happened by fifth:", "  ".join(f"{a:.0f}/{b:.0f}" for a, b in zip(said, got)), f"| of two within a point of usual, the riskier one busted {o[0]:.1f}% -> {o[1]:.1f}%: {F(o[2],' points')}")
print("   MARK 4a (role):", "PASS" if g[0] >= 1 and g[1] > 0 and (said-got).abs().max() <= 6 else "MISS", " MARK 4b (the rest):", "PASS" if h[1] > 0 else "MISS")
