import type { PointBands } from "@/lib/bands";
import { profileLabel, profileSentence } from "@/lib/profiles";
import { methodNotes, typicalMiss } from "@/lib/projections";
import type { ScoringProfile } from "@/lib/types";
import type { WeekBoard } from "@/lib/weekBoard";
import { BUTTON_ICON, BUTTON_SECONDARY } from "../ui/buttons";
import { Icon } from "../ui/Icon";
import { StatBox } from "../ui/StatBox";

const ID = "points-method";

export function MethodButton() {
  return (
    <button type="button" popoverTarget={ID} aria-label="How these points are made" title="How these points are made" className={BUTTON_ICON}>
      <Icon name="info" size={19} />
    </button>
  );
}

/**
 * How far to trust the numbers: what they are made of, how far off they have been, what they leave out, and what
 * the boxes' colours mean. The API's own words and figures wherever it sends them.
 */
export function Method({ profile, bands, week, picks }: {
  profile: ScoringProfile | undefined;
  /** What a game's points are judged by under it; null until that is known. */
  bands: PointBands | null;
  /** The week's board; undefined on a season's, whose points are all scored already. */
  week: WeekBoard | undefined;
  /** What the kickers' and defenses' points are scored by, when they are what is listed. */
  picks: string | null;
}) {
  const counted = week?.signalsAsOf != null;
  const miss = week && picks === null ? typicalMiss(week.source, counted) : null;
  const method = methodNotes(counted);
  return (
    <div
      id={ID}
      popover="auto"
      // Close is at the end of it, so without this it would open there the next time.
      onBeforeToggle={(e) => {
        if (e.newState === "closed") e.currentTarget.scrollTop = 0;
      }}
      className="m-auto max-h-[calc(100dvh-2.5rem)] max-w-[min(30rem,calc(100vw-2.5rem))] overflow-y-auto overscroll-contain rounded-panel bg-board p-6 text-soft shadow-float backdrop:bg-night/75 md:p-8 lap:rounded-list lap:p-5 lap:text-note"
    >
      {picks !== null ? (
        <>
          <p className="type-row text-text">Kickers and defenses</p>
          <p className="mt-2">
            {picks} Each starts from an average one, and the reasons are what moved it. Kickers are close to a coin flip.
          </p>
        </>
      ) : week && miss ? (
        <>
          <p className="type-row text-text">{week.source.label}</p>
          <p className="mt-2">{week.source.summary}</p>
          {method.counts && <p className="mt-3">{method.counts}</p>}
          {method.role && <p className="mt-3">{method.role}</p>}
          {miss.figures.length > 0 && (
            <>
              <p className="mt-4 font-semibold text-text">{miss.heading}</p>
              <ul className="mt-1.5 space-y-2">
                {miss.figures.map((f) => (
                  <li key={f.text}>
                    {f.text}
                    <span className="block type-small text-mute">Measured on {f.population}.</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="mt-3">{method.ignores}</p>
          <p className="mt-3">{method.statuses}</p>
          {week.dataThrough && (
            <p className="mt-3">
              Built from games through Week {week.dataThrough.week}, {week.dataThrough.season}.
            </p>
          )}
        </>
      ) : (
        <>
          <p className="type-row text-text">What he scored</p>
          <p className="mt-2">
            {profile && `${profileSentence(profile)} `}No point on this board is stored. Every one is worked out when you ask, by the scoring you picked.
          </p>
        </>
      )}
      <p className="mt-4 font-semibold text-text">What the colors mean</p>
      {picks !== null ? (
        <p className="mt-1.5">Bright green is the best quarter of the list, then green, amber and red.</p>
      ) : (
        <>
          {bands && (
            <ul className="mt-2 grid grid-cols-4 gap-1.5 text-center">
              {([["great", `${bands[0]}+`], ["good", `${bands[1]}+`], ["fair", `${bands[2]}+`], ["poor", `Under ${bands[2]}`]] as const).map(([tone, words]) => (
                <li key={tone}>
                  <StatBox tone={tone} className="h-11 text-[15px] lap:h-boxlet lap:text-note">
                    {words}
                  </StatBox>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2">
            Points in a game{profile && ` under ${profileLabel(profile)}`}. These move with the scoring. Snaps, targets, carries and passes go by
            quarters of the busiest players at his position.
          </p>
        </>
      )}
      <button type="button" popoverTarget={ID} popoverTargetAction="hide" className={`mt-5 ${BUTTON_SECONDARY}`}>
        Close
      </button>
    </div>
  );
}
