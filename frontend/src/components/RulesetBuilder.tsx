"use client";

import { useState } from "react";
import {
  ALL_STATS,
  LIMITS,
  OVERRIDE_POSITIONS,
  STAT_GROUPS,
  localProblems,
  startingRuleset,
  type OverridePosition,
  type RulesetDoc,
} from "@/lib/ruleset";
import { STAT_NAMES } from "@/lib/statNames";
import type { StatKey } from "@/lib/types";
import { RateInput } from "./RateInput";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, FIELD_LARGE, LINK_QUIET, TALL } from "./ui/buttons";
import { DetailPanel, PanelPart } from "./ui/DetailPanel";
import { FormError } from "./ui/FormError";
import { SECTION_HEADING } from "./ui/Section";
import { Select } from "./ui/Select";

const GROUP = "text-[17px] leading-6 font-semibold lap:text-name lap:leading-[1.4]";
const REMOVE = `${TALL} px-1 text-mute ${LINK_QUIET}`;

/** A stat as a person says it, in the menus and in what is wrong with a rate. */
const statName = (stat: string) => (Object.hasOwn(STAT_NAMES, stat) ? STAT_NAMES[stat as StatKey] : stat);

/**
 * A new ruleset, in the page's one panel: a name, a rate for every stat, and
 * under them the two things that make a league unusual -- a rate for one
 * position only, and a bonus at a threshold.
 */
