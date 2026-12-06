import Link from "next/link";
import type { ReactNode } from "react";
import { compactRowName, type CompactFigure, type CompactMove } from "@/lib/compactRow";
import { Movement } from "../Movement";
import { PositionChip } from "../ui/PositionChip";

/**
 * One player in two lines, for a phone: the rank, who he is, and the two figures people come
 * for, all inside 360px with nothing to scroll sideways.
 *
 *   rank  | name                      primary
 *   move  | [POS n] team · meta       secondary
 *
 * Presentational on purpose: it knows nothing of the board's row type, so the week's
 * projections (docs/frontend-rescope.md step 2) can feed it the same way, and put a lock and
 * a kickoff in `trailing`.
 *
 * The whole row is one link: one Tab stop, and the tap target is the full row. It opens the
 * player the way the table's row does -- the same `href`, `scroll={false}` so the board stays
 * where it is under the overlay, and `onOpen` so the board can note its place. Never a
 * `router.replace` or `history.replaceState` here: the overlay is an intercepted route, and
 * docs/development.md has what those do to it.
 *
 * Its accessible name is the row in words (`compactRowName`); the drawing inside is hidden
 * from assistive technology so nothing is read twice. Anything put in `trailing` is drawn but
 * not read, so a caller that puts words there must add them to the name -- and it sits inside
 * the row's link, so it must never be interactive itself.
 *
 * The focus ring is the app's own `:focus-visible` rule in globals.css -- 2px of energy blue,
 * around the whole row. That rule sits outside every cascade layer, so it beats any
 * `focus-visible:` utility a component adds (measured: `-outline-offset-2` here computed to
 * +2px); the one thing a row must not do is switch it off.
 */
export function CompactRow({
  rank,
  name,
  href,
  onOpen,
  position,
  posRank,
  team,
  meta,
  primary,
  secondary,
  move,
  trailing,
  badge,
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
  team: string | null;
  /** After the team on the second line: "12 games" on the board. */
  meta: string;
  primary: CompactFigure;
  secondary: CompactFigure | null;
  /** Null when the board shows no movement. */
  move: CompactMove | null;
  trailing?: ReactNode;
  /**
   * A mark after the position chip on the second line -- /week's Questionable or Doubtful. Drawn
   * and hidden like the rest of the row, so whatever it says must also be in `extraName`.
   */
  badge?: ReactNode;
  /** Words for what the caller drew beyond the row's own fields, read after them. */
  extraName?: readonly string[];
  /** The player whose view is open over the board keeps an energy edge. */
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
        className={`grid min-h-14 ${trailing ? "grid-cols-[3rem_minmax(0,1fr)_auto_auto]" : "grid-cols-[3rem_minmax(0,1fr)_auto]"} items-center gap-x-3 py-1.5 pr-2 transition-colors duration-150 hover:bg-well active:bg-well ${open ? "shadow-[inset_3px_0_0_var(--color-energy)]" : ""}`}
      >
        <span aria-hidden className="flex flex-col items-end gap-1">
          <span className={`type-figure tabular text-[17px] ${rank <= 3 ? "text-ink" : "text-mute"}`}>{rank}</span>
          {move && <Movement delta={move.delta} baseline={move.baseline} size="sm" />}
        </span>
        <span aria-hidden className="min-w-0">
          <span className="block truncate text-[15px] leading-5 font-semibold text-ink">{name}</span>
          <span className="mt-1 flex min-w-0 items-center gap-1.5 text-[13px] leading-5 text-mute">
            <PositionChip position={position} rank={posRank} />
            {badge}
            <span className="min-w-0 truncate">
              {team ?? "—"} · {meta}
            </span>
          </span>
        </span>
        <span aria-hidden className="tabular text-right">
          <span data-figure="primary" className="block text-[15px] leading-5 font-semibold text-ink">
            {primary.value}
          </span>
          {secondary && (
            <span data-figure="secondary" className="mt-1 block text-[13px] leading-5 text-mute">
              {secondary.value}
            </span>
          )}
        </span>
        {trailing}
      </Link>
    </li>
  );
}
