"""One metric at a time, on top of what we already know, for one question. sweep.py start|pickup|trade|playoffs|risk

Fits start at the metric's first season and use only earlier seasons. A metric passes if, against the same model without it:
  (a) 2018-2024 together is better, and better in more than half of those seasons, and (b) 2025 is better.
Placebo: the metric's values dealt to another player at his position that season, whole seasons at a time."""
from engine import *
DRAWS = int(sys.argv[2]) if len(sys.argv) > 2 else 25
# placebo: another player's season, at the same point in it
key = d.player_id.values + d.season.astype(str).values; codes, uni = pd.factorize(key); first_row = pd.Series(range(len(d))).groupby(codes).first().values
grp = pd.Series(d.position.values[first_row] + sea[first_row].astype(str)); starts = {g: v.values for g, v in grp.groupby(grp).groups.items()}
order = np.lexsort((d.week.values, codes)); cnt = np.bincount(codes); beg = np.r_[0, np.cumsum(cnt)[:-1]]; rank = np.empty(len(d), int); rank[order] = np.arange(len(d)) - np.repeat(beg, cnt)
rng = np.random.default_rng(11)
def deal():
    pi = np.empty(len(uni), int)
    for v in starts.values(): pi[v] = rng.permutation(v)
    t = pi[codes]; return order[beg[t] + np.minimum(rank, cnt[t]-1)]
t0 = time.time(); rows = []; lucky = tries = 0
for name, (cols, first, pos) in M.items():
    if any(c not in d for c in cols) or (Q == "pickup" and pos == "QB"): continue
    pos = [p for p in (pos.split() or POS) if len(P[p])]
    if not pos: continue
    b = walk_fast(B0, pos, first); C = np.column_stack([std(d[c].values.astype(float)) for c in cols]); n = walk_fast(np.column_stack([B0, C]), pos, first)
    ok = ~np.isnan(b) & score; g, e, w, k, l = *passes(b, n, ok),
    tot, lo, hi = rmse_gain(yv[ok], b[ok], n[ok], d.cl.values[ok]); null = []
    for _ in range(DRAWS):
        z = walk_fast(np.column_stack([B0, C[deal()]]), pos, first); null.append(grade(b, z, ok)); lucky += passes(b, z, ok)[0]; tries += 1
    rows.append(dict(metric=name, tested=f"{sea[ok].min()}-{sea[ok].max()}", n=ok.sum(), gain=tot, lo=lo, hi=hi, to2024=e, won=f"{w}/{k}", g2025=l, luck=np.mean(np.array(null) >= tot), passed=g, **{p: grade(b, n, ok & (d.position.values == p)) if p in pos else np.nan for p in POS}))
r = pd.DataFrame(rows).sort_values("gain", ascending=False); r.to_csv(os.path.join(HERE, "out", f"sweep_{Q}.csv"), index=False, float_format="%.4f")
b = walk_fast(B0, [p for p in POS if len(P[p])], 2015); ok = ~np.isnan(b) & score
print(f"=== {Q}: {len(r)} metrics, {ok.sum()} rows, typical miss {np.sqrt(((yv-b)[ok]**2).mean()):.3f}. Percent smaller typical miss. Luck passes the rule {lucky} of {tries} times ({100*lucky/tries:.0f}%)")
print(r.assign(**{c: r[c].round(2) for c in ("gain","lo","hi","to2024","g2025","luck","QB","RB","WR","TE")}).to_string(index=False)); print(f"{time.time()-t0:.0f}s")
