import { strict as assert } from "node:assert";
import { beforeEach, describe, it } from "node:test";
import { Children, isValidElement, type ComponentProps, type ReactElement, type ReactNode } from "react";
import "./support/components.ts";
import { pushed } from "./support/next.ts";

const { FilterBar } = await import("../src/components/rankings/FilterBar.tsx");
const { Select } = await import("../src/components/ui/Select.tsx");

type ScoringSelect = ReactElement<ComponentProps<typeof Select>>;

/** The board's Scoring menu, found in what `FilterBar` returns, so its real handler can be called. */
function scoringSelect(node: ReactNode): ScoringSelect | undefined {
  for (const child of Children.toArray(node)) {
    if (!isValidElement<{ label?: string; children?: ReactNode }>(child)) continue;
    if (child.type === Select && child.props.label === "Scoring") return child as ScoringSelect;
    const found = scoringSelect(child.props.children);
    if (found) return found;
  }
}

function setup() {
  const selected: number[] = [];
  const boardParams = new URLSearchParams("profileId=2&season=2026&pos=WR");
  const ignore = () => {};
  // FilterBar calls no React hook of its own, so it can be called as the function it is.
  const select = scoringSelect(
    FilterBar({
      profiles: [
        { id: 2, name: "Half PPR", preset: true },
        { id: 3, name: "Full PPR", preset: true },
      ],
      profileId: 2,
      onProfile: (id) => {
        selected.push(id);
        boardParams.set("profileId", String(id));
      },
      view: "overview", onView: ignore, season: 2026, onSeason: ignore, scope: "season", onScope: ignore,
      position: "WR", onPosition: ignore, find: "", onFind: ignore, filtersOpen: false, onFilters: ignore,
    }),
  );
  assert.ok(select, "the Scoring menu was not found");
  const options = Children.toArray(select.props.children).filter(isValidElement) as ReactElement<{ value: string; children: ReactNode }>[];
  const last = options.at(-1)!;
  assert.equal(last.props.children, "+ New ruleset…");
  /** Choose a value the way the browser does: the handler reads the menu's own element. */
  const choose = (value: string) => {
    const currentTarget = { value };
    select.props.onChange!({ currentTarget, target: currentTarget } as unknown as React.ChangeEvent<HTMLSelectElement>);
    return currentTarget;
  };
  return { select, newValue: last.props.value, choose, selected, boardParams };
}

describe("scoring select", () => {
  beforeEach(() => void pushed.splice(0));

  it("navigates to the existing create flow without selecting a profile or changing profileId", () => {
    const { select, newValue, choose, selected, boardParams } = setup();
    const before = boardParams.toString();
    const menu = choose(newValue);
    assert.deepEqual(pushed, ["/profiles"]);
    assert.deepEqual(selected, []);
    assert.equal(boardParams.toString(), before);
    assert.equal(boardParams.get("profileId"), "2");
    assert.equal(menu.value, "2");
    assert.equal(select.props.value, 2);
  });

  it("still selects an existing ruleset without navigating away", () => {
    const { choose, selected, boardParams } = setup();
    choose("3");
    assert.deepEqual(selected, [3]);
    assert.deepEqual(pushed, []);
    assert.equal(boardParams.get("profileId"), "3");
  });
});
