/**
 * Lets a test import a component and render it. `node --test` strips types but knows nothing of JSX,
 * of the `@/` alias, of an import without its extension, or of JSON imported plainly; this teaches it
 * those four with the TypeScript compiler the build already uses, so it adds no dependency. Next's
 * router and link need a running app, so they are stood in for by `next.ts` beside this file.
 *
 * Load a component with `await import(...)` after importing this: a static import is resolved before
 * anything here has run.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const SRC = new URL("../../src/", import.meta.url);
const NEXT = new URL("./next.ts", import.meta.url).href;

/** The file an import without an extension means, the way the bundler finds it; null if none. */
function withExtension(url: URL): string | null {
  const path = fileURLToPath(url);
  const found = [path, `${path}.ts`, `${path}.tsx`, `${path}/index.ts`].find((p) => existsSync(p) && statSync(p).isFile());
  return found ? pathToFileURL(found).href : null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "next/link" || specifier === "next/navigation") return { url: NEXT, shortCircuit: true };
    const inSource = context.parentURL?.startsWith(SRC.href);
    const target = specifier.startsWith("@/")
      ? new URL(specifier.slice(2), SRC)
      : inSource && specifier.startsWith(".")
        ? new URL(specifier, context.parentURL)
        : null;
    const url = target && withExtension(target);
    return url ? { url, shortCircuit: true } : nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith(SRC.href) && url.endsWith(".json")) {
      return { format: "module", source: `export default ${readFileSync(fileURLToPath(url), "utf8")}`, shortCircuit: true };
    }
    if (!url.endsWith(".tsx")) return nextLoad(url, context);
    const source = ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    return { format: "module", source, shortCircuit: true };
  },
});

/** A component as the HTML the server would send for it. */
export function render<P extends object>(component: ComponentType<P>, props: P): string {
  return renderToStaticMarkup(createElement(component, props));
}

/** A page without the dialog its info button opens (components/ui/About.tsx): what is on the page itself. */
export const onPage = (html: string) => html.replace(/<div id="about-page"[^]*?>Close<\/button><\/div>/, "");
/** Only that dialog. */
export const inDialog = (html: string) => /<div id="about-page"[^]*?>Close<\/button><\/div>/.exec(html)?.[0] ?? "";

/** Every `<name ...>` opening tag in rendered HTML. */
export function tags(html: string, name: string): string[] {
  return [...html.matchAll(new RegExp(`<${name}(?=[\\s>/])[^>]*>`, "g"))].map((m) => m[0]);
}

/** An attribute's value in an opening tag; null when the tag does not have it. */
export function attribute(tag: string, name: string): string | null {
  return new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? null;
}

/** What a person reads, or hears: the text without its tags, single-spaced. */
export function text(html: string): string {
  return html.replace(/<[^>]*>/g, " ").replace(/&#x27;|&rsquo;/g, "’").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}
