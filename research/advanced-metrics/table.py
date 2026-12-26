"""The one table in docs/perf/advanced-metrics.md, straight from out/*.csv. A verdict is a judgment and is written here."""
import os, pandas as pd
H = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out"); Q = ["start","pickup","trade","risk"]
sw = {q: pd.read_csv(f"{H}/sweep_{q}.csv").set_index("metric") for q in Q}; ro = {q: pd.read_csv(f"{H}/role_{q}.csv").set_index("metric") for q in Q}
U, F, S = "**Use in the number**", "Show as a fact", "Skip"
V = [("Role, all together","Start, pick up",U+" for start (it is) and pick up. Not proven for trades"),("Snap share and its last two games","Start, pick up, risk",U),("Expected points","Start, pick up, risk",U),("Target share","Start, pick up, risk",U+" for pick up. For start the others cover it"),
 ("Air yards share","Pick up, a little",S+": the others cover it"),("Carry share","None proven",S),("Betting line","Start, risk",U+" (it is)"),
 ("Teammates out and coming back","Start, pick up, risk",U+" for start"),("Teammates out and back, as known Tuesday","Pick up",U+" for pick up"),("Age and draft pick","Pick up, start a little",U+" for pick up. Skip for start: +0.05% in 2026"),
 ("Points the opponent allows, adjusted","Start, mostly quarterbacks",U+" for start, if the repo's own test agrees"),("Opponent EPA","Start, risk",S+": points allowed covers it"),
 ("Expected less actual points","Trade: receivers",F+" (see question 3)"),("Touchdowns over expected","Trade, until 2026",S+": it went the wrong way in 2026"),("His own EPA","Risk, a little",S+" beyond where it already is"),("First downs a play","Risk",S+": not seen in 2026"),
 ("Catchable target rate","Risk, maybe trade",F+": three seasons only"),("Interception-worthy throws","None proven",S),("First-read share","None",S),("Designed targets","None",S),("Contested targets","None",S),("Contested catch rate","None",S),("Drop rate","None",S),
 ("Team motion rate","None",S),("His targets on motion plays","None",S),("Screen share","None",S),("Play-action share","None",S),("Light boxes","None",S),
 ("Man and zone split, on its own","None",S),("Man and zone split x this opponent's man rate","None",S),("Route share","Pick up, a little",S+": out only after the season"),("Targets per route run","None",S),("Yards per route run","Trade",S+": out only after the season"),
 ("Pass rush against blocking","None",S),("Run blocking against the front","None",S),("Yards before contact","None",S),("Yards after contact, broken tackles","None",S),("Rush yards over expected","None",S),("Yards after catch over expected","None proven",S),("Separation and cushion","None",S),
 ("End zone targets","None proven",S),("Goal line carries","None proven",S),("High-value touches","None",S),("Third down and two-minute targets","None",S),("Deep targets","None",S),("Air yards that fell incomplete","None",S),("Long touchdowns","None",S),("Work in blowouts","None",S),("Scrambles and designed runs","None",S),
 ("Team pass rate over expected","None",S),("Team pace and plays","None",S),("Opponent's pace and pass rate faced","None",S),("Point spread","None",S+": the line covers it"),("Home","None",S),("Short week or extra rest","None",S),("Ups and downs","None",S+": role says it better"),
 ("Schedule: next three games","None",S),("Schedule: rest of season","None",S),("Schedule: fantasy playoffs","None",S)]
BASE = {("His own EPA","start"),*[("Expected less actual points",q) for q in ("start","trade","risk")]}
def cell(m, q):
    if (m, q) in BASE: return "in already"
    t = ro[q] if m in ro[q].index else sw[q]
    if m not in t.index: return ""
    r = t.loc[m]; s = f"{r.gain:+.2f} ({r.lo:+.2f} to {r.hi:+.2f})"; return f"**{s}**" if r.passed and r.lo > 0 else s
print("| Metric | Helps with | Start | Pick up | Trade | Risk | Verdict |\n|---|---|---|---|---|---|---|")
for m, h, v in V: print(f"| {m} | {h} | " + " | ".join(cell(m, q) for q in Q) + f" | {v} |")
seen = {m for m, _, _ in V}; miss = {m for q in Q for m in (*sw[q].index, *ro[q].index)} - seen
assert miss <= {"Teammates out","Teammates coming back","Age","Draft pick"}, miss
