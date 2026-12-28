/**
 * Puts the extension together. It is our own files and nothing else: TypeScript with its types taken out by Node, the
 * trimming code the site uses, a manifest and icons. No bundler, so what the store gets reads like what is here.
 *
 *   node build.mjs           build/store: what would go to the Chrome Web Store. It answers fantasykai.com only
 *   node build.mjs --local   build/local: for testing. It answers http://localhost:3000 too, and always has the same id
 */
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { fileURLToPath } from "node:url";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));

/** Where each file of the built extension comes from. */
const SCRIPTS = {
  "background.js": "src/background.ts",
  "questions.js": "src/questions.ts",
  "read.js": "src/read.ts",
  "teamPage.js": "src/teamPage.ts",
  "espn.js": "../frontend/src/lib/espn.ts",
};

/** A public key, so an unpacked copy has the same id on every computer. Its private half was never kept. */
const LOCAL_KEY = "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAow11iPSZmORcGfRcEGkj1Bgf1u/vtfKjZJfsX/mGgwhCCl9rjMEmmtWw6R6+c/7f+Gviig+icBYcFnOtvyDmPnqnNGjXjBmDCg55/wEUXrgyaFMdTsQOhyNLdfBQCC6OGSc2YIAfO80hwBqBhqsN6AQQpcN5XkaZvzbMofnm6/DUIsdqiVgWIKTQpfcKiAtUushNETcO1Nv3z9p61SGl4xZ4kl4FZbMwYXPIPnYXMz04QPGoU6eP/30kLAoVgOW0oUN2GplSdwv3r1jTGg3/dqOk7YtmJl4AzZEJteEoJB/0o0q6LDAKBEEQserEIKcddiVx+aKlkdx6UQf30wS4yQIDAQAB";
export const LOCAL_ID = "jdpldjhddcelknnnikhefipphoehpapc";

export async function build(out, { local = false } = {}) {
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  for (const [name, source] of Object.entries(SCRIPTS)) {
    const code = stripTypeScriptTypes(await readFile(here(source), "utf8"));
    await writeFile(`${out}/${name}`, code.replace(/(from\s+")(?:[^"]*\/)?(\w+)\.ts"/g, '$1./$2.js"').replace(/[ \t]+$/gm, ""));
  }
  const manifest = JSON.parse(await readFile(here("manifest.json"), "utf8"));
  if (local) {
    manifest.name += " (local test)";
    manifest.key = LOCAL_KEY;
    manifest.externally_connectable.matches.push("http://localhost:3000/*");
  }
  await writeFile(`${out}/manifest.json`, `${JSON.stringify(manifest, null, 2)}\n`);
  await cp(here("icons"), `${out}/icons`, { recursive: true });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const local = process.argv.includes("--local");
  const out = here(local ? "build/local" : "build/store");
  await build(out, { local });
  console.log(local ? `${out}\nid ${LOCAL_ID}` : out);
}
