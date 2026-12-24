/** Both header and body use this grid so horizontal scrolling keeps labels aligned. */
export const COL = {
  // Pinned while the table scrolls sideways (below lg). Solid, so nothing shows through.
  rank: "max-lg:sticky max-lg:left-0 max-lg:z-[3] max-lg:bg-night text-left",
  // Pinned beside the rank below lg, where the table scrolls: scrolling to the weeks still shows
  // whose they are. Not from lg: a sticky cell becomes the containing block of the name link's
  // row-wide ::after, shrinking the click target from the row to this cell.
  player: "max-lg:sticky max-lg:left-10 max-lg:z-[3] max-lg:bg-night pr-4 text-left",
  primary: "text-right",
  secondary: "text-right",
  recent: "text-right",
  form: "text-right",
  detail: "text-right",
  usage: "text-right",
  move: "text-right",
} as const;

/**
 * Sized so the lg board (1024 wide, 932 of content) fits without scrolling. From xl the points
 * column takes whatever is left, for the beam in front of its figure.
 */
export function boardTableClass(view: "overview" | "usage", showMove: boolean) {
  const width = view === "usage"
    ? showMove ? "min-w-[916px]" : "min-w-[844px]"
    : showMove ? "min-w-[900px]" : "min-w-[828px]";
  return `w-full table-fixed border-separate border-spacing-0 ${width}`;
}

export function BoardColumns({ view, showMove }: { view: "overview" | "usage"; showMove: boolean }) {
  return (
    <colgroup>
      <col className="w-10" />
      <col className="w-[268px] lg:w-[284px]" />
      <col className="w-[84px] xl:w-auto" />
      <col className="w-[84px]" />
      <col span={2} className="w-[76px]" />
      {view === "usage" ? <col span={3} className="w-[72px]" /> : <col className="w-[200px]" />}
      {showMove && <col className="w-[72px]" />}
    </colgroup>
  );
}

/** How many columns there are, for a row that spans them all. */
export function columnCount(view: "overview" | "usage", showMove: boolean) {
  return (view === "usage" ? 9 : 7) + (showMove ? 1 : 0);
}
