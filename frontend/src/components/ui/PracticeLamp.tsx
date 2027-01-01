/** A day's practice: he did all of it, some, none, it is today's, or it is still to come. */
export type Practice = "full" | "limited" | "none" | "today" | "later";

const LAMP: Record<Practice, string> = {
  full: "lamp-full",
  limited: "lamp-limited",
  none: "lamp-ring",
  today: "lamp-today",
  later: "lamp-later",
};

/** The word beside the lamp. A missed practice is "None": "Out" is a player ruled out of the game. */
export const PRACTICE_WORDS: Record<Practice, string> = {
  full: "Full",
  limited: "Limited",
  none: "None",
  today: "Today",
  later: "",
};

/** One practice as a lamp: lit, half lit, a ring, a dashed ring, or dark. The word goes beside it. */
export function PracticeLamp({ practice, size = 14 }: { practice: Practice; size?: number }) {
  return <span aria-hidden data-lamp={practice} className={`lamp ${LAMP[practice]}`} style={{ width: size, height: size }} />;
}

/**
 * A player's practice week: each day, its lamp, and what it means in a word, so the lamps are never
 * the only cue.
 */
export function PracticeWeek({ days }: { days: readonly { day: string; practice: Practice }[] }) {
  return (
    <div role="group" aria-label="Practice this week" className="flex flex-wrap gap-x-7 gap-y-3 lap:gap-x-5 lap:gap-y-1.5 lap:text-note">
      {days.map(({ day, practice }) => (
        <span key={day} className="grid justify-items-start gap-[7px] lap:gap-1">
          <span className="type-small leading-[18px] text-mute">{day}</span>
          <span className="flex min-h-[18px] items-center gap-2 leading-[18px]">
            <PracticeLamp practice={practice} size={16} />
            {PRACTICE_WORDS[practice] || <span className="sr-only">Not yet</span>}
          </span>
        </span>
      ))}
    </div>
  );
}
