#!/usr/bin/env node
/**
 * Draws the picture people see when someone shares a link to the site: src/app/opengraph-image.jpg,
 * and the words for it beside it. Next.js puts both on every page.
 *
 *   node scripts/link-picture.mjs
 *
 * It is the landing page's map (docs/kai/design/LinkPreview-1200.webp) with that page's own captured
 * week on it, so run it straight after scripts/capture-landing.mjs. tests/link-picture.test.ts fails
 * while the two are from different captures. A link outlives the week, so the picture says which week
 * its number is from and the day it was read.
 *
 * It needs Google Chrome, which draws it: CHROME=<path> if yours is not in the usual place.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Teaches node the site's own imports, so a stadium is as bright here as on the landing page.
await import("../tests/support/components.ts");
const { HERO_CAPTURED, HERO_GAMES } = await import("../src/components/landing/heroData.ts");
const { gameTitle, stadiumLights } = await import("../src/lib/games.ts");
const { Brand } = await import("../src/components/shell/Brand.tsx");
const { render } = await import("../tests/support/components.ts");

const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const file = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const layers = JSON.parse(readFileSync(file("src/components/map/layers.json"), "utf8"));

const day = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" }).format(new Date(HERO_CAPTURED));
const top = HERO_GAMES.games.reduce((a, b) => (b.totalLine > a.totalLine ? b : a));
const caption = [`${top.totalLine} points expected`, `${gameTitle(top)}, Week ${HERO_GAMES.week}`, `Betting line, ${day}`];
const alt =
  `Fantasy Kai: Every story has a number. A map of the United States at night, with a stadium lit for every game ` +
  `of Week ${HERO_GAMES.week}: the more points expected there, the brighter. The brightest is ${gameTitle(top)}, ` +
  `${top.totalLine} points expected by the betting line on ${day}.`;

const lights = stadiumLights(HERO_GAMES.games)
  .filter(({ stadium }) => layers[stadium])
  .map(({ stadium, level }) => {
    const { x, y, w, h } = layers[stadium];
    return `<img src="${pathOf(`public/map/st-${stadium}-${level}.webp`)}" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%;mix-blend-mode:plus-lighter">`;
  });

/** A file as a `file:` address, for a page that is itself a file. */
function pathOf(path) {
  return new URL(`../${path}`, import.meta.url).href;
}

// Sizes and places are docs/kai/design/source/LinkPreview.html's. The caption is ours: the design has
// the light and no number, and the number has to be a real one with its date.
const html = `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:Mona;src:url(${pathOf("src/app/fonts/MonaSans-latin-wdth-wght.woff2")});font-weight:200 900;font-stretch:75% 125%}
@font-face{font-family:Zero;src:url(${pathOf("src/app/fonts/kai-zero.woff2")});font-weight:200 900;font-stretch:75% 125%;unicode-range:U+30}
body{margin:0;width:1200px;height:630px;overflow:hidden;position:relative;background:#0f1714;color:#e6e0d2;font:420 25px/34px Zero,Mona;font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased}
p{margin:0}.map{position:absolute;left:150px;top:-14px;width:1060px;aspect-ratio:2160/1350}.map img{position:absolute}
.fade{position:absolute;inset:0;background:linear-gradient(20deg,#0f1714 14%,#0f171400 46%)}
a{position:absolute;left:54px;top:48px;display:flex;align-items:center;gap:14px;color:inherit;text-decoration:none;font-stretch:118%;font-weight:620;letter-spacing:-.02em;font-size:26px;line-height:1}
a svg{width:60px;height:16.1px}
h1{position:absolute;left:54px;bottom:48px;margin:0;font-stretch:125%;font-weight:560;letter-spacing:-.035em;line-height:.98;font-size:88px}
.said{position:absolute;left:744px;bottom:52px;color:#b7bfb3}.said b{display:block;color:#e6e0d2;font-weight:600;font-stretch:118%;font-size:30px;letter-spacing:-.015em;margin-bottom:4px}
</style><div class="map"><img src="${pathOf("public/map/us.webp")}" style="inset:0;width:100%;height:100%">${lights.join("")}</div>
<div class="fade"></div>${render(Brand, {})}<h1>Every story<br>has a number.</h1>
<p class="said"><b>${caption[0]}</b>${caption[1]}<br>${caption[2]}</p>`;

const dir = mkdtempSync(join(tmpdir(), "link-picture-"));
try {
  writeFileSync(join(dir, "page.html"), html);
  execFileSync(CHROME, [
    "--headless", "--hide-scrollbars", "--force-device-scale-factor=1", "--window-size=1200,630", "--allow-file-access-from-files",
    `--user-data-dir=${join(dir, "profile")}`, "--no-first-run", "--virtual-time-budget=4000", `--screenshot=${join(dir, "page.png")}`, join(dir, "page.html"),
  ], { stdio: "pipe", timeout: 30_000 });
  // sharp comes with Next.js. A JPEG, because some apps drop a picture as heavy as the PNG.
  const sharp = createRequire(import.meta.url)("sharp");
  const { size, width, height } = await sharp(join(dir, "page.png")).jpeg({ quality: 88, chromaSubsampling: "4:4:4", mozjpeg: true }).toFile(file("src/app/opengraph-image.jpg"));
  if (width !== 1200 || height !== 630) throw new Error(`Chrome drew ${width} by ${height}, not 1200 by 630`);
  writeFileSync(file("src/app/opengraph-image.alt.txt"), alt);
  console.log(`wrote src/app/opengraph-image.jpg (${Math.round(size / 1024)} KB): ${caption.join(" / ")}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
