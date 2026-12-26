"""The questions, the metrics and the season by season fits that sweep.py and step.py share. First argument: the question."""
import time, warnings; warnings.filterwarnings("ignore")
from common import *
Q = sys.argv[1]
# name: columns, first season with data, positions
M = {
 "Man and zone split x this opponent's man rate": (["man_mu"],2018,"WR TE RB"), "Man and zone split, on its own": (["man_edge"],2018,"WR TE RB"),
 "First-read share": (["read1_sh"],2022,"WR TE RB"), "Route share": (["route_sh"],2016,"WR TE RB"), "Targets per route run": (["tprr"],2016,"WR TE RB"), "Yards per route run": (["yprr"],2016,"WR TE RB"),
 "Team motion rate": (["o_motion_rate"],2022,""), "His targets on motion plays": (["ch_motion"],2022,"WR TE RB"),
 "Contested targets": (["ch_contest"],2022,"WR TE"), "Contested catch rate": (["contest_catch"],2022,"WR TE"), "Catchable target rate": (["ch_catchable"],2022,"WR TE RB"), "Drop rate": (["ch_drop"],2022,"WR TE RB"),
 "Screen share": (["ch_screen"],2022,"WR TE RB"), "Play-action share": (["ch_pa","o_pa_rate"],2022,""), "Designed targets": (["ch_design_t"],2022,"WR TE RB"),
 "Pass rush against blocking": (["press_mu"],2018,"QB WR TE"), "Run blocking against the front": (["block_mu"],2018,"RB"),
 "Teammates out": (["gone"],2015,"RB WR TE"), "Teammates coming back": (["back"],2015,"RB WR TE"), "Teammates out and coming back": (["gone","back"],2015,"RB WR TE"), "Teammates out and back, as known Tuesday": (["gone_tue","back_tue"],2015,"RB WR TE"),
 "End zone targets": (["ez","ez_sh"],2015,"WR TE RB"), "Goal line carries": (["c10","c5_sh"],2015,"RB QB"), "High-value touches": (["hvt"],2015,"RB"), "Third down and two-minute targets": (["late_sh"],2015,"RB WR TE"),
 "Deep targets": (["deep"],2015,"WR TE"), "Air yards that fell incomplete": (["lost_ay"],2015,"WR TE"), "Touchdowns over expected": (["td_luck"],2015,""), "Long touchdowns": (["longtd"],2015,""),
 "Work in blowouts": (["garb"],2015,"RB WR TE"), "Scrambles and designed runs": (["scram","design"],2015,"QB"), "Interception-worthy throws": (["intw"],2022,"QB"), "Light boxes": (["lightbox"],2022,"RB"),
 "Team pass rate over expected": (["o_proe"],2015,""), "Team pace and plays": (["o_pace","o_plays"],2015,""), "Opponent's pace and pass rate faced": (["d_pace","d_proe"],2015,""),
 "Short week or extra rest": (["short","rested"],2015,""), "Home": (["home"],2015,""), "Point spread": (["spread"],2015,""),
 "Separation and cushion": (["sep","cush"],2016,"WR TE"), "Yards after catch over expected": (["yacoe"],2016,"WR TE RB"), "Rush yards over expected": (["ryoe"],2018,"RB"),
 "Yards after contact, broken tackles": (["yac_c","brk_c"],2018,"RB"), "Yards before contact": (["ybc_c"],2018,"RB"),
 "Points the opponent allows, adjusted": (["d_adj"],2015,""), "Opponent EPA": (["d_epa"],2015,""), "His own EPA": (["epa_play"],2015,""), "First downs a play": (["fd_play"],2015,""),
 "Age": (["age"],2015,""), "Draft pick": (["pick"],2015,""), "Age and draft pick": (["age","pick"],2015,""), "Ups and downs": (["sd","bustrate"],2015,""),
 "Expected less actual points": (["gap"],2015,""), "Schedule: rest of season": (["sos"],2015,""), "Schedule: next three games": (["sos3"],2015,""), "Schedule: fantasy playoffs": (["sos_po"],2015,""),
}
if Q in ("start","risk"):
    d = table("weekly"); d = d[(d.season >= 2015) & (d.n >= 3)].copy(); d["gap"] = d.u_xp - d.usual
    if Q == "start": d = d[(d.usual >= 5)]; d["y"] = d.pts; B = ["usual","cut","raise_"] + ROLE + ["epa_play"]
    else: d = d[d.usual.between(8,16)]; d["y"] = (d.pts < 5) * 1.0; B = ["usual","cut","raise_"] + ROLE
    d["cl"] = d.season*100 + d.week
else:
    d = table("decide"); d = d[(d.season >= 2015) & (d["last"] == d["at"])].copy(); d["gap"] = d.xppg - d.ppg; d["week"] = d["at"]; d["cl"] = d.player_id + d.season.astype(str)
    if Q == "pickup": d = d[(d.position != "QB") & d["at"].between(2,13) & ((d.usual < 11) | (d.own < 50))]; d["y"] = d.cal3; B = ["usual","ppg","pts","snap","xp"] + ROLE
    if Q == "trade": d = d[(d.gp >= 4) & d["at"].between(4,12) & (d.ppg >= 8)]; d["y"] = d.ros; B = ["ppg","usual","last_ppg","xppg"] + ROLE
    if Q == "playoffs": d = d[(d.gp >= 4) & d["at"].between(8,13) & (d.ppg >= 8)]; d["y"] = d.po; B = ["ppg","usual","last_ppg","xppg"] + ROLE
d = d[d.y.notna()].sort_values(["position","season"]).reset_index(drop=True); score = (d.own < 50).values & (d.season >= 2020).values if Q == "pickup" else np.ones(len(d), bool)
def std(v): m = np.nanmean(v[d.season.values <= 2024]); s = np.nanstd(v[d.season.values <= 2024]) or 1; return np.nan_to_num((v - m) / s)
yv = d.y.values; P = {p: np.flatnonzero(d.position.values == p) for p in POS}; sea = d.season.values
B0 = np.column_stack([np.ones(len(d))] + [std(d[c].values.astype(float)) for c in B])
def walk_fast(X, pos, first):
    o = np.full(len(d), np.nan); S0 = max(first + (1 if first > 2015 else 3), 2018)
    for p in pos:
        ix = P[p]; A = X[ix]; y = yv[ix]; s = sea[ix]; G = {}
        for q in range(first, last_season() + 1): m = s == q; a = A[m]; G[q] = (a.T @ a, a.T @ y[m])
        for q in range(S0, last_season() + 1):
            g = sum(G[r][0] for r in range(first, q)); h = sum(G[r][1] for r in range(first, q)); m = s == q
            o[ix[m]] = A[m] @ np.linalg.solve(g + np.diag([0.] + [1.]*(A.shape[1]-1)), h)
    return o
def grade(b, n, ix): return 100 * (1 - np.sqrt(((yv[ix]-n[ix])**2).sum() / ((yv[ix]-b[ix])**2).sum()))
def passes(b, n, ok):
    e = grade(b, n, ok & (sea <= 2024)); ss = [q for q in np.unique(sea[ok]) if q <= 2024]; w = sum(grade(b, n, ok & (sea == q)) > 0 for q in ss); l = grade(b, n, ok & (sea == 2025))
    return e > 0 and w > len(ss)/2 and l > 0, e, w, len(ss), l
