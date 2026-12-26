"""weekly: a row a game, with what was known before it. decide: a row a player after each week, with what came next."""
import json
from common import *

def asof(x, t, by, pre):
    t = t.assign(k=t.season*100+t.week).drop(columns=["season","week"]).rename(columns={"team":by}).sort_values("k")
    x["k"], t["k"] = x.k.astype("int64"), t.k.astype("int64")
    return pd.merge_asof(x.sort_values("k"), t, on="k", by=by, allow_exact_matches=False)

def context(x, s, off, de, m, f):
    """x has player_id, position, season, week (the coming one), team."""
    x = x.merge(s, on=["season","week","team"], how="inner"); x["k"] = x.season*100 + x.week
    x = asof(x, off, "team", "o_"); x = asof(x, de, "opp", "d_")
    x["d_pos"] = np.select([x.position == q for q in POS], [x["d_pa_"+q] for q in POS]); x["d_adj"] = np.select([x.position == q for q in POS], [x["d_adj_"+q] for q in POS])
    x["d_epa"] = np.where(x.position == "RB", x.d_rush_epa, x.d_pass_epa)
    x["line"] = x.imp - x.u_imp; x["cut"] = x.line.clip(upper=0); x["raise_"] = x.line.clip(lower=0)
    x["short"] = (x.rest <= 5) * 1.0; x["rested"] = (x.rest >= 10) * 1.0
    x["press_mu"] = x.o_press + x.d_press; x["block_mu"] = x.o_tybc + x.d_tybc
    x["man_mu"] = x.man_edge * (x.d_man - x.groupby(["season","week"]).d_man.transform("mean")) * x.u_tgt
    # teammates: work freed by those out, and taken back by those returning
    p = m.assign(gone=m.d.clip(lower=0), back=(-m.d).clip(lower=0))
    for a, b in (("t","ts"),("c","cs")):
        for h in ("gone","back"):
            v = p[p.mate.map(f.drop_duplicates("player_id").set_index("player_id").position) == "RB"] if a == "c" else p
            tot = (v[h]*v[b]).groupby([v.season,v.week,v.team]).sum(); own = (v[h]*v[b]).groupby([v.season,v.week,v.team,v.mate]).sum()
            x[f"{h}_{a}"] = pd.Series(x.set_index(["season","week","team"]).index.map(tot.to_dict()), x.index).fillna(0).astype(float) - pd.Series(x.set_index(["season","week","team","player_id"]).index.map(own.to_dict()), x.index).fillna(0).astype(float)
    x["gone"] = np.where(x.position == "RB", x.gone_c, x.gone_t); x["back"] = np.where(x.position == "RB", x.back_c, x.back_t)
    if "d_tue" in m: y = context(x[["player_id","position","season","week","team"]+["u_imp","man_edge","u_tgt"]], s, off, de, m.drop(columns=["d","d_tue"]).assign(d=m.d_tue), f).set_index(["player_id","season","week"]); x = x.join(y[["gone","back"]].add_suffix("_tue"), on=["player_id","season","week"])
    if "d_tue" in m: x.loc[x.season <= 2015, ["gone","back"]] = np.nan      # nobody can say who was out in 2015: see build.py
    return x.drop(columns=["k"])

