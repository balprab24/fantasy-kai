import Link from "next/link";
import type { ReactNode } from "react";
import { compactRowName, type CompactFigure, type CompactMove } from "@/lib/compactRow";
import { positionHue } from "@/lib/positions";
import { Movement } from "../Movement";
import { Beam } from "../ui/Beam";
import { PosLabel } from "../ui/PosLabel";

/**
 * One player in two lines and a beam, for a phone: the rank, who he is, and the two figures people
 * come for, all inside 360px with nothing to scroll sideways.
 *
 *   rank  | name POSn                   primary
 *         | line  badge  move           secondary
 *         | why
 *         | beam
 *
 * From md there is room beside the name, and the beam moves up into it with the why under it: /week is
 * this row at every width, where the season board is a table by then.
 *
 * Presentational on purpose: it knows nothing of the board's row type, so the week's
 * projections (docs/frontend-rescope.md step 2) can feed it the same way.
 *
 * The whole row is one link: one Tab stop, and the tap target is the full row. It opens the
 * player the way the table's row does -- the same `href`, `scroll={false}` so the board stays
 * where it is under the overlay, and `onOpen` so the board can note its place. Never a
 * `router.replace` or `history.replaceState` here: the overlay is an intercepted route, and
 * docs/development.md has what those do to it.
 *
 * Its accessible name is the row in words (`compactRowName`); the drawing inside is hidden
 * from assistive technology so nothing is read twice.
 *
 * The focus ring is the app's own `:focus-visible` rule in globals.css, around the whole row.
 * The one thing a row must not do is switch it off.
 */
/** The row's columns, shared with the label band over a list of them. */
export const ROW_GRID = "grid-cols-[26px_minmax(0,1fr)_auto] md:grid-cols-[26px_340px_minmax(0,1fr)_auto]";

export function CompactRow({
  rank,
  name,
  href,
  onOpen,
  position,
  posRank,
  team,
  line,
  primary,
  secondary,
  share,
  move,
  badge,
  why = null,
  extraName,
  open = false,
}: {
  rank: number;
  name: string;
  href: string;
  /** Called as the link is followed, so the board can note its place. */
  onOpen?: () => void;
  position: string;
  posRank: number | null;
  /** His team as the second line says it, for the row's spoken name; null without one. */
  team: string | null;
  /** The second line: "Lions, 12 games" on the board, "Lions vs Giants" on /week. */
  line: string;
  primary: CompactFigure;
  secondary: CompactFigure | null;
  /** The primary figure as a share of the board leader's, 0 to 1: how far the beam reaches. */
  share: number;
  /** Null when the board shows no movement. */
  move: CompactMove | null;
  /**
   * A mark after the second line's words -- /week's Questionable or Doubtful. Drawn and hidden
   * like the rest of the row, so whatever it says must also be in `extraName`.
   */
  badge?: ReactNode;
  /** What moved his number: "Betting line −1.0". Hidden like the badge, so also in `extraName`. */
  why?: string | null;
  /** Words for what the caller drew beyond the row's own fields, read after them. */
  extraName?: readonly string[];
  /** The player whose view is open over the board: his row stays raised. */
  open?: boolean;
}) {
  return (
    <li data-player-row>
      <Link
        href={href}
        onClick={onOpen}
        scroll={false}
        aria-label={compactRowName({ rank, name, position, posRank, team, primary, secondary, move, extra: extraName })}
        aria-current={open || undefined}
        className={`-mx-3 grid gap-x-2.5 rounded-row px-3 pt-[11px] pb-[13px] hover:transition-colors duration-150 hover:bg-hover active:bg-board md:items-center md:gap-x-6 md:py-2.5 ${ROW_GRID} ${open ? "bg-board" : ""}`}
      >
        <span aria-hidden className="text-[14.5px] leading-[22px] text-mute">
          {rank}
        </span>
        <span aria-hidden className="min-w-0">
          <span className="flex min-w-0 items-baseline gap-2">
            <span className="type-name min-w-0 truncate">{name}</span>
            <PosLabel position={position} rank={posRank} />
          </span>
          <span className="flex min-w-0 items-baseline gap-2 text-[14.5px] leading-5 text-mute">
            <span className="min-w-0 truncate">{line}</span>
            {badge}
            {move && <Movement delta={move.delta} baseline={move.baseline} size="sm" />}
          </span>
        </span>
        <span aria-hidden className="text-right md:order-last">
          <span data-figure="primary" className="block text-[18.5px] leading-[22px] font-semibold">
            {primary.value}
          </span>
          {secondary && (
            <span data-figure="secondary" className="block text-[14.5px] leading-5 text-soft">
              {secondary.value}
            </span>
          )}
        </span>
        <span
          aria-hidden
          className={`flex min-w-0 flex-col gap-1.5 max-md:col-start-2 max-md:-col-end-1 max-md:flex-col-reverse max-md:gap-2 ${why ? "max-md:mt-0.5" : "max-md:mt-2"}`}
        >
          <Beam value={share} max={1} hue={positionHue(position)} className="h-2.5" />
          {why && <span className="text-[14.5px] leading-5 text-soft">{why}</span>}
        </span>
      </Link>
    </li>
  );
}
