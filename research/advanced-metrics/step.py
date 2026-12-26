"""Which metrics still help beside each other? step.py <question>. Added in order of their gain; each must again be better on
2018-2024, in most of those seasons, and on 2025, and its 95% range must clear zero. Then the finished set is graded as a decision."""
from engine import *
# usable: free, licensed for us, and out before the decision. Not Pro Football Reference (terms), nor routes or coverage (after the season)
NO = ["Man and", "Route share", "Targets per route", "Yards per route", "contact", "Pass rush", "Run blocking", "Expected less"]
r = pd.read_csv(os.path.join(HERE, "out", f"sweep_{Q}.csv")); names = [n for n in r[r.passed].metric if not any(k in n for k in NO)]
if Q == "pickup": names = ["Teammates out and back, as known Tuesday"] + [n for n in names if n not in ("Teammates out","Teammates coming back","Teammates out and coming back","Teammates out and back, as known Tuesday")]
names = [n for n in names if not (n in ("Age","Draft pick") and "Age and draft pick" in names) and not (n in ("Teammates out","Teammates coming back") and "Teammates out and coming back" in names)]
pos = [p for p in POS if len(P[p])]; X = B0; keep = []
print(f"=== {Q}: tried in turn", names)
for n in names:
    c, first, ps = M[n]
    if first > 2018: print("  too few seasons to add:", n); continue
    C = np.column_stack([std(d[k].values.astype(float)) for k in c]) * np.isin(d.position.values, ps.split() or POS)[:,None]; b = walk_fast(X, pos, 2015); z = walk_fast(np.column_stack([X, C]), pos, 2015); ok = ~np.isnan(b) & score
    g, e, w, k, l = passes(b, z, ok); t, lo, hi = rmse_gain(yv[ok], b[ok], z[ok], d.cl.values[ok]); inn = g and lo > 0
    print(f"  {'in ' if inn else 'out'} {n:44s} {t:+.2f}% ({lo:+.2f} to {hi:+.2f}), {w} of {k} seasons, 2025 {l:+.2f}%")
    if inn: X = np.column_stack([X, C]); keep += c
b, z = walk_fast(B0, pos, 2015), walk_fast(X, pos, 2015); ok = ~np.isnan(b) & score
print("set:", keep, " all seasons %+.2f%% (%+.2f to %+.2f)" % rmse_gain(yv[ok], b[ok], z[ok], d.cl.values[ok]), "| 2025 %+.2f%% (%+.2f to %+.2f)" % rmse_gain(*[v[ok & (sea==2025)] for v in (yv, b, z, d.cl.values)]))
simple = walk_fast(B0[:, :1+{"start":3,"pickup":3,"trade":3,"playoffs":3,"risk":3}[Q]], pos, 2015)      # before any role
def right(v, near, ref, ix):
    """of two at a position in a week, whose reference is within `near`: the higher v scored more. Per week cluster, (right, pairs)"""
    out = []
    for (c, _), g in pd.DataFrame(dict(c=sea[ix]*100+d.week.values[ix], p=d.position.values[ix], v=v[ix], y=yv[ix], r=ref[ix])).groupby(["c","p"]):
        i, j = np.triu_indices(len(g), 1); dv = g.v.values[i]-g.v.values[j]; dy = g.y.values[i]-g.y.values[j]; m = (np.abs(g.r.values[i]-g.r.values[j]) <= near) & (dy != 0)
        out.append((c, ((dv*dy)[m] > 0).sum() + .5*(dv[m] == 0).sum(), m.sum()))
    return pd.DataFrame(out, columns=["c","a","n"]).groupby("c").sum()
if Q != "pickup":
    near = {"start":2,"trade":1.5,"playoffs":1.5,"risk":1}[Q]; ref = d.usual.values if Q in ("start","risk") else d.ppg.values
    for nm, ix in (("all seasons", ok), ("2025", ok & (sea == 2025))):
        a = [right(v, near, ref, ix) for v in (ref if Q != "risk" else -ref, simple, b, z)]; print(f"  right order of two within {near} of each other on usual/points so far, {nm}: " + " | ".join(f"{q} {100*t.a.sum()/t.n.sum():.1f}%" for q, t in zip(("that number","+ line or last season","+ role","+ the set"), a)))
        W = np.random.default_rng(7).multinomial(len(a[0]), np.ones(len(a[0]))/len(a[0]), 1000)
        for q, u, v in (("role over none", a[1], a[2]), ("set over role", a[2], a[3])): bs = 100*((W@v.a.values)/(W@v.n.values)-(W@u.a.values)/(W@u.n.values)); print(f"     {q}: {100*(v.a.sum()/v.n.sum()-u.a.sum()/u.n.sum()):+.2f} points ({np.percentile(bs,2.5):+.2f} to {np.percentile(bs,97.5):+.2f})")
else:
    fr = d[ok].assign(simple=simple[ok], role=b[ok], sett=z[ok])
    for s in ((2020,2025),(2025,2025)):
        q = fr[fr.season.between(*s)]; T = {(c,n): q.sort_values(c, ascending=False).groupby(["season","at"]).head(n) for c in ("pts","own","simple","role","sett") for n in (3,5)}
        print(" ", s, "points a week over three games, top 3 / top 5: " + " | ".join(f"{c} {T[c,3].y.mean():.2f}/{T[c,5].y.mean():.2f}" for c in ("pts","own","simple","role","sett")))
        for a, e in (("role","pts"),("sett","role"),("sett","pts"),("sett","own")):
            for n in (3,5):
                y = pd.concat([T[a,n].assign(s=1), T[e,n].assign(s=0)]); g, u = pd.factorize(y.cl); W = np.random.default_rng(7).multinomial(len(u), np.ones(len(u))/len(u), 1000); f = lambda h: np.bincount(g, h, len(u)); v = y.y.values; h = y.s.values
                bs = (W@f(v*h))/(W@f(h)) - (W@f(v*(1-h)))/(W@f(1-h)); print(f"     {a} less {e}, top {n}: {T[a,n].y.mean()-T[e,n].y.mean():+.2f} ({np.percentile(bs,2.5):+.2f} to {np.percentile(bs,97.5):+.2f})")
if Q == "start":
    for nm, m in {"backs, nobody ahead of him just gone": (d.position=="RB")&(d.gone<.2), "backs, somebody is": (d.position=="RB")&(d.gone>=.2), "receivers": d.position=="WR", "tight ends": d.position=="TE", "quarterbacks": d.position=="QB"}.items():
        ix = ok & m.values; print(f"  {nm:40s} n={ix.sum():6d}", "%+.2f%% (%+.2f to %+.2f)" % rmse_gain(yv[ix], b[ix], z[ix], d.cl.values[ix]))
