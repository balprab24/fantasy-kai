import { bulbLight } from "@/lib/light";

/**
 * The light bulb: a picture of a real one, off, with the lit one over it as strong as the chance.
 * "For the one chance that matters on the page, never as decoration" (DESIGN.md), so its number is
 * always printed beside it and the pictures are hidden from a screen reader.
 *
 * The lit picture is light added to what is behind it, so on a light page there would be nothing to add it to:
 * there the bulb is on a small dark plate.
 *
 * Every measure is in em of the glass's width: the caller sets the size with a font size
 * (`text-[62px]` is a bulb 62px wide), and how far up its cord goes.
 */
export function Bulb({
  chance,
  cord,
  className,
  lazy = false,
}: {
  /** 0 to 1; null when nobody can say, and then it is off. */
  chance: number | null;
  /** The cord's look: its height, width and colour. */
  cord: string;
  /** Its size, as a font size, and its place. */
  className: string;
  lazy?: boolean;
}) {
  const picture = "absolute top-[-1.1325em] left-[-1.5em] h-[4.8em] w-[4em] max-w-none";
  const loading = lazy ? "lazy" : undefined;
  return (
    <span aria-hidden className={`pointer-events-none block h-[1.95em] w-[1em] leading-none ${className}`}>
      <span className={`absolute bottom-[calc(100%-0.07em)] left-1/2 -translate-x-1/2 ${cord}`} />
      <span data-theme="dark" className="absolute -inset-x-[0.3em] -top-[0.72em] -bottom-[0.3em] hidden rounded-list bg-night in-data-[theme=light]:block" />
      {/* eslint-disable-next-line @next/next/no-img-element -- our own file, already sized and compressed */}
      <img src="/bulb/off.webp" alt="" loading={loading} className={picture} />
      {/* eslint-disable-next-line @next/next/no-img-element -- our own file, already sized and compressed */}
      <img
        src="/bulb/lit.webp"
        alt=""
        loading={loading}
        className={`${picture} mix-blend-plus-lighter transition-opacity duration-[350ms]`}
        style={{ opacity: bulbLight(chance) }}
      />
    </span>
  );
}
