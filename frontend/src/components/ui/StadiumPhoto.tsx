import type { ReactNode } from "react";
import { deedOf, stadiumPhoto } from "@/lib/stadiumPhotos";
import { teamColor } from "@/lib/teamColors";

const CREDIT = "relative after:absolute after:-inset-x-1 after:-inset-y-3.5 underline decoration-edge underline-offset-2 hover:text-lit hover:transition-colors";

/**
 * Where a game is played, at the top of a panel, with what the panel is about written over its foot. The photo's
 * author and licence are under it, always: that is what the licences ask. A stadium we have no photo of, or a
 * player with no game, gets the plain ground.
 *
 * It is a dark picture on either palette, so what is written on it is the dark palette's.
 */
export function StadiumPhoto({
  stadium,
  team = null,
  mark,
  height,
  children,
}: {
  /** The API's id for it; null without a game. */
  stadium: string | null | undefined;
  /** Whose colour lies over it, when the panel is about one team or one of its players. */
  team?: string | null;
  /** Written large and faint across the right side: the team's letters. */
  mark?: string;
  /** As a class. */
  height: string;
  children: ReactNode;
}) {
  const photo = stadiumPhoto(stadium);
  const color = teamColor(team);
  return (
    <>
      <div data-theme="dark" className={`relative isolate overflow-hidden bg-raise ${height}`}>
        {photo && (
          // eslint-disable-next-line @next/next/no-img-element -- our own file, already sized and compressed
          <img src={`/stadium/${stadium}.webp`} alt={photo.stadium} className="absolute inset-0 size-full object-cover brightness-[.82]" />
        )}
        {color && (
          <span
            aria-hidden
            className="absolute inset-0 opacity-[.88]"
            style={{ background: `linear-gradient(100deg, ${color} 8%, ${color}99 45%, transparent 85%)` }}
          />
        )}
        {mark && (
          // An ornament: the team is in words on the same picture, at full strength.
          <span
            aria-hidden
            className="absolute right-3 -bottom-3 text-[104px] lap:text-[84px] leading-none font-extrabold tracking-[-0.05em] text-text opacity-20 [font-stretch:80%]"
          >
            {mark}
          </span>
        )}
        <span aria-hidden className="absolute inset-0 bg-[linear-gradient(transparent_10%,color-mix(in_srgb,var(--night)_95%,transparent))]" />
        <div className="absolute inset-x-0 bottom-0 px-5 pb-3 lap:px-inset lap:pb-2">{children}</div>
      </div>
      {photo && (
        <p className="mt-[7px] lap:mt-[5px] px-5 lap:px-inset text-[12px] leading-[17px] text-mute">
          {photo.stadium}. Photo:{" "}
          <a href={photo.page} target="_blank" rel="noopener" className={CREDIT}>
            {photo.author}
          </a>
          ,{" "}
          {deedOf(photo.licence) ? (
            <a href={deedOf(photo.licence)!} target="_blank" rel="noopener" className={CREDIT}>
              {photo.licence}
            </a>
          ) : (
            photo.licence
          )}
          , cropped and darkened
        </p>
      )}
    </>
  );
}
