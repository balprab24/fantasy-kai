/**
 * The name search both boards share (lib/nameSearch.ts), one rule so /week finds
 * players exactly as Rankings does. The last case reads the source of both Rankings lists to prove
 * they use this module and have not grown a second copy.
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { nameMatches, searchKey } from "../src/lib/nameSearch.ts";

const finds = (name: string, query: string) => nameMatches(name, searchKey(query));

describe("name search", () => {
  it("drops apostrophes and periods rather than spacing them", () => {
    assert.ok(finds("Ja'Marr Chase", "jamarr"));
    assert.ok(finds("A.J. Brown", "aj brown"));
  });

  it("turns hyphens into spaces, with spaces ignored as a second chance", () => {
    assert.ok(finds("Amon-Ra St. Brown", "amon ra"));
    assert.ok(finds("Amon-Ra St. Brown", "amonra"));
    assert.ok(finds("De'Von Achane", "de von"));
  });

  it("ignores case and accents", () => {
    assert.ok(finds("Ja'Marr Chase", "JAMARR"));
    assert.ok(finds("José Ramírez", "jose ramirez"));
  });

  it("still says no", () => {
    assert.equal(finds("Ja'Marr Chase", "brown"), false);
    assert.equal(finds("A.J. Brown", "aj browning"), false);
  });

  it("is the only copy: both Rankings lists import it", () => {
    for (const file of ["SeasonBoard", "WeekChanges"]) {
      const board = readFileSync(new URL(`../src/components/rankings/${file}.tsx`, import.meta.url), "utf8");
      assert.match(board, /from "@\/lib\/nameSearch"/);
      assert.doesNotMatch(board, /function normalize\(/);
      assert.doesNotMatch(board, /function matches\(/);
    }
  });
});