def main():
    f, off, de, s, m = [table(n) for n in ("state","off","def","sched","mates")]
    st = [c for c in f if c not in ("player_id","season","week","team","opponent_team","position","pts","xp","snap","zero","targets","carries","name")]
    # weekly: last game's state, moved to this game
    w = f[["player_id","name","season","week","team","position","pts","zero"]].copy(); w[st] = f.groupby("player_id")[st].shift(1)
    new = f.groupby(["player_id","season"]).cumcount() == 0
    w.loc[new, ["gp","ppg","xppg","snap_s"]] = np.nan
    for c in ("age","exp","rookie","pick"): w[c] = f[c]
    w["missed"] = (~new & ((f.week - f.groupby("player_id").week.shift(1)) > 2)) * 1.0
    w = context(w, s, off, de, m, f); save(w, "weekly")
    # decide: after each week, players who played that week or the one before
    end = lambda y: np.where(y >= 2021, 17, 16)
    r = f.assign(at=f.week); rows = pd.concat([r, r.assign(at=r.week + 1)]); rows = rows[rows["at"] <= 17].sort_values(["player_id","season","at","week"]).drop_duplicates(["player_id","season","at"], keep="last")
    x = rows.rename(columns={"week":"last"}).reset_index(drop=True)
    G = f[["player_id","season","week","pts"]]; tg = s[["season","week","team","opp"]]
    base = x[["player_id","season","at","team","position"]].copy(); base["i"] = x.index
    j = base.merge(G, on=["player_id","season"]); j = j[(j.week > j["at"]) & (j.week <= end(j.season))].sort_values(["i","week"])
    j["r"] = j.groupby("i").cumcount(); a = j[j.r < 4].groupby("i").pts.agg(["mean","size"]); x["next4"], x["n4"] = a["mean"], a["size"]
    b = j.groupby("i").pts.agg(["mean","size"]); x["ros"], x["nros"] = b["mean"], b["size"]
    po = j[j.week > end(j.season) - 3].groupby("i").pts.agg(["mean","size"]); x["po"], x["npo"] = po["mean"], po["size"]
    # his team's next three and four games, a missed one counts zero
    q = base.merge(tg, on=["season","team"]); q = q[(q.week > q["at"]) & (q.week <= end(q.season))].merge(G, on=["player_id","season","week"], how="left").sort_values(["i","week"])
    q["r"] = q.groupby("i").cumcount(); q["p0"] = q.pts.fillna(0)
    for n in (3, 4): z = q[q.r < n].groupby("i").p0.agg(["mean","size"]); x[f"cal{n}"] = z["mean"].where(z["size"] == n)
    # schedule ahead: what each opponent has given his position by now, fantasy playoffs and all the rest
    q["k"] = q.season*100 + q["at"] + .5; dd = de.assign(k=(de.season*100+de.week).astype(float)).drop(columns=["season","week"]).rename(columns={"team":"opp"}).sort_values("k")
    q = pd.merge_asof(q.sort_values("k"), dd, on="k", by="opp"); q["da"] = np.select([q.position == p for p in POS], [q["d_adj_"+p] for p in POS])
    x["sos"] = q.groupby("i").da.mean(); x["sos_po"] = q[q.week > end(q.season) - 3].groupby("i").da.mean(); x["sos3"] = q[q.r < 3].groupby("i").da.mean()
    # rostered and started on Sleeper: `own` is before this week's games, `own1` before next week's
    ids = pd.concat([rd("roster_weekly", y, columns=["gsis_id","sleeper_id"]) for y in range(2020, last_season()+1)]).dropna().drop_duplicates("sleeper_id").set_index("sleeper_id").gsis_id
    ow = []
    for y in range(2020, last_season()+1):
        for k in range(1, 19):
            p = os.path.join(D, "sleeper", f"owned_{y}_{k}.json")
            for a, v in ((json.load(open(p)) or {}) if os.path.exists(p) else {}).items(): ow.append((ids.get(a), y, k, v.get("owned"), v.get("started")))
    ow = pd.DataFrame(ow, columns=["player_id","season","at","own","start"]).dropna(subset=["player_id"]).drop_duplicates(["player_id","season","at"])
    have = set(zip(ow.season, ow["at"])); x = x.merge(ow, on=["player_id","season","at"], how="left").merge(ow.assign(at=ow["at"]-1).rename(columns={"own":"own1","start":"start1"}), on=["player_id","season","at"], how="left")
    known = pd.Series(list(zip(x.season, x["at"])), x.index).isin(have); x.loc[known, ["own","start"]] = x.loc[known, ["own","start"]].fillna(0)
    known = pd.Series(list(zip(x.season, x["at"]+1)), x.index).isin(have); x.loc[known, ["own1","start1"]] = x.loc[known, ["own1","start1"]].fillna(0)
    # next season
    ny = f[f.week <= end(f.season)].groupby(["player_id","season"]).pts.agg(["mean","size"]).reset_index(); ny["season"] -= 1
    x = x.merge(ny.rename(columns={"mean":"nxt","size":"nnxt"}), on=["player_id","season"], how="left")
    prev = ny.assign(season=ny.season+2).rename(columns={"mean":"last_ppg","size":"last_n"}); x = x.merge(prev, on=["player_id","season"], how="left")
    c = context(x.assign(week=x["at"]+1).drop(columns=["opponent_team"]), s, off, de, m, f)[["player_id","season","at","gone","back","gone_tue","back_tue","line","d_adj","o_proe","o_pace","o_plays","o_press","o_tybc","o_motion_rate","o_pa_rate","press_mu","man_mu"]]
    save(x.merge(c, on=["player_id","season","at"], how="left"), "decide")
main()
