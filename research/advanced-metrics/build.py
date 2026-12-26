"""One row a player-game, with what was known once that game was over. ./build.py writes state/teamweek."""
import json, os
from concurrent.futures import ProcessPoolExecutor
import numpy as np, pandas as pd
from common import *

PB = ["game_id","play_id","season_type","week","posteam","defteam","yardline_100","half_seconds_remaining",
      "game_seconds_remaining","down","wp","play_type","yards_gained","qb_dropback","qb_kneel","qb_spike","qb_scramble",
      "air_yards","td_player_id","epa","sack","touchdown","two_point_attempt","complete_pass","passer_player_id",
      "receiver_player_id","rusher_player_id","pass","rush","pass_oe","fixed_drive"]

def season(y):
    st = rd("stats_player_week", y); st = st[(st.season_type == "REG") & st.player_id.notna()].copy()
    st["pts"] = (st.fantasy_points + st.fantasy_points_ppr) / 2
    team = st.groupby(["team","week"])[["targets","receiving_air_yards","carries","attempts"]].sum().add_prefix("t_").reset_index()
    keep = st[st.position.isin(POS + ["FB"])]
    g = keep[["player_id","season","week","team","opponent_team","position","pts","targets","receptions","receiving_air_yards",
              "carries","attempts","receiving_yards","rushing_yards","passing_yards","receiving_tds","rushing_tds","passing_tds"]].copy()
    g["epa"] = keep[["passing_epa","rushing_epa","receiving_epa"]].sum(axis=1)
    g["plays"] = keep[["attempts","sacks_suffered","carries","targets"]].sum(axis=1)
    g["fds"] = keep[["passing_first_downs","rushing_first_downs","receiving_first_downs"]].sum(axis=1)
    # snaps, and the games with snaps but no stat line: a real zero, and the box score leaves it out
    pl = rd("players")[["pfr_id","gsis_id"]].dropna().drop_duplicates("pfr_id")
    sn = rd("snap_counts", y); sn = sn[(sn.game_type == "REG")].merge(pl, left_on="pfr_player_id", right_on="pfr_id")
    sn = sn.rename(columns={"gsis_id":"player_id","offense_pct":"snap"})
    full = sn[["player_id","week","snap","offense_snaps"]].drop_duplicates(["player_id","week"])
    g = g.merge(full, on=["player_id","week"], how="left"); g["zero"] = 0
    miss = sn[(sn.offense_snaps > 0) & sn.position.isin(POS)]
    miss = miss[~miss.set_index(["player_id","week"]).index.isin(st.set_index(["player_id","week"]).index)]
    z = miss[["player_id","season","week","team","opponent","position","snap","offense_snaps"]].rename(columns={"opponent":"opponent_team"})
    fill = [c for c in g if c not in z]; z = z.assign(**{c: 0.0 for c in fill}); z["zero"] = 1
    g = pd.concat([g, z[g.columns]], ignore_index=True)
    g = g.merge(team, on=["team","week"], how="left")
    # expected points
    e = rd("ep_weekly", y); e["week"] = e.week.astype(int)
    e["xp"] = e.total_fantasy_points_exp - .5 * e.receptions_exp.fillna(0)
    e["xtd"] = e[["rec_touchdown_exp","rush_touchdown_exp","pass_touchdown_exp"]].sum(axis=1)
    g = g.merge(e[["player_id","week","xp","xtd"]].drop_duplicates(["player_id","week"]), on=["player_id","week"], how="left")
    g.loc[(g.zero == 1) | (g.plays == 0), ["xp","xtd"]] = g.loc[(g.zero == 1) | (g.plays == 0), ["xp","xtd"]].fillna(0)
    # play by play
    p = rd("play_by_play", y, columns=PB); p = p[(p.season_type == "REG") & (p.two_point_attempt != 1)]
    tg = p[p.receiver_player_id.notna() & p.air_yards.notna()].copy(); ca = p[p.rusher_player_id.notna() & (p.qb_kneel != 1)].copy()
    def add(df, who, name, mask=None, val=None):
        d = df if mask is None else df[mask]
        v = d.groupby([who,"week"]).size() if val is None else d.groupby([who,"week"])[val].sum()
        g[name] = g.set_index(["player_id","week"]).index.map(v.to_dict()); g[name] = g[name].fillna(0).astype(float)
    def tadd(df, name, mask):
        g["t_"+name] = g.set_index(["team","week"]).index.map(df[mask].groupby(["posteam","week"]).size().to_dict()); g["t_"+name] = g["t_"+name].fillna(0).astype(float)
    ez = tg.air_yards >= tg.yardline_100; add(tg,"receiver_player_id","ez",ez); tadd(tg,"ez",ez)
    c10 = ca.yardline_100 <= 10; add(ca,"rusher_player_id","c10",c10); tadd(ca,"c10",c10)
    c5 = ca.yardline_100 <= 5; add(ca,"rusher_player_id","c5",c5); tadd(ca,"c5",c5)
    dp = tg.air_yards >= 20; add(tg,"receiver_player_id","deep",dp)
    late = (tg.down == 3) | (tg.half_seconds_remaining <= 120); add(tg,"receiver_player_id","late",late); tadd(tg,"late",late)
    tg["lost_ay"] = tg.air_yards.clip(lower=0) * (tg.complete_pass != 1); add(tg,"receiver_player_id","lost_ay",val="lost_ay")
    td = p[(p.touchdown == 1) & p.td_player_id.notna() & (p.yards_gained >= 40)]; add(td,"td_player_id","longtd")
    add(ca,"rusher_player_id","scram",ca.qb_scramble == 1); add(ca,"rusher_player_id","design",ca.qb_scramble != 1)
    garb = (tg.wp < .05) | (tg.wp > .95); add(tg,"receiver_player_id","garb_t",garb); garb = (ca.wp < .05) | (ca.wp > .95); add(ca,"rusher_player_id","garb_c",garb)
    # charting by FTN, 2022 on
    if y >= 2022:
        f = rd("ftn_charting", y).rename(columns={"nflverse_game_id":"game_id","nflverse_play_id":"play_id"}).drop(columns=["season","week"])
        ft = tg.merge(f, on=["game_id","play_id"])
        one = ft.read_thrown == "1"; add(ft,"receiver_player_id","read1",one); tadd(ft,"read1",one)
        for n, c in dict(motion="is_motion", contest="is_contested_ball", catchable="is_catchable_ball", drop="is_drop", screen="is_screen_pass", pa="is_play_action").items():
            add(ft,"receiver_player_id",n,ft[c])
        add(ft,"receiver_player_id","contest_c",ft.is_contested_ball & (ft.complete_pass == 1))
        add(ft,"receiver_player_id","design_t",ft.read_thrown == "DES"); add(ft,"receiver_player_id","charted")
        add(p.merge(f,on=["game_id","play_id"]).query("is_interception_worthy"),"passer_player_id","intw")
        cf = ca.merge(f, on=["game_id","play_id"]); add(cf,"rusher_player_id","lightbox",cf.n_defense_box <= 6); add(cf,"rusher_player_id","boxed")
        pf = p[(p["pass"]==1)|(p["rush"]==1)].merge(f, on=["game_id","play_id"])
        tf = pf.groupby(["posteam","week"]).agg(motion_rate=("is_motion","mean"), pa_rate=("is_play_action","mean")).reset_index()
    # who was on the field, 2016 on. Since 2023 these files come out only after the season
    if 2016 <= y <= 2025:
        q = rd("pbp_participation", y, columns=["nflverse_game_id","play_id","offense_players","defense_man_zone_type"]).rename(columns={"nflverse_game_id":"game_id"})
        q = p[(p.qb_dropback == 1)].merge(q, on=["game_id","play_id"]); q = q[q.offense_players.fillna("") != ""]
        q["man"] = q.defense_man_zone_type == "MAN_COVERAGE"; q["zone"] = q.defense_man_zone_type == "ZONE_COVERAGE"
        x = q[["week","posteam","man","zone","offense_players"]].copy(); x["pid"] = x.offense_players.str.split(";"); x = x.explode("pid")
        for n, m in dict(route=None, route_m=x.man, route_z=x.zone).items(): add(x,"pid",n,m)
        g["t_route"] = g.set_index(["team","week"]).index.map(q.groupby(["posteam","week"]).size().to_dict())
        q["rp"] = q.complete_pass * .5 + .1 * q.yards_gained * q.complete_pass + 6 * ((q.touchdown == 1) & (q.complete_pass == 1))
        r = q[q.receiver_player_id.notna()]
        add(r[r.man],"receiver_player_id","rp_m",val="rp"); add(r[r.zone],"receiver_player_id","rp_z",val="rp")
        dm = q[q.man | q.zone].groupby(["defteam","week"]).man.agg(["sum","size"]).reset_index(); dm.columns = ["defteam","week","d_man","d_cov"]
    # Next Gen Stats and Pro Football Reference, weekly
    nr = rd("ngs_receiving"); nr = nr[(nr.season == y) & (nr.week > 0) & (nr.season_type == "REG")]
    nr = nr.assign(sep_n=nr.avg_separation*nr.targets, cush_n=nr.avg_cushion*nr.targets, yacoe_n=nr.avg_yac_above_expectation*nr.receptions, ng_t=nr.targets, ng_r=nr.receptions)
    g = g.merge(nr[["player_gsis_id","week","sep_n","cush_n","yacoe_n","ng_t","ng_r"]].rename(columns={"player_gsis_id":"player_id"}), on=["player_id","week"], how="left")
    nu = rd("ngs_rushing"); nu = nu[(nu.season == y) & (nu.week > 0) & (nu.season_type == "REG")]
    g = g.merge(nu.assign(ryoe=nu.rush_yards_over_expected, ng_c=nu.rush_attempts)[["player_gsis_id","week","ryoe","ng_c"]].rename(columns={"player_gsis_id":"player_id"}), on=["player_id","week"], how="left")
    if y >= 2018:
        a = rd("pfr_rush", y); a = a[a.game_type == "REG"].merge(pl, left_on="pfr_player_id", right_on="pfr_id")
        a = a.rename(columns={"gsis_id":"player_id","rushing_yards_before_contact":"ybc","rushing_yards_after_contact":"yac","rushing_broken_tackles":"brk","carries":"pf_c"})
        g = g.merge(a[["player_id","week","ybc","yac","brk","pf_c"]].drop_duplicates(["player_id","week"]), on=["player_id","week"], how="left")
        tb = a.groupby(["team","opponent","week"])[["ybc","pf_c"]].sum().reset_index()
        pa = rd("pfr_pass", y); pa = pa[pa.game_type == "REG"].groupby(["team","opponent","week"]).times_pressured.sum().reset_index()
        tb = tb.merge(pa, on=["team","opponent","week"], how="outer")
    # team games
    n = p[(p["pass"] == 1) | (p["rush"] == 1)]; n = n[(n.qb_kneel != 1) & (n.qb_spike != 1)]
    t = n.groupby(["posteam","defteam","week"]).agg(plays=("epa","size"), db=("qb_dropback","sum"), proe=("pass_oe","mean"), sacks=("sack","sum")).reset_index()
    for k, m in dict(pass_epa=n["pass"] == 1, rush_epa=n["rush"] == 1).items():
        t = t.merge(n[m].groupby(["posteam","week"]).epa.mean().rename(k).reset_index(), on=["posteam","week"], how="left")
    neu = n[n.wp.between(.2,.8) & (n.half_seconds_remaining > 120)].sort_values(["game_id","play_id"])
    neu = neu.assign(dt=-neu.groupby(["game_id","posteam","fixed_drive"]).game_seconds_remaining.diff()); neu = neu[neu.dt.between(1,60)]
    t = t.merge(neu.groupby(["posteam","week"]).dt.mean().rename("pace").reset_index(), on=["posteam","week"], how="left")
    if y >= 2022: t = t.merge(tf, on=["posteam","week"], how="left")
    if 2016 <= y <= 2025: t = t.merge(dm, on=["defteam","week"], how="left")
    if y >= 2018: t = t.merge(tb.rename(columns={"team":"posteam","opponent":"defteam","pf_c":"tb_c","ybc":"tb_ybc"}), on=["posteam","defteam","week"], how="left")
    t["season"] = y
    # points allowed to each position
    pp = g.groupby(["opponent_team","week","position"]).pts.sum().unstack().reindex(columns=POS).add_prefix("pa_").reset_index().rename(columns={"opponent_team":"defteam"})
    t = t.merge(pp, on=["defteam","week"], how="left")
    g["position"] = g.position.replace("FB","RB")
    return g, t

