import { DetailPanel, PanelPart } from "@/components/ui/DetailPanel";
import { presetRates } from "@/lib/receipt";
import { LIMITS } from "@/lib/ruleset";
import { sheetRows } from "@/lib/rulesSheet";

/**
 * What a ruleset is, as the Scoring page builds one: every rate a league sets,
 * grouped the way a league's settings page groups them. The values are a real
 * ruleset -- Half PPR with 6-point passing touchdowns, the rules most of the
 * hero's mixer turns on -- worked out from V3's rates (`lib/rulesSheet.ts`,
 * held to the migration by `tests/lib.test.ts`), not typed. The two lines at
 * the foot say what else the builder takes, within the limits the server
 * enforces (`LIMITS`). A sheet to read, not a form: nothing on it is pressable.
 */
const GROUPS = sheetRows({ ...presetRates(0.5), pass_td: 6 });

export function RulesSheet() {
  return (
    <DetailPanel label="A saved ruleset" sticky={false}>
      <div className="flex items-baseline justify-between gap-4">
        <h3 className="type-row">My league</h3>
        <p className="type-small text-mute">A saved ruleset</p>
      </div>
      <PanelPart className="grid grid-cols-2 gap-x-8 gap-y-6">
        {GROUPS.map((g) => (
          <dl key={g.heading} className="min-w-0">
            <dt className="pb-1 type-small text-mute">{g.heading}</dt>
            {g.rows.map(([what, value]) => (
              <dd key={what} className="flex items-baseline justify-between gap-4 border-t border-seam py-2">
                <span className="text-soft">{what}</span>
                <span className="font-semibold">{value}</span>
              </dd>
            ))}
          </dl>
        ))}
      </PanelPart>
      <PanelPart className="space-y-2 text-[15px] text-soft">
        <p>
          <span className="font-semibold text-text">Position overrides.</span> Pay one position differently: a
          tight-end premium is one line.
        </p>
        <p>
          <span className="font-semibold text-text">Bonuses.</span> Points for reaching a mark in a game, up to{" "}
          {LIMITS.maxBonuses} of them.
        </p>
      </PanelPart>
    </DetailPanel>
  );
}
