import { strict as assert } from "node:assert";
import { beforeEach, describe, it } from "node:test";
import { Children, isValidElement, type ReactElement, type ReactNode, type SelectHTMLAttributes } from "react";
import { render, tags, attribute } from "./support/components.ts";
import { pushed } from "./support/next.ts";
import type { ScoringProfile } from "../src/lib/types.ts";

const { ScoringLink } = await import("../src/components/ui/ScoringLink.tsx");

type Menu = ReactElement<SelectHTMLAttributes<HTMLSelectElement>>;

const profiles = [
  { id: 2, name: "Half PPR", preset: true },
  { id: 3, name: "Full PPR", preset: true },
] as ScoringProfile[];

function setup() {
  const selected: number[] = [];
  const boardParams = new URLSearchParams("profileId=2&season=2026&pos=WR");
  // Its one hook is the router, which the test stands in for, so it can be called as the function it is.
  const link = ScoringLink({
    profiles,
    profileId: 2,
    onProfile: (id) => {
      selected.push(id);
      boardParams.set("profileId", String(id));
    },
  }) as ReactElement<{ children: ReactNode }>;
  const select = Children.toArray(link.props.children).find((c): c is Menu => isValidElement(c) && c.type === "select");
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

  it("is a named menu, whatever is drawn under it", () => {
    const html = render(ScoringLink, { profiles, profileId: 2, onProfile: () => {} });
    const [select] = tags(html, "select");
    assert.equal(attribute(select, "aria-label"), "Change scoring");
    assert.match(html, /<span aria-hidden="true">Change scoring<\/span>/);
  });
});