def ew(df, cols, by, hl):
    """Weighted average through this game: newest counts 1, a game hl back counts a half. Gaps are skipped."""
    x = df[cols].astype(float); k = df[by].values; out = np.full(x.shape, np.nan); a = .5 ** (1 / hl)
    v = x.values; num = np.zeros(v.shape[1]); den = np.zeros(v.shape[1]); prev = None
    for i in range(len(v)):
        if k[i] != prev: num[:] = 0; den[:] = 0; prev = k[i]
        ok = ~np.isnan(v[i]); num *= a; den *= a; num[ok] += v[i][ok]; den[ok] += 1
        out[i] = np.where(den > 0, num / np.where(den > 0, den, 1), np.nan)
    return pd.DataFrame(out, df.index, cols)

def sched():
    s = rd("games"); s = s[(s.game_type == "REG") & (s.season >= 2014)]
    h = s.assign(team=s.home_team, opp=s.away_team, imp=s.total_line/2+s.spread_line/2, spread=s.spread_line, rest=s.home_rest, home=1, qb=s.home_qb_id)
    a = s.assign(team=s.away_team, opp=s.home_team, imp=s.total_line/2-s.spread_line/2, spread=-s.spread_line, rest=s.away_rest, home=0, qb=s.away_qb_id)
    t = pd.concat([h, a])[["season","week","team","opp","imp","spread","rest","home","qb","total_line"]]
    fix = {"OAK":"LV","SD":"LAC","STL":"LA"}; t["team"] = t.team.replace(fix); t["opp"] = t.opp.replace(fix)
    return t.sort_values(["team","season","week"]).reset_index(drop=True)

