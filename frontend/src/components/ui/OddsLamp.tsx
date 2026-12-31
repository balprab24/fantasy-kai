import { oddsLight } from "@/lib/light";

/**
 * A chance to play as a lamp: the likelier he plays, the brighter. With no chance to draw it is one
 * of three things that give no light: a dashed ring (too early, his odds are still to come), a ring
 * (he is out), or a speck (we give him none). The words stand beside it.
 */
export function OddsLamp({ odds }: { odds: number | "early" | "out" | "none" }) {
  if (typeof odds !== "number") {
    const look = {
      early: "size-5 border-[1.6px] border-dashed border-edge",
      out: "size-[22px] lamp-ring",
      none: "size-2 bg-speck",
    }[odds];
    return <span aria-hidden data-odds={odds} className={`lamp ${look}`} />;
  }
  const { warm, glow, haze } = oddsLight(odds);
  return (
    <span
      aria-hidden
      data-odds="lit"
      className="lamp size-[22px]"
      style={{
        background: `radial-gradient(circle, color-mix(in srgb, var(--color-hot) ${warm}%, var(--color-ember)) 30%, color-mix(in srgb, var(--color-lit) ${warm}%, var(--color-ember-rim)) 80%)`,
        boxShadow: `0 0 ${glow}px color-mix(in srgb, var(--color-lit) ${haze}%, transparent)`,
      }}
    />
  );
}
