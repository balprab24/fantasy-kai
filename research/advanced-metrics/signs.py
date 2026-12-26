"""Which way does each chosen metric push? Fitted 2015-2024, per position: change for one typical step up (a standard deviation)."""
from common import *
w, d = table("weekly"), table("decide")
def show(nm, x, y, base, add):
    print(nm)
    for p in POS:
        a = x[(x.position==p) & x.season.between(2015,2024) & x[y].notna()]
        if len(a): b = ridge(a[base+add], a[y], a[base+add][:1])[1]; print("  ", p, " ".join(f"{c} {v:+.2f}" for c, v in zip(add, b[len(base):])))
show("start, points", w[(w.n>=3)&(w.usual>=5)], "pts", ["usual","cut","raise_"]+ROLE, ["gone","back","age","pick","d_adj"])
f = d[(d["last"]==d["at"])]; show("pick up, points a week", f[(f.position!="QB")&f["at"].between(2,13)&(f.usual<11)], "cal3", ["usual","ppg","pts","snap","xp"]+ROLE, ["gone_tue","back_tue","age","pick"])
show("trade, points a game", f[(f.gp>=4)&f["at"].between(4,12)&(f.ppg>=8)], "ros", ["usual","last_ppg"]+ROLE, ["ppg","xppg","td_luck","age"])
k = w[(w.n>=3)&w.usual.between(8,16)]; show("risk, chance under 5", k.assign(b=(k.pts<5)*100.), "b", ["usual","cut","raise_"], ROLE+["gone","back","fd_play","d_epa"])
