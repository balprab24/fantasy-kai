"""Does the table say what it claims? Prints, and exits 1 on a broken rule."""
from common import *
f = table("state"); m = table("mates"); s = table("sched"); d = table("def"); bad = 0
def ok(n, c, x=""):
    global bad; bad += not c; print("ok  " if c else "BAD ", n, x)
ok("one row a player-game", not f.duplicated(["player_id","season","week"]).any(), len(f))
ok("no season past the lock", f.season.max() == last_season(), int(f.season.max()))
# recompute one player's usual points by hand, from nflverse's own numbers
st = pd.concat([rd("stats_player_week", y, columns=["player_id","player_display_name","season","week","season_type","fantasy_points","fantasy_points_ppr"]) for y in (2022,2023)])
x = st[(st.player_display_name == "Amon-Ra St. Brown") & (st.season_type == "REG")].sort_values(["season","week"])
pid = x.player_id.iloc[0]; a = f[(f.player_id == pid)]; h = a[a.season <= 2023].pts.values[::-1]; w = .5 ** (np.arange(len(h)) / 4)
ok("usual points by hand", abs((h*w).sum()/w.sum() - a[a.season <= 2023].usual.iloc[-1]) < 1e-9, round((h*w).sum()/w.sum(), 3))
ok("his points are nflverse's", np.allclose(a[a.season.isin([2022,2023])].pts.values, ((x.fantasy_points+x.fantasy_points_ppr)/2).values))
print("coverage by season (share of WR rows with a value):")
c = ["u_xp","u_snap","sep","read1_sh","route_sh","man_edge","brk_c","age","ez_sh"]
print(f[f.position == "WR"].groupby("season")[c].agg(lambda v: round(v.notna().mean(), 2)).to_string())
print("ranges:"); print(f[f.season >= 2018][["usual","u_xp","tgt_sh","car_sh","route_sh","tprr","yprr","man_edge","read1_sh","ch_contest","contest_catch","ez_sh","c5_sh","age","pick","sd"]].describe().loc[["mean","min","50%","max"]].round(3).T.to_string())
z = f[f.zero == 1]; print("snap-only zero games by season:", z.groupby("season").size().to_dict(), "| with 8+ usual points:", int((z.usual >= 8).sum()))
n = f.drop_duplicates("player_id").set_index("player_id").name
print("2024 mates:", len(m[m.season==2024])); print(m[(m.season == 2024) & (m.ts > .22)].assign(n=lambda q: q.mate.map(n)).head(14).to_string())
print("schedule teams", s.groupby("season").team.nunique().to_dict()); print("line missing", s[s.season>=2015].imp.isna().mean())
print(d[d.season == 2024].drop_duplicates("team", keep="last")[["team","d_man","d_press","d_adj_WR","d_adj_RB"]].sort_values("d_man").iloc[[0,1,-2,-1]].to_string())
sys.exit(bad > 0)
