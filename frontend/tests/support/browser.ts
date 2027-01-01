/**
 * A page in a real browser, for what only a browser can answer: how many rows fit, what is cut off, how tall a button is.
 * The page is the one `components.ts` renders, with the site's own CSS and fonts, opened as a file: no server, no account,
 * no dependency. Chrome is driven over its own debugging socket, which Node can talk to by itself.
 *
 * It needs Google Chrome: CHROME=<path> if yours is not in the usual place.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import tailwind from "@tailwindcss/postcss";
import postcss from "postcss";

const FRONTEND = new URL("../../", import.meta.url);

/** Where Chrome is, or null. */
export const CHROME =
  [process.env.CHROME, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable"].find(
    (path) => path && existsSync(path),
  ) ?? null;

/** The site's CSS, built as `next build` builds it, and the two fonts `app/layout.tsx` loads. */
async function styles(): Promise<string> {
  const from = fileURLToPath(new URL("src/app/globals.css", FRONTEND));
  const { css } = await postcss([tailwind({ base: fileURLToPath(FRONTEND) })]).process(readFileSync(from, "utf8"), { from });
  const face = (name: string, file: string, range = "") =>
    `@font-face{font-family:${name};src:url(${new URL(`src/app/fonts/${file}`, FRONTEND).href});font-weight:200 900;font-stretch:75% 125%;${range}}`;
  return `${face("Mona", "MonaSans-latin-wdth-wght.woff2")}${face("Zero", "kai-zero.woff2", "unicode-range:U+30")}:root{--font-mona:Mona;--font-kai-zero:Zero}${css}`;
}

export interface Screen {
  width: number;
  height: number;
  /** A phone or a tablet: `pointer: coarse`, and no hover. */
  touch?: boolean;
}

export interface Browser {
  /** Opens the HTML of a page's body at each size in turn, and answers with what `read` returned there. */
  look<T>(html: string, screens: readonly Screen[], read: () => T): Promise<T[]>;
  close(): Promise<void>;
}

export async function openBrowser(): Promise<Browser> {
  const dir = mkdtempSync(join(tmpdir(), "kai-browser-"));
  const css = await styles();
  // Only our own page is ever opened, and CI's runner lets no program make Chrome's sandbox.
  const flags = ["--headless=new", "--remote-debugging-pipe", "--no-first-run", "--disable-extensions", `--user-data-dir=${join(dir, "profile")}`];
  const chrome = spawn(CHROME!, [...flags, ...(process.env.CI ? ["--no-sandbox"] : []), "about:blank"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
  const [to, back] = [chrome.stdio[3] as NodeJS.WritableStream, chrome.stdio[4] as NodeJS.ReadableStream];

  // Its messages are JSON, each ended by a zero byte.
  type Answer = { id?: number; method?: string; sessionId?: string; result?: Record<string, unknown>; error?: { message: string } };
  const waiting = new Map<number, { resolve: (result: Record<string, unknown>) => void; reject: (error: Error) => void }>();
  const loads = new Map<string, () => void>();
  let [sent, held] = [0, ""];
  back.setEncoding("utf8" as BufferEncoding);
  back.on("data", (part: string) => {
    const messages = (held + part).split("\0");
    held = messages.pop()!;
    for (const message of messages) {
      const { id, method, sessionId, result, error } = JSON.parse(message) as Answer;
      if (method === "Page.loadEventFired") loads.get(sessionId!)?.();
      const answered = id === undefined ? undefined : waiting.get(id);
      if (error) answered?.reject(new Error(error.message));
      else answered?.resolve(result!);
    }
  });
  const gone = new Promise<never>((_, reject) => chrome.once("exit", (code) => reject(new Error(`Chrome stopped (${code})`))));
  gone.catch(() => {});
  const send = <R>(method: string, params: object = {}, sessionId?: string) =>
    Promise.race([gone, new Promise<R>((resolve, reject) => {
      const id = ++sent;
      waiting.set(id, { resolve: resolve as (result: Record<string, unknown>) => void, reject });
      to.write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
    })]);

  let pages = 0;
  return {
    async look(html, screens, read) {
      const file = join(dir, `page-${pages++}.html`);
      writeFileSync(file, `<!doctype html><html lang="en" data-theme="dark"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style><body class="min-h-dvh antialiased">${html}</body></html>`);
      const { targetId } = await send<{ targetId: string }>("Target.createTarget", { url: "about:blank" });
      const { sessionId } = await send<{ sessionId: string }>("Target.attachToTarget", { targetId, flatten: true });
      await send("Page.enable", {}, sessionId);
      const run = async (expression: string) => {
        const { result, exceptionDetails } = await send<{ result: { value: unknown }; exceptionDetails?: { text: string; exception?: { description: string } } }>(
          "Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId,
        );
        if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
        return result.value;
      };
      const seen: ReturnType<typeof read>[] = [];
      for (const { width, height, touch = false } of screens) {
        await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: touch }, sessionId);
        await send("Emulation.setTouchEmulationEnabled", { enabled: touch }, sessionId);
        const loaded = new Promise<void>((resolve) => loads.set(sessionId, resolve));
        await send("Page.navigate", { url: pathToFileURL(file).href }, sessionId);
        await loaded;
        // A picture of the wrong size, or in another font, would pass or fail for nothing.
        const [wide, coarse, font] = (await run('document.fonts.ready.then(() => [innerWidth, matchMedia("(pointer: coarse)").matches, document.fonts.check("16px Mona")])')) as [number, boolean, boolean];
        if (wide < width || coarse !== touch || !font) throw new Error(`Asked for ${width}px${touch ? " and touch" : ""}: got ${wide}px, coarse ${coarse}, our font ${font}`);
        seen.push((await run(`(${read.toString()})()`)) as ReturnType<typeof read>);
      }
      await send("Target.closeTarget", { targetId });
      return seen;
    },
    async close() {
      const ended = new Promise((resolve) => chrome.once("exit", resolve));
      chrome.kill();
      await ended;
      try {
        rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
      } catch {
        // One of Chrome's own processes can still be writing here. A folder left in the computer's temporary files is no failure.
      }
    },
  };
}