export function RulesetBuilder({
  onSave,
  onCancel,
  saving,
  serverError,
}: {
  onSave: (name: string, rules: RulesetDoc) => void;
  onCancel: () => void;
  saving: boolean;
  serverError: string | null;
}) {
  const [name, setName] = useState("");
  const [doc, setDoc] = useState<RulesetDoc>(startingRuleset);

  const problems = localProblems(doc);
  const overrides = doc.position_overrides ?? {};
  const bonuses = doc.bonuses ?? [];

  function setRate(stat: StatKey, value: string) {
    setDoc((d) => ({ ...d, base: { ...d.base, [stat]: value === "" ? 0 : Number(value) } }));
  }

  function setOverride(position: OverridePosition, stat: StatKey, value: string) {
    setDoc((d) => ({
      ...d,
      position_overrides: {
        ...d.position_overrides,
        [position]: { ...(d.position_overrides?.[position] ?? {}), [stat]: Number(value || 0) },
      },
    }));
  }

  function dropOverride(position: OverridePosition) {
    setDoc((d) => {
      const next = { ...(d.position_overrides ?? {}) };
      delete next[position];
      return { ...d, position_overrides: Object.keys(next).length ? next : undefined };
    });
  }

  return (
    <DetailPanel label="New ruleset" sticky={false} className="mt-6 lap:mt-3">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave(name, doc);
        }}
      >
        <h3 className={SECTION_HEADING}>New ruleset</h3>
        <label className="mt-4 block max-w-md text-[15.5px] text-soft lap:mt-2.5 lap:text-note">
          Ruleset name
          <input
            required
            maxLength={64}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Bob's dynasty league"
            className={`mt-2 lap:mt-1 ${FIELD_LARGE}`}
          />
        </label>

        <div className="mt-8 grid gap-x-12 gap-y-8 sm:grid-cols-2 lap:mt-4 lap:gap-x-8 lap:gap-y-4">
          {STAT_GROUPS.map((group) => (
            <fieldset key={group.heading} className="min-w-0">
              <legend className={GROUP}>{group.heading}</legend>
              <div className="mt-2.5 grid gap-2 lap:mt-1 lap:gap-1">
                {group.stats.map(([stat, label]) => (
                  <label key={stat} className="flex items-center justify-between gap-4 text-soft lap:text-note">
                    {label}
                    <RateInput
                      step="0.01"
                      min={-LIMITS.rate}
                      max={LIMITS.rate}
                      value={doc.base[stat]}
                      onChange={(v) => setRate(stat, v)}
                      className="w-24 lap:w-20 shrink-0 text-text"
                    />
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </div>

        <PanelPart className="mt-8 lap:mt-4">
          <h4 className={GROUP}>By position</h4>
          <p className="mt-1 max-w-[52ch] text-soft lap:mt-0.5 lap:max-w-[72ch] lap:text-note">
            Override a rate for one position only. A TE-premium league is this and nothing else: tight
            ends get a higher rate per reception than everyone else.
          </p>

          {(Object.keys(overrides) as OverridePosition[]).map((position) => (
            <div key={position} className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="w-10 font-semibold">{position}</span>
              {Object.entries(overrides[position] ?? {}).map(([stat, rate]) => (
                <label key={stat} className="flex items-center gap-3 text-soft">
                  {statName(stat)}
                  <RateInput
                    step="0.01"
                    value={rate}
                    onChange={(v) => setOverride(position, stat as StatKey, v)}
                    className="w-24 lap:w-20 text-text"
                  />
                </label>
              ))}
              <button type="button" onClick={() => dropOverride(position)} aria-label={`Remove the ${position} override`} className={REMOVE}>
                Remove
              </button>
            </div>
          ))}

          <AddOverride
            taken={Object.keys(overrides) as OverridePosition[]}
            onAdd={(position, stat) => setOverride(position, stat, String(doc.base[stat]))}
          />
        </PanelPart>

        <PanelPart>
          <h4 className={GROUP}>Bonuses</h4>
          <p className="mt-1 max-w-[52ch] text-soft lap:mt-0.5 lap:max-w-[72ch] lap:text-note">
            Extra points once a stat reaches a threshold in a single game. These are what make scoring
            non-linear, which is why a season total is the sum of scored games and never one score
            over summed stats.
          </p>

          {bonuses.map((bonus, i) => (
            <div key={i} className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-soft">
              <Select
                label={`Bonus ${i + 1}: the stat`}
                className="w-[200px] text-text"
                value={bonus.stat}
                onChange={(e) =>
                  setDoc((d) => ({
                    ...d,
                    bonuses: (d.bonuses ?? []).map((b, j) =>
                      j === i ? { ...b, stat: e.target.value as StatKey } : b,
                    ),
                  }))
                }
              >
                {ALL_STATS.map((s) => (
                  <option key={s} value={s}>
                    {statName(s)}
                  </option>
                ))}
              </Select>
              <label className="flex items-center gap-3">
                at or above
                <RateInput
                  value={bonus.gte}
                  min={0}
                  max={LIMITS.bonusThreshold}
                  onChange={(v) =>
                    setDoc((d) => ({
                      ...d,
                      bonuses: (d.bonuses ?? []).map((b, j) =>
                        j === i ? { ...b, gte: Number(v || 0) } : b,
                      ),
                    }))
                  }
                  className="w-24 lap:w-20 text-text"
                />
              </label>
              <label className="flex items-center gap-3">
                is worth
                <RateInput
                  step="0.5"
                  value={bonus.points}
                  onChange={(v) =>
                    setDoc((d) => ({
                      ...d,
                      bonuses: (d.bonuses ?? []).map((b, j) =>
                        j === i ? { ...b, points: Number(v || 0) } : b,
                      ),
                    }))
                  }
                  className="w-20 text-text"
                />
              </label>
              <button
                type="button"
                aria-label={`Remove bonus ${i + 1}`}
                onClick={() =>
                  setDoc((d) => ({ ...d, bonuses: (d.bonuses ?? []).filter((_, j) => j !== i) }))
                }
                className={REMOVE}
              >
                Remove
              </button>
            </div>
          ))}

          {bonuses.length < LIMITS.maxBonuses && (
            <button
              type="button"
              onClick={() =>
                setDoc((d) => ({
                  ...d,
                  bonuses: [...(d.bonuses ?? []), { stat: "rush_yd", gte: 100, points: 3 }],
                }))
              }
              className={`mt-4 ${BUTTON_SECONDARY}`}
            >
              Add a bonus
            </button>
          )}
        </PanelPart>

        {(problems.length > 0 || serverError) && (
          <div className="mt-7 grid gap-2 lap:mt-4">
            {serverError && <FormError>{serverError}</FormError>}
            {problems.map((p) => (
              <FormError key={p}>{p.replace(/^[a-z0-9_]+/, statName)}</FormError>
            ))}
          </div>
        )}

        <div className="mt-7 flex gap-3 lap:mt-4 lap:gap-2">
          <button type="submit" disabled={saving || problems.length > 0} className={BUTTON_PRIMARY}>
            {saving ? "Saving…" : "Save ruleset"}
          </button>
          <button type="button" onClick={onCancel} className={BUTTON_SECONDARY}>
            Cancel
          </button>
        </div>
      </form>
    </DetailPanel>
  );
}

function AddOverride({
  taken,
  onAdd,
}: {
  taken: OverridePosition[];
  onAdd: (position: OverridePosition, stat: StatKey) => void;
}) {
  const available = OVERRIDE_POSITIONS.filter((p) => !taken.includes(p));
  const [picked, setPicked] = useState<OverridePosition | null>(null);
  const [stat, setStat] = useState<StatKey>("rec");
  // Once a position has its override it leaves the menu, which then shows the next one. Read what
  // the menu shows: the last pick would put the next override on the position just done.
  const position = picked && available.includes(picked) ? picked : available[0];

  if (available.length === 0) return null;

  return (
    <div className="mt-4 flex flex-wrap items-center gap-2.5">
      <Select label="Position to override" value={position} onChange={(e) => setPicked(e.target.value as OverridePosition)}>
        {available.map((p) => (
          <option key={p} value={p}>
            {p}
          </option>
        ))}
      </Select>
      <Select label="Stat to override" value={stat} onChange={(e) => setStat(e.target.value as StatKey)}>
        {ALL_STATS.map((s) => (
          <option key={s} value={s}>
            {statName(s)}
          </option>
        ))}
      </Select>
      <button type="button" onClick={() => onAdd(position, stat)} className={BUTTON_SECONDARY}>
        Add override
      </button>
    </div>
  );
}