def done(x): return x[(x.season < 2026) | (x.week <= 15)].reset_index(drop=True)     # 2026 stops at its last finished week

def main():
    ys = range(2014, last_season() + 1)
    with ProcessPoolExecutor(4) as ex: parts = list(ex.map(season, ys))
    g = pd.concat([a for a, _ in parts], ignore_index=True); t = pd.concat([b for _, b in parts], ignore_index=True)
    g, t = done(g), done(t)
    fix = {"OAK":"LV","SD":"LAC","STL":"LA"}
    for c in ("team","opponent_team"): g[c] = g[c].replace(fix)
    for c in ("posteam","defteam"): t[c] = t[c].replace(fix)
    s = done(sched()); g = g.merge(s[["season","week","team","imp"]], on=["season","week","team"], how="left")
    g = g.sort_values(["player_id","season","week"]).drop_duplicates(["player_id","season","week"]).reset_index(drop=True)
    num = [c for c in g.columns if c not in ("player_id","season","week","team","opponent_team","position")]
    E = ew(g, num, "player_id", HL); L = ew(g, num, "player_id", 12); early = g.season <= 2024
    f = g[["player_id","season","week","team","opponent_team","position","pts","xp","snap","zero","targets","carries"]].copy()
    f["n"] = g.groupby("player_id").cumcount() + 1
    f["usual"], f["u_xp"], f["u_snap"], f["u_imp"] = E.pts, E.xp, E.snap, E.imp
    last2 = g.groupby("player_id").snap.transform(lambda x: x.rolling(2, 1).mean()); f["d_snap"] = last2 - E.snap
    r = lambda a, b, S=E: (S[a] / S[b].where(S[b] > 0))
    f["tgt_sh"], f["ay_sh"], f["car_sh"] = r("targets","t_targets"), r("receiving_air_yards","t_receiving_air_yards"), r("carries","t_carries")
    f["u_tgt"], f["u_car"] = E.targets, E.carries
    def rate(a, b, k, S=L):   # pulled toward his position's rate, by k of whatever is counted
        d = g[early & g[b].notna() & g[a].notna()]; pr = d.groupby("position")[a].sum() / d.groupby("position")[b].sum()
        p0 = g.position.map(pr); return (S[a] + k * p0) / (S[b] + k)
    # efficiency and luck
    f["epa_play"] = rate("epa","plays",5); f["fd_play"] = rate("fds","plays",5)
    f["td_luck"] = E.receiving_tds + E.rushing_tds + E.passing_tds - E.xtd
    f["xp_gap"] = E.xp - E.pts; f["longtd"] = L.longtd; f["lost_ay"] = E.lost_ay
    # where the chances come
    f["ez"], f["ez_sh"] = E.ez, L.ez / (L.t_ez + .5)
    f["c10"], f["c5"], f["c5_sh"] = E.c10, E.c5, L.c5 / (L.t_c5 + .5)
    f["hvt"] = E.targets + E.c10; f["late_sh"] = L.late / (L.t_late + 2); f["deep"] = E.deep
    f["scram"], f["design"] = E.scram, E.design; f["garb"] = L.garb_t + L.garb_c
    # charting
    f["read1_sh"] = L.read1 / (L.t_read1 + 2)
    for a, k in dict(contest=3, catchable=3, drop=3, motion=3, screen=3, pa=3, design_t=3).items(): f["ch_" + a] = rate(a, "charted", k)
    f["contest_catch"] = rate("contest_c","contest",3); f["intw"] = rate("intw","attempts",20); f["lightbox"] = rate("lightbox","boxed",5)
    # routes
    f["route_sh"] = r("route","t_route"); f["tprr"] = rate("targets","route",15); f["yprr"] = rate("receiving_yards","route",15)
    f["man_edge"] = rate("rp_m","route_m",25) - rate("rp_z","route_z",25)
    f.loc[~(L.route_m + L.route_z > 0), "man_edge"] = np.nan    # no coverage labels before 2018
    # tracking
    f["sep"], f["cush"], f["yacoe"] = rate("sep_n","ng_t",5), rate("cush_n","ng_t",5), rate("yacoe_n","ng_r",5)
    f["ryoe"], f["yac_c"], f["brk_c"], f["ybc_c"] = rate("ryoe","ng_c",10), rate("yac","pf_c",10), rate("brk","pf_c",10), rate("ybc","pf_c",10)
    f["sd"] = g.groupby("player_id").pts.transform(lambda x: x.rolling(17, 4).std())
    f["bustrate"] = ew(g.assign(b=(g.pts < 5) * 1.0), ["b"], "player_id", 8).b
    # season so far
    k = [g.player_id, g.season]; f["gp"] = g.groupby(k).cumcount() + 1
    for a, b in dict(ppg="pts", xppg="xp", snap_s="snap", ).items(): f[a] = g[b].groupby(k).cumsum() / f.gp
    # who he is
    pl = rd("players").drop_duplicates("gsis_id").set_index("gsis_id")
    b = pd.to_datetime(f.player_id.map(pl.birth_date)); f["age"] = f.season + 8/12 - (b.dt.year + b.dt.month / 12)
    f["pick"] = np.log(f.player_id.map(pl.draft_pick).astype(float).fillna(260).clip(upper=260)); f["exp"] = f.season - f.player_id.map(pl.rookie_season).astype(float)
    f["rookie"] = (f.exp == 0) * 1.0; f["name"] = f.player_id.map(pl.display_name)
    save(f, "state")
    # teams: attack and defence, through this game
    t["press"] = t.times_pressured / t.db; t["man"] = t.d_man / t.d_cov; t["tybc"] = t.tb_ybc / t.tb_c; t["sackr"] = t.sacks / t.db
    lg = t.groupby("season")[["pa_QB","pa_RB","pa_WR","pa_TE"]].transform("mean")
    o = t.sort_values(["posteam","season","week"]).reset_index(drop=True)
    off = o[["posteam","season","week"]].join(ew(o, ["plays","proe","pace","press","tybc","motion_rate","pa_rate","sackr","pass_epa","rush_epa"], "posteam", 8).add_prefix("o_")).rename(columns={"posteam":"team"})
    d = t.sort_values(["defteam","season","week"]).reset_index(drop=True)
    # points allowed, less what this opponent's position usually scores
    own = t.sort_values(["posteam","season","week"]).reset_index(drop=True); w = ew(own, ["pa_"+p for p in POS], "posteam", 8)
    w = w.groupby(own.posteam).shift(1); w.columns = ["ex_"+p for p in POS]; own = own[["posteam","season","week"]].join(w)
    d = d.merge(own, on=["posteam","season","week"], how="left")
    for q in POS: d["adj_"+q] = d["pa_"+q] - d["ex_"+q]
    df = d[["defteam","season","week"]].join(ew(d, ["press","tybc","man","sackr","pass_epa","rush_epa","proe","plays","pace"]+["pa_"+q for q in POS]+["adj_"+q for q in POS], "defteam", 16).add_prefix("d_")).rename(columns={"defteam":"team"})
    save(off, "off"); save(df, "def"); save(s, "sched")
    mates(f, g, s)

