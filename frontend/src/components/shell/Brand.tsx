import Link from "next/link";

/** Five lamps, brightest in the middle, warm to cool. The circles are the design source's. */
const LAMPS = [
  { cx: 3.2, r: 1.9, fill: "#ff9a45" },
  { cx: 9.6, r: 3.6, fill: "#ffbe73" },
  { cx: 18.6, r: 4.8, fill: "#ffe9c9" },
  { cx: 27.6, r: 3.6, fill: "#a9d0ff" },
  { cx: 34, r: 1.9, fill: "#7fbcff" },
];

/**
 * The lamps and the name.
 *
 * `href` is `/` on the public pages and the board inside the product, where `/` would only bounce a
 * member back. `large` is the public pages' size.
 */
export function Brand({ href = "/", large = false }: { href?: string; large?: boolean }) {
  return (
    <Link
      href={href}
      aria-label="Fantasy Kai home"
      className={`inline-flex min-h-11 lap:min-h-press shrink-0 items-center gap-2.5 leading-none font-[620] tracking-[-0.02em] whitespace-nowrap hover:transition-colors [font-stretch:118%] hover:text-lit text-[17px] lap:gap-2 lap:text-name ${large ? "min-[48rem]:text-[20px]" : ""}`}
    >
      <svg aria-hidden viewBox="0 0 37.2 10" className="block h-[0.62em] w-[2.3em] flex-none">
        {LAMPS.map((lamp) => (
          <circle key={lamp.cx} cx={lamp.cx} cy={5} r={lamp.r} fill={lamp.fill} />
        ))}
      </svg>
      Fantasy Kai
    </Link>
  );
}
