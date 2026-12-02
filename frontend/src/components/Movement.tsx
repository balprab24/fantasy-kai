/**
 * How far a player moved when the ruleset changed.
 *
 * This is where the product says "and here is the difference". The arrow
 * carries the direction and the number carries the distance, so neither
 * depends on colour -- and the colour stays nearly neutral on purpose (ink on
 * a lifted chip for up, a quieter grey for down), never a green/red pair: that
 * would encode good/bad, a judgement the data does not support. A player who
 * gains 40 places under full PPR has not improved -- the ruler changed.
 */
export function Movement({
  delta,
  baseline,
  size = "md",
}: {
  delta: number | null;
  baseline: number;
  /** `sm` sits under the rank in a phone row (`CompactRow`); `md` is the table's Move column. */
  size?: "md" | "sm";
}) {
  const small = size === "sm";
  if (delta === null) {
    // Every ruleset ranks the same players on the same board, so a player
    // missing from the baseline was not unranked -- they were below the rows
    // loaded at the time. Say that, rather than "new".
    return (
      <span
        className={`${small ? "text-[11px]" : "text-xs"} whitespace-nowrap text-mute`}
        title={`Outside the top ${baseline} under the previous ruleset`}
      >
        <span className="sr-only">previously outside the top </span>
        <span aria-hidden>was </span>
        {baseline}+
      </span>
    );
  }
  if (delta === 0) {
    return (
      <span className={small ? "text-[11px] text-faint" : "text-faint"}>
        <span aria-hidden>—</span>
        <span className="sr-only">no change</span>
      </span>
    );
  }
  const up = delta > 0;
  return (
    <span
      className={`inline-flex ${small ? "h-5 px-1 text-[11px]" : "h-6 px-1.5"} items-center gap-1 rounded-[6px] font-semibold whitespace-nowrap ${
        up ? "bg-highlight text-ink" : "text-mute"
      }`}
    >
      <svg aria-hidden width="8" height="8" viewBox="0 0 8 8" className="shrink-0">
        <path d={up ? "M4 1 7.5 7h-7z" : "M.5 1h7L4 7z"} fill="currentColor" />
      </svg>
      <span className="sr-only">{up ? "up " : "down "}</span>
      {Math.abs(delta)}
    </span>
  );
}
