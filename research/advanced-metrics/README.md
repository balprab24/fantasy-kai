# Advanced metrics research

Research only: nothing here is in the app. The write-up is [`docs/perf/advanced-metrics.md`](../../docs/perf/advanced-metrics.md).

```bash
python3.11 -m venv ~/kai-research && ~/kai-research/bin/pip install pandas numpy scipy scikit-learn pyarrow
./download.sh                                  # free files through 2025, into .cache/metrics (about 340 MB, never committed)
python build.py && python frames.py            # about 20 seconds
python check.py; python leak.py                # is the table right, and does anything know the result?
python rebuild.py                              # the owner's first tests, made again from the write-up
python break_pickups.py 1; python break_pickups.py 2; python break_buylow.py; python break_bust.py
python role.py start; python sweep.py start; python step.py start     # also pickup, trade, playoffs, risk
python final.py 2025                           # dry run
python sleeper_when.py; python rivals.py       # was the roster number known in time, and the list against harder rivals
```

`PASS-MARK.md` was committed before 2026 was downloaded, and `final.py 2026` was run once. **2026 is used up: don't run it
again.** `out/final_2026.txt` is the result, and the next clean test is the 2027 season.

The files in `out/` are made with [ffopportunity](https://github.com/ffverse/ffopportunity)'s expected points and with charting by
FTN Data via nflverse, both [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), so `out/` carries that license and not
this repository's MIT. The rest of the data is nflverse's (CC BY 4.0) and Sleeper's (free, not for commercial use).
