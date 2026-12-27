# ESPN fixtures

**Synthetic.** No real league is in this folder, and none may ever be committed to it.

- `leaguedefaults.json` is ESPN's own: what it gives a new PPR league, read without signing in on
  2026-12-27 from `leaguedefaults/3?view=mSettings`, less the fields nothing reads.
- `league.json` is invented: the league, its four teams, the players' numbers and names, and the
  people. Its scoring is those defaults plus five changes (a tight end premium, a bonus for a 100-yard
  and a 200-yard rushing game, long passing touchdowns, tackles). It carries the parts that must
  never be kept, too: members with first and last names, owners' account ids, players' stats.

- `upload.json` is `league.json` after our site has cut it down, as it is sent. `frontend/tests/espn.test.ts`
  checks that the browser still makes exactly this, and `EspnLeagueParserTests` that the server reads the same
  league out of both. When a field is added, make it again:

  ```bash
  node -e 'const { readFileSync, writeFileSync } = require("node:fs");
  import("./frontend/src/lib/espn.ts").then(({ readEspnFile }) => {
    const dir = "backend/src/test/resources/espn/";
    const { league } = readEspnFile(readFileSync(dir + "league.json", "utf8"));
    writeFileSync(dir + "upload.json", JSON.stringify({ myTeamExternalId: "1", league }) + "\n");
  })'
  ```

The shape of everything but `settings` came from two community clients (cwendt94/espn-api,
ffverse/ffscrapr). Two real leagues read on 2026-12-27 have the same one.
