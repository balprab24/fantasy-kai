import { formatPoints, toBoardRows } from "@/lib/board";
import { positionHue } from "@/lib/positions";
import { Beam } from "../ui/Beam";
import { PosLabel } from "../ui/PosLabel";
import { HERO_SEASON, HERO_THROUGH_WEEK, MIXER_BOARDS } from "./heroData";

/** Rows shown: enough to be the board, few enough to sit beside a form. */
const ROWS = 7;

/**
 * The product, still, beside the sign-in and register forms: the top of the
 * season's real Half PPR board, the one the landing's hero opens on. Nothing
 * moves and nothing is pressable -- it says what the form opens, so the page
 * is not a form alone in an empty field. Decorative (`aria-hidden`): the form
 * beside it is the page.
 */
export function StillPlate() {
  const rows = toBoardRows(MIXER_BOARDS["0.5|4"]).slice(0, ROWS);
  return (
    <div aria-hidden className="select-none">
      <p className="pb-2.5 text-[14px] leading-[18px] text-mute">
        Half PPR, {HERO_SEASON} through Week {HERO_THROUGH_WEEK}
      </p>
      <ol>
        {rows.map((row) => (
          <li key={row.playerId} className="flex h-[62px] items-center gap-4 border-t border-line">
            <span className="w-5 shrink-0 text-[15px] text-mute">{row.rank}</span>
            <span className="flex w-[272px] shrink-0 items-baseline gap-2">
              <span className="type-name truncate">{row.name}</span>
              <PosLabel position={row.position} team={row.team} />
            </span>
            <Beam value={row.share} max={1} hue={positionHue(row.position)} className="h-2.5 flex-1" />
            <span className="w-14 shrink-0 text-right text-[18px] font-semibold">{formatPoints(row.points)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
