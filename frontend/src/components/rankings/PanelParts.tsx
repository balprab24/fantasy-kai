import type { ReactNode } from "react";
import { StadiumPhoto } from "../ui/StadiumPhoto";

/** The top of every panel on Rankings: where he plays this week in his team's colour, and his name over it. */
export function Plate({ stadium, team, name, children }: { stadium: string | null; team: string | null; name: string; children: ReactNode }) {
  return (
    <StadiumPhoto stadium={stadium} team={team} mark={team ?? undefined} height="h-[170px]">
      <h2 className="text-[24px] lap:text-about leading-[1.1] font-[620] tracking-[-0.02em] text-balance [font-stretch:118%]">{name}</h2>
      <p className="mt-[3px]">{children}</p>
    </StadiumPhoto>
  );
}

/** The number the panel is about, and what it is. */
export function Lead({ figure, children }: { figure: string; children: ReactNode }) {
  return (
    <div className="mt-3 mb-2 flex items-center gap-3.5 px-5 leading-[1.35] text-soft lap:mt-4 lap:mb-4 lap:gap-3 lap:px-inset lap:text-note">
      <strong className="text-[46px] lap:text-big leading-none font-[580] tracking-[-0.03em] text-lit [font-stretch:120%]">{figure}</strong>
      <span>{children}</span>
    </div>
  );
}

/** What the number is made of: a line each, with its figure at the end. */
export interface PanelLine {
  key: string;
  label: ReactNode;
  figure?: string;
  /** Under the label, smaller: why. */
  note?: string | null;
  /** A laptop has room for the note on the label's own line. */
  beside?: boolean;
  gained?: boolean;
  quiet?: boolean;
}

export function Lines({ lines }: { lines: readonly PanelLine[] }) {
  return (
    <ul className="px-5 lap:px-inset lap:text-note">
      {lines.map(({ key, label, figure, note, beside, gained, quiet }) => (
        <li key={key} className={`flex justify-between gap-4 border-t border-seam py-[9px] lap:py-2.5 ${quiet ? "text-soft" : ""}`}>
          <span className="min-w-0">
            {label}
            {note && <span className={`block text-[13.5px] leading-[18px] lap:text-fine lap:leading-4 text-pretty text-mute ${beside ? "lap:ml-2 lap:inline" : ""}`}>{note}</span>}
          </span>
          {figure !== undefined && <span className={`flex-none font-semibold ${gained ? "text-lit" : quiet ? "font-[420]" : ""}`}>{figure}</span>}
        </li>
      ))}
    </ul>
  );
}

/** A row of small boxes under a heading, each with its own name over it. */
export function Boxes({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="px-5 lap:px-inset">
      <h3 className="mt-4 mb-[7px] text-[14px] font-medium text-mute lap:mt-5 lap:mb-2 lap:text-note">{title}</h3>
      <div className="grid auto-cols-fr grid-flow-col gap-[7px] text-center lap:gap-2">{children}</div>
    </section>
  );
}

export function Box({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <span className="mb-[3px] block text-[13px] text-mute lap:mb-1.5 lap:text-fine">{label}</span>
      {children}
    </div>
  );
}
