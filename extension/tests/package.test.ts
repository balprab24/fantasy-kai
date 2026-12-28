/** What would be handed to a browser: put together in a folder of its own, then read. */
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";

const { LOCAL_ID, build } = await import("../build.mjs");
const work = mkdtempSync(join(tmpdir(), "kai-extension-"));
after(() => rmSync(work, { recursive: true, force: true }));
await build(join(work, "store"));
await build(join(work, "local"), { local: true });
const read = (path: string) => readFileSync(join(work, path), "utf8");
const store = JSON.parse(read("store/manifest.json"));
const local = JSON.parse(read("local/manifest.json"));
const scripts = readdirSync(join(work, "store")).filter((name) => name.endsWith(".js"));

describe("the store's copy", () => {
  it("asks for ESPN's two fantasy addresses and to read a page of theirs, and never for cookies", () => {
    assert.deepEqual(store.permissions, ["scripting"]);
    assert.deepEqual(store.host_permissions, ["https://fantasy.espn.com/*", "https://lm-api-reads.fantasy.espn.com/*"]);
    for (const more of ["optional_permissions", "optional_host_permissions", "content_scripts", "web_accessible_resources", "key"]) assert.equal(store[more], undefined, more);
  });

  it("answers fantasykai.com and nobody else", () => {
    assert.deepEqual(store.externally_connectable, { matches: ["https://fantasykai.com/*", "https://www.fantasykai.com/*"] });
  });

  it("can send nothing anywhere but to ESPN's data address: the browser holds it to that", () => {
    assert.equal(store.content_security_policy.extension_pages, "default-src 'none'; script-src 'self'; connect-src https://lm-api-reads.fantasy.espn.com");
  });

  it("is these files and no others, each one JavaScript that a browser takes", () => {
    assert.deepEqual(readdirSync(join(work, "store")).sort(), ["background.js", "espn.js", "icons", "manifest.json", "questions.js", "read.js", "teamPage.js"]);
    assert.deepEqual(readdirSync(join(work, "store/icons")).sort(), ["128.png", "16.png", "32.png", "48.png"]);
    for (const icon of Object.values<string>(store.icons)) assert.ok(read(`store/${icon}`).length > 100);
    for (const name of scripts) {
      execFileSync(process.execPath, ["--input-type=module", "--check"], { input: read(`store/${name}`), stdio: ["pipe", "ignore", "inherit"] });
      for (const [, from] of read(`store/${name}`).matchAll(/^import .* from "([^"]+)"/gm)) assert.ok(scripts.includes(from.replace("./", "")), `${name} takes ${from}`);
    }
  });

  it("has no way to a cookie, to storage, or to code from elsewhere", () => {
    for (const name of scripts) {
      const code = read(`store/${name}`).replace(/\/\*[\s\S]*?\*\/|\/\/ .*$/gm, "");
      assert.doesNotMatch(code, /cookie|localStorage|chrome\.(storage|history|webRequest|identity|alarms)|\beval\b|new Function|importScripts|import\(|XMLHttpRequest|sendBeacon|WebSocket/i, name);
      for (const [address] of code.matchAll(/https?:\/\/[^"'`\s)]*/g)) assert.match(address, /^https:\/\/(fantasy|lm-api-reads\.fantasy)\.espn\.com(\/|$)|^https:\/\/\$\{text\}/, `${name}: ${address}`);
    }
  });
});

describe("the local copy", () => {
  it("is the same, but for its name, its own id and localhost", () => {
    const { key, name, externally_connectable, ...rest } = local;
    assert.match(name, /local test/);
    assert.deepEqual(externally_connectable.matches, [...store.externally_connectable.matches, "http://localhost:3000/*"]);
    assert.deepEqual({ ...rest, name: store.name, externally_connectable: store.externally_connectable }, store);
    for (const script of scripts) assert.equal(read(`local/${script}`), read(`store/${script}`));
    const id = [...createHash("sha256").update(Buffer.from(key, "base64")).digest("hex").slice(0, 32)].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join("");
    assert.equal(LOCAL_ID, id);
  });
});
