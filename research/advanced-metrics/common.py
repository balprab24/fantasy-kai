"""Shared pieces: where the files are, the 2026 lock, weighted averages, regressions, error bars."""
import os, subprocess, sys
import numpy as np, pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = subprocess.check_output(["git", "-C", HERE, "rev-parse", "--show-toplevel"], text=True).strip()
D = os.path.join(ROOT, ".cache", "metrics")
POS = ["QB", "RB", "WR", "TE"]
HL = 4          # half-life in games, the repo's "usual points"

def unlocked():
    """2026 opens only once the pass mark is committed, unchanged."""
    f = "research/advanced-metrics/PASS-MARK.md"
    ok = subprocess.run(["git", "-C", ROOT, "ls-files", "--error-unmatch", f], capture_output=True).returncode == 0
    return ok and subprocess.run(["git", "-C", ROOT, "diff", "--quiet", "HEAD", "--", f]).returncode == 0

def last_season():
    if os.environ.get("KAI_2026") == "1":
        if not unlocked(): sys.exit("PASS-MARK.md is not committed: 2026 stays closed")
        return 2026
    return 2025

def rd(name, y=None, **k):
    p = os.path.join(D, f"{name}_{y}.parquet" if y else f"{name}.parquet")
    if not y and last_season() == 2026: p = os.path.join(D, f"{name}_2026.parquet")
    d = pd.read_parquet(p, **k)
    if not y and "season" in d: d = d[d.season <= last_season()]
    return d

def table(name): return pd.read_parquet(os.path.join(D, f"{name}{'_2026' if last_season()==2026 else ''}.built.parquet"))
def save(df, name): df.to_parquet(os.path.join(D, f"{name}{'_2026' if last_season()==2026 else ''}.built.parquet"))

def ridge(X, y, Xt, lam=1.0, w=None):
    """Standardised ridge with a free intercept; missing values become the training mean."""
    X, Xt = np.asarray(X, float), np.asarray(Xt, float); y = np.asarray(y, float)
    m = np.where(np.isfinite(X).any(0), np.nan_to_num(np.nansum(X, 0) / np.maximum(np.isfinite(X).sum(0), 1)), 0)
    X = np.where(np.isnan(X), m, X); Xt = np.where(np.isnan(Xt), m, Xt)
    s = X.std(0); s[s < 1e-9] = 1
    A = (X - m) / s; b0 = y.mean()
    b = np.linalg.solve(A.T @ A + lam * np.eye(A.shape[1]), A.T @ (y - b0))
    return b0 + (Xt - m) / s @ b, b

def boot(groups, stat, n=1000, seed=7):
    """95% range of stat(weights) with whole groups redrawn. groups: a code per row."""
    codes, u = pd.factorize(groups); r = np.random.default_rng(seed)
    out = [stat(np.bincount(r.integers(0, len(u), len(u)), minlength=len(u))[codes]) for _ in range(n)]
    return np.nanpercentile(out, [2.5, 97.5])

def rmse_gain(y, base, new, groups, n=1000):
    """Percent smaller RMSE, with a 95% range (fast: sums per group)."""
    codes, u = pd.factorize(groups); k = len(u)
    a = np.bincount(codes, (y - base) ** 2, k); b = np.bincount(codes, (y - new) ** 2, k)
    r = np.random.default_rng(7); W = r.multinomial(k, np.ones(k) / k, n)
    g = 100 * (1 - np.sqrt((W @ b) / (W @ a)))
    return 100 * (1 - np.sqrt(b.sum() / a.sum())), *np.percentile(g, [2.5, 97.5])

def walk(df, y, feats, seasons, first, lam=1.0, by=True):
    """Each season predicted by a fit on `first` up to the season before it, a fit a position (or pooled, with position in it)."""
    out = pd.Series(np.nan, df.index); d = df[df[y].notna()]
    for s in seasons:
        for p in (POS if by else [None]):
            a = d[(d.season >= first) & (d.season < s)]; b = df[df.season == s]
            if p: a, b = a[a.position == p], b[b.position == p]
            if len(b) == 0 or len(a) < 50: continue
            if p: X, Z = a[feats], b[feats]
            else: X, Z = [q[feats].assign(**{k: (q.position == k)*1. for k in POS[:3]}) for q in (a, b)]
            out[b.index] = ridge(X, a[y], Z, lam)[0]
    return out
ROLE = ["u_snap","d_snap","u_xp","tgt_sh","ay_sh","car_sh"]
LINE = ["cut","raise_"]
