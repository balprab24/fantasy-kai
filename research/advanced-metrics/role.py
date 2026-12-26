"""The metrics the owner had already tested, on the same scale as sweep.py: each alone on top of points (and the line, or last season)."""
from engine import *
n = {"start":3,"pickup":3,"trade":3,"playoffs":3,"risk":3}[Q]; S0 = B0[:, :1+n]; pos = [p for p in POS if len(P[p])]; b = walk_fast(S0, pos, 2015); ok = ~np.isnan(b) & score
L = {"Snap share and its last two games":["u_snap","d_snap"], "Target share":["tgt_sh"], "Air yards share":["ay_sh"], "Carry share":["car_sh"], "Expected points":["u_xp"] + (["xppg"] if "xppg" in d and Q in ("trade","playoffs") else []), "Role, all together":ROLE + (["xppg"] if Q in ("trade","playoffs") else ["snap","xp"] if Q == "pickup" else [])}
if Q in ("start","risk"):
    u = walk_fast(B0[:, :2], pos, 2015); L = {"Betting line":None, **L}
rows = []
for k, c in L.items():
    x, y = (u, b) if c is None else (b, walk_fast(np.column_stack([S0] + [std(d[q].values.astype(float)) for q in c]), pos, 2015))
    g, e, w, m, l = passes(x, y, ok); t, lo, hi = rmse_gain(yv[ok], x[ok], y[ok], d.cl.values[ok]); rows.append(dict(metric=k, gain=t, lo=lo, hi=hi, won=f"{w}/{m}", g2025=l, passed=g)); print(f"{Q:9s} {k:36s} {t:+.2f}% ({lo:+.2f} to {hi:+.2f}) {w} of {m}, 2025 {l:+.2f}%")
pd.DataFrame(rows).to_csv(os.path.join(HERE,"out",f"role_{Q}.csv"), index=False, float_format="%.4f")
