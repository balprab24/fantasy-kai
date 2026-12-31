import type { PointBands } from "@/lib/bands";
import { profileLabel, profileSentence } from "@/lib/profiles";
import { methodNotes, typicalMiss } from "@/lib/projections";
import type { ScoringProfile } from "@/lib/types";
import type { WeekBoard } from "@/lib/weekBoard";
import { About, AboutButton, AboutPart } from "../ui/About";
import { StatBox } from "../ui/StatBox";

export const MethodButton = () => <AboutButton label="How these points are made" />;

/**
 * How far to trust the numbers: what they are made of, how far off they have been, what they leave out, and what
 * the boxes' colours mean. The API's own words and figures wherever it sends them.
 */
export function Method({ profile, bands, week, picks, covers }: {
  profile: ScoringProfile | undefined;
  /** What a game's points are judged by under it; null until that is known. */
  bands: PointBands | null;
  /** The week's board; undefined on a season's, whose points are all scored already. */
  week: WeekBoard | undefined;
  /** What the kickers' and defenses' points are scored by, when they are what is listed. */
  picks: string | null;
  /** Whom the list has and whom it leaves out, and as of when. */
  covers: readonly string[];
}) {
  const counted = week?.signalsAsOf != null;
  const miss = week && picks === null ? typicalMiss(week.source, counted) : null;
  const method = methodNotes(counted);
  return (
    <About title={picks !== null ? "Kickers and defenses" : week && miss ? week.source.label : "What he scored"}>
      {picks !== null ? (
        <p>
          {picks} Each starts from an average one, and the reasons are what moved it. Kickers are close to a coin flip.
        </p>
      ) : week && miss ? (
        <>
          <p>{week.source.summary}</p>
          {method.counts && <p>{method.counts}</p>}
          {method.role && <p>{method.role}</p>}
          {miss.figures.length > 0 && (
            <AboutPart title={miss.heading}>
              <ul className="space-y-2">
                {miss.figures.map((f) => (
                  <li key={f.text}>
                    {f.text}
                    <span className="block type-small text-mute">Measured on {f.population}.</span>
                  </li>
                ))}
              </ul>
            </AboutPart>
          )}
          <p>{method.ignores}</p>
          <p>{method.statuses}</p>
          {profile?.preset && <p>{profileSentence(profile)}</p>}
          {week.dataThrough && (
            <p>
              Built from games through Week {week.dataThrough.week}, {week.dataThrough.season}.
            </p>
          )}
        </>
      ) : (
        <p>
          {profile && `${profileSentence(profile)} `}No point on this board is stored. Every one is worked out when you ask, by the scoring you picked.
        </p>
      )}
      {covers.map((line) => (
        <p key={line}>{line}</p>
      ))}
      <AboutPart>
        {picks !== null ? (
          <p>Bright green is the best quarter of the list, then green, amber and red.</p>
        ) : (
          <>
            {bands && (
              <ul className="grid grid-cols-4 gap-1.5 text-center">
                {([["great", `${bands[0]}+`], ["good", `${bands[1]}+`], ["fair", `${bands[2]}+`], ["poor", `Under ${bands[2]}`]] as const).map(([tone, words]) => (
                  <li key={tone}>
                    <StatBox tone={tone} className="h-11 text-[15px] lap:h-boxlet lap:text-note">
                      {words}
                    </StatBox>
                  </li>
                ))}
              </ul>
            )}
            <p>
              Points in a game{profile && ` under ${profileLabel(profile)}`}. These move with the scoring. Snaps, targets, carries and passes go by
              quarters of the busiest players at his position.
            </p>
          </>
        )}
      </AboutPart>
    </About>
  );
}