def mates(f, g, s):
    """Work left behind by teammates who are out this week but weren't lately, and the work of those coming back."""
    ys = range(2014, last_season() + 1); fix = {"OAK":"LV","SD":"LAC","STL":"LA","ARZ":"ARI","BLT":"BAL","CLV":"CLE","HST":"HOU","SL":"LA"}
    out = set(); ros = {}
    for y in ys:
        i = rd("injuries", y); i = i[(i.game_type == "REG") & i.report_status.isin(["Out","Doubtful"])]
        out |= set(zip(i.gsis_id, i.season.astype(int), i.week.astype(int)))
        r = rd("roster_weekly", y, columns=["season","week","team","gsis_id","status","game_type"]); r = r[(r.game_type == "REG") & r.gsis_id.notna()]
        r["team"] = r.team.replace(fix)
        ros.update({(a, int(b), int(c)): (e, h) for a, b, c, e, h in zip(r.gsis_id, r.season, r.week, r.team, r.status)})
    f = f[["player_id","season","week","team","tgt_sh","car_sh"]]
    def off(pid, y, w, tm): r = ros.get((pid, y, w)); return r is None or r[0] != tm or r[1] not in ("ACT","INA")
    rows = []
    played = set(zip(f.player_id, f.season, f.week, f.team)); by = {k: v for k, v in f.groupby(["season","team"])}
    for (y, tm), sc in s.groupby(["season","team"]):
        hist = by.get((y, tm)); prev = by.get((y-1, tm))
        if hist is None: continue
        wk = sc.week.tolist()
        for j, w in enumerate(wk):
            past = wk[max(0, j-4):j]
            if not past: continue
            c = pd.concat([x for x in (prev, hist[hist.week < w]) if x is not None]).drop_duplicates("player_id", keep="last")
            c = c[(c.tgt_sh.fillna(0) > .05) | (c.car_sh.fillna(0) > .1)]
            ww = np.array([.5 ** ((len(past)-1-i)/HL) for i in range(len(past))]); ww /= ww.sum()
            for pid, ts, cs in zip(c.player_id, c.tgt_sh, c.car_sh):
                miss = sum(b for a, b in zip(past, ww) if (pid, y, a, tm) not in played)
                # A week's roster file is saved after its games: 22% of the men it has on reserve had played that week.
                # So the roster counts only if it already had him off the team or inactive the week before (leak.py).
                # 2015's file repeats each man's last status of the season in every week: frames.py leaves that season blank.
                gone = 1.0 if (pid, y, w) in out or (off(pid, y, w, tm) and off(pid, y, w-1, tm)) else 0.0
                tue = 1.0 if (pid, y, past[-1], tm) not in played else 0.0    # Tuesday knows only who missed the last game
                if abs(gone - miss) > .01 or abs(tue - miss) > .01: rows.append((y, w, tm, pid, 0 if ts != ts else ts, 0 if cs != cs else cs, gone - miss, tue - miss))
    m = pd.DataFrame(rows, columns=["season","week","team","mate","ts","cs","d","d_tue"]); save(m, "mates")

if __name__ == "__main__": main()
