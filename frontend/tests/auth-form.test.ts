/**
 * The two sign-in pages, rendered as the server sends them: what a password manager and a keyboard
 * find, and what is true before the page's script has arrived.
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createElement } from "react";
import { attribute, render, tags, text } from "./support/components.ts";

const { AuthForm } = await import("../src/components/AuthForm.tsx");
const { PasswordField } = await import("../src/components/PasswordField.tsx");
const { Providers } = await import("../src/app/providers.tsx");

const page = (mode: "sign-in" | "register") => render(Providers, { children: createElement(AuthForm, { mode }) });
const input = (html: string, id: string) => tags(html, "input").find((tag) => attribute(tag, "id") === id)!;
const field = (shown: boolean) => render(PasswordField, { ref: null, isNew: false, shown, onShow: () => {} });

describe("the sign-in pages' form", () => {
  it("tells a password manager which password it is", () => {
    for (const [mode, kind] of [["sign-in", "current-password"], ["register", "new-password"]] as const) {
      const html = page(mode);
      assert.equal(attribute(input(html, "email"), "autoComplete"), "email");
      assert.equal(attribute(input(html, "password"), "autoComplete"), kind);
      assert.equal(attribute(input(html, "password"), "type"), "password");
    }
  });

  it("asks for 12 characters only of a new password, and says so beside it", () => {
    assert.match(input(page("register"), "password"), /minlength="12"/i);
    assert.equal(attribute(input(page("register"), "password"), "aria-describedby"), "password-rule");
    assert.match(page("register"), /id="password-rule"[^>]*>At least 12 characters</);
    assert.doesNotMatch(input(page("sign-in"), "password"), /minlength|aria-describedby/i);
  });

  it("cannot be sent before its script is there, and could not put a password in the address if it were", () => {
    for (const mode of ["sign-in", "register"] as const) {
      const html = page(mode);
      const submit = tags(html, "button").filter((tag) => attribute(tag, "type") === "submit");
      assert.equal(submit.length, 1);
      assert.match(submit[0], /\sdisabled=""/);
      assert.equal(tags(html, "input").length, 2);
      for (const tag of tags(html, "input")) assert.equal(attribute(tag, "name"), null, tag);
    }
  });
});

describe("the show password button", () => {
  it("shows and hides the text, and says which it will do", () => {
    assert.equal(attribute(input(field(false), "password"), "type"), "password");
    assert.equal(attribute(input(field(true), "password"), "type"), "text");
    assert.match(text(field(false)), /Show password$/);
    assert.match(text(field(true)), /Hide password$/);
  });

  it("never sends the form, and comes after the field for a keyboard", () => {
    const html = field(false);
    assert.equal(attribute(tags(html, "button")[0], "type"), "button");
    assert.ok(html.indexOf("<input") < html.indexOf("<button"));
  });

  it("keeps a shown password away from the browser's spell checker", () => {
    assert.match(input(field(true), "password"), /spellcheck="false"/i);
  });
});

it("each sign-in page has its own title", () => {
  const title = (route: string) =>
    /metadata: Metadata = \{ title: "([^"]+)" \}/.exec(readFileSync(new URL(`../src/app/(auth)/${route}/page.tsx`, import.meta.url), "utf8"))?.[1];
  assert.equal(title("register"), "Join, Fantasy Kai");
  assert.equal(title("login"), "Sign in, Fantasy Kai");
});
