import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { connection } from "next/server";
import { Providers } from "./providers";
import "./globals.css";

// Mona Sans, served from this repo (app/fonts, SIL OFL 1.1 -- OFL.txt beside it). The CSP allows
// fonts from this site only, and next/font serves these from it. The file is Fontsource's latin
// subset with both axes, weight 200-900 and width 75%-125%: DESIGN.md sets headlines at 125%.
const mona = localFont({
  src: "./fonts/MonaSans-latin-wdth-wght.woff2",
  weight: "200 900",
  style: "normal",
  declarations: [{ prop: "font-stretch", value: "75% 125%" }],
  variable: "--font-mona",
  display: "swap",
});

// Mona Sans draws a slashed zero, and a page of numbers wants a plain one. This file holds that one
// character and is first in the stack; `unicode-range` leaves everything else to Mona Sans.
const kaiZero = localFont({
  src: "./fonts/kai-zero.woff2",
  weight: "200 900",
  style: "normal",
  declarations: [
    { prop: "font-stretch", value: "75% 125%" },
    { prop: "unicode-range", value: "U+30" },
  ],
  variable: "--font-kai-zero",
  display: "swap",
  // A fallback sized for one character would sit ahead of Mona Sans and take the whole page.
  adjustFontFallback: false,
});

export const metadata: Metadata = {
  title: "Fantasy Kai",
  description:
    "One season, scored against any league's rules. Rankings recomputed on demand, never stored.",
};

/** A phone's browser chrome takes the page's own ground. */
export const viewport: Viewport = { themeColor: "#0f1714", colorScheme: "dark" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Every page renders per request, never as build-time HTML. The CSP nonce
  // (proxy.ts, lib/csp.ts) is minted per request and Next.js stamps it on its
  // scripts while rendering; a page prerendered at build time carries scripts
  // with no nonce, which the policy then refuses -- the page would not hydrate.
  // The cost, measured before it shipped, is in docs/map.md §5.
  await connection();
  return (
    <html lang="en" className={`${kaiZero.variable} ${mona.variable}`}>
      <body className="min-h-dvh antialiased">
        {/* Providers only. The two route groups choose their own frame: the
            landing and auth pages sit under a site header, the product under
            the top nav (app/(site)/layout.tsx, app/(app)/layout.tsx). */}
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
