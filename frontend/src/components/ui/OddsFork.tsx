import { PracticeLamp, type Practice } from "./PracticeLamp";

/** The three ways a last practice can go, and what follows each. */
export type ForkArm = "full" | "limited" | "none";

const ARMS: { arm: ForkArm; label: string; lamp: Practice }[] = [
  { arm: "full", label: "Full", lamp: "full" },
  { arm: "limited", label: "Limited", lamp: "limited" },
  { arm: "none", label: "None", lamp: "none" },
];

/**
 * The chance he plays after a full practice, a limited one and none, side by side. The one he is in
 * now sits on `raise`, in the brighter type, and says so in words for a screen reader.
 *
 * It draws the chances it is given and works none out. A chance nobody can give (`null`) is a dash:
 * "we don't know" and "0%" are different answers.
 */
export function OddsFork({
  chances,
  current,
}: {
  /** Percent, 0 to 100. */
  chances: Record<ForkArm, number | null>;
  current: ForkArm | null;
}) {
  return (
    <div role="group" aria-label="Chance he plays, by last practice" className="-mx-2 flex gap-1">
      {ARMS.map(({ arm, label, lamp }) => {
        const here = arm === current;
        const chance = chances[arm];
        return (
          <span
            key={arm}
            data-arm={arm}
            className={`flex-1 rounded-control pt-2.5 pb-[11px] lap:pt-1.5 lap:pb-[7px] text-center ${here ? "bg-raise" : ""}`}
          >
            <span className={`flex items-center justify-center gap-[7px] type-small leading-[18px] ${here ? "text-text" : "text-mute"}`}>
              <PracticeLamp practice={lamp} size={13} />
              {label}
            </span>
            <span className={`mt-[5px] block ${here ? "text-[22px] leading-[25px] font-semibold text-text lap:text-about" : "text-[18px] leading-[25px] font-[480] text-soft lap:text-part"}`}>
              {chance === null ? (
                <>
                  <span aria-hidden>–</span>
                  <span className="sr-only">not known</span>
                </>
              ) : (
                `${Math.round(chance)}%`
              )}
            </span>
            {here && <span className="sr-only">where he is now</span>}
          </span>
        );
      })}
    </div>
  );
}
