"""Try to break: role improves bust odds, and they are calibrated. A snap-only zero counts as a bust."""
from common import *
from sklearn.linear_model import LogisticRegression
w = table("weekly"); w = w[(w.season >= 2015) & (w.n >= 3)].copy(); w["ps"] = w.player_id + w.season.astype(str); w = w.reset_index(drop=True)
S = range(2018, 2026)
def lg(A, y, B):
    A, B = A.astype(float), B.astype(float); m = A.mean(); s = A.std().replace(0,1); q = lambda z: ((z-m)/s).fillna(0).values
    return LogisticRegression(C=1., max_iter=300).fit(q(A), y).predict_proba(q(B))[:,1]
def odds(k, lab, ft):
    o = pd.Series(np.nan, k.index)
    for s in S:
        for p in POS:
            A = k[(k.season<s)&(k.position==p)]; B = k[(k.season==s)&(k.position==p)]
            if len(B) and lab[A.index].nunique() == 2: o[B.index] = lg(A[ft], lab[A.index], B[ft])
    return o
def gain(k, lab, a, b, ix=None):
    t = k.index[(k.season>=2018)&a.notna()&b.notna()] if ix is None else ix; y = lab[t].values*1.
    codes, u = pd.factorize(k.ps[t]); A = np.bincount(codes,(a[t]-y)**2); B = np.bincount(codes,(b[t]-y)**2)
    W = np.random.default_rng(7).multinomial(len(u), np.ones(len(u))/len(u), 800); g = 100*(1-(W@B)/(W@A)); return 100*(1-B.sum()/A.sum()), *np.percentile(g,[2.5,97.5])
U, L, V = ["usual"], ["usual","line"], ["sd","bustrate"]
F = lambda v: "%+.1f%% (%+.1f to %+.1f)" % v
print("Brier score smaller by, 2018-2025, 95% range\n" + f"{'':34s}{'line':24s}{'role, on the line':24s}{'his own ups and downs':24s}{'role, on all that':24s}")
keep = {}
def row(nm, k, lab):
    p = [odds(k,lab,x) for x in (U,L,L+ROLE,L+V,L+V+ROLE)]; keep[nm] = (k,lab,p)
    print(f"{nm:34s}" + "".join(f"{F(gain(k,lab,a,b)):24s}" for a,b in ((p[0],p[1]),(p[1],p[2]),(p[1],p[3]),(p[3],p[4]))))
R = lambda a,b: w[w.usual.between(a,b)]
k = R(8,16); row("under 5, 8-16 usual", k, k.pts<5); row("under 3", k, k.pts<3); row("under 7", k, k.pts<7); row("under half his usual", k, k.pts<.5*k.usual); row("20 or more", k, k.pts>=20)
for a,b in ((5,8),(8,12),(12,16),(16,40)): q = R(a,b); row(f"under half, {a}-{b} usual", q, q.pts<.5*q.usual)
k,lab,p = keep["under 5, 8-16 usual"]
print("\nrole on the line, under 5:"); t = k[k.season>=2018]
for q in POS: ix = t.index[t.position==q]; pr = p[2][ix]; o = lab[ix].groupby(pd.qcut(pr,5,labels=False)).mean(); e = pr.groupby(pd.qcut(pr,5,labels=False)).mean(); print(f"  {q}", F(gain(k,lab,p[1],p[2],ix)), " said/happened by fifth:", " ".join(f"{100*a:.0f}/{100*b:.0f}" for a,b in zip(e,o)))
for s in S: ix = t.index[t.season==s]; print(f"  {s}", F(gain(k,lab,p[1],p[2],ix)), f" said {100*p[2][ix].mean():.1f}, happened {100*lab[ix].mean():.1f}")
print("\nDoes it say more than 'he has fewer usual points'? of two at a position within a point of usual, the one with higher odds busted (among pairs where one did)")
def pairs(ix, s):
    x = pd.DataFrame(dict(p=k.position[ix], b=(k.usual[ix]).round(0), s=s[ix], y=lab[ix], se=k.season[ix])); a = b = 0
    for _, g in x.groupby(["p","b","se"]):
        one, zero = g.s[g.y].values, g.s[~g.y].values
        if len(one) and len(zero): c = np.sign(one[:,None]-zero[None]); a += (c>0).sum()+.5*(c==0).sum(); b += c.size
    return 100*a/b
print("  usual points %.1f%% | + line %.1f%% | + role %.1f%% | + ups and downs %.1f%% | all %.1f%%" % tuple(pairs(t.index, q) for q in p))
