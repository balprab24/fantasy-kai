import Link from "next/link";
import type { Mover } from "@/lib/movers";
import { Movement } from "../Movement";
import { Icon } from "../ui/Icon";
import { PosLabel } from "../ui/PosLabel";

/** After the ruleset changes: who that moved the most, both ways, in the top 60. Closed until it is asked for. */
export function MoversStrip({
  from,
  to,
  movers,
  hrefFor,
  onOpen,
}: {
  from: string | undefined;
  to: string | undefined;
  movers: { up: Mover[]; down: Mover[] };
  hrefFor: (playerId: number) => string;
  onOpen: (playerId: number) => void;
}) {
  const line = (m: Mover) => (
    <li key={m.playerId}>
      <Link
        href={hrefFor(m.playerId)}
        scroll={false}
        onClick={() => onOpen(m.playerId)}
        className="flex min-h-11 lap:min-h-press min-w-0 items-center gap-3 hover:transition-colors hover:text-lit"
      >
        <span className="w-12 shrink-0">
          <Movement delta={m.delta} baseline={0} />
        </span>
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="type-name min-w-0 truncate">{m.name}</span>
          <PosLabel position={m.position} />
        </span>
        <span className="ml-auto shrink-0 text-[15px] lap:text-note text-soft">
          {m.previous} to {m.rank}
        </span>
      </Link>
    </li>
  );
  return (
    <details aria-label="Biggest moves" className="group/moves mb-3 border-y border-line lap:mb-2">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 text-[15.5px] lap:min-h-control lap:text-note text-soft hover:transition-colors hover:text-lit [&::-webkit-details-marker]:hidden">
        <Icon name="chevronDown" size={14} className="transition-transform duration-200 group-open/moves:rotate-180" />
        The scoring changed. See who moved most
      </summary>
      <p className="max-w-[44em] text-soft">
        {from && to ? (
          <>
            From <span className="font-semibold text-text">{from}</span> to{" "}
            <span className="font-semibold text-text">{to}</span>, the biggest moves in the top 60.
          </>
        ) : (
          <>The biggest moves in the top 60 since the last ruleset.</>
        )}
      </p>
      <div className="mt-2 grid gap-x-14 pb-3 md:grid-cols-2 lap:mt-1 lap:pb-2">
        <ul aria-label="Up the board">{movers.up.map(line)}</ul>
        <ul aria-label="Down the board">{movers.down.map(line)}</ul>
      </div>
    </details>
  );
}
