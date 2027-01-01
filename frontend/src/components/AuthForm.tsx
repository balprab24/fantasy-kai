"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { PasswordField } from "@/components/PasswordField";
import { BUTTON_JOIN, FIELD_LARGE, LINK_QUIET } from "@/components/ui/buttons";
import { FormError } from "@/components/ui/FormError";
import { useAuth } from "@/lib/auth";
import { authErrorMessage } from "@/lib/authErrors";
import { HOME_FOR_MEMBERS } from "@/lib/landing";
import { useHydrated } from "@/lib/useHydrated";
import { useNextParam } from "@/lib/useNextParam";

/**
 * Register and sign in differ by one call and one sentence, so they share a
 * component rather than duplicating a form and drifting apart. The picture behind
 * it is the layout's (`app/(auth)/layout.tsx`).
 *
 * `next` is where the account gate was sent from (`RequireAccount`). It comes
 * through `useNextParam`, which reads it without `useSearchParams` (written
 * when these routes were prerendered; every page renders per request since
 * 2026-09-29, and the hook still works either way) and only ever through
 * `safeNext`, because anyone can write it.
 *
 * On a slow connection the form is on screen before its script is, and three things follow:
 * - The fields keep their own text and are read when the form is sent, so what someone typed, or a
 *   password manager filled in, before the script arrived still counts.
 * - The button waits for the script. Until then the browser would send the form itself, which
 *   reloads the page and loses both the text and `?next=`.
 * - The email and password must never be in an address. If the browser ever did send the form itself,
 *   a field with no `name` is left out of it, and `method="post"` keeps a form's fields out of the URL.
 */
export function AuthForm({ mode }: { mode: "sign-in" | "register" }) {
  const router = useRouter();
  const { status, signIn, register } = useAuth();
  const email = useRef<HTMLInputElement>(null);
  const password = useRef<HTMLInputElement>(null);
  const [shown, setShown] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ready = useHydrated();
  const next = useNextParam();

  const registering = mode === "register";

  // Already a member: this page has nothing to offer, so go where they were headed.
  useEffect(() => {
    if (status === "signed-in" && !busy) router.replace(next ?? HOME_FOR_MEMBERS);
  }, [status, busy, next, router]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    // Sent as a password again, so a browser offers to save it as one and never remembers it as text.
    setShown(false);
    try {
      await (registering ? register : signIn)(email.current!.value, password.current!.value);
      router.push(next ?? HOME_FOR_MEMBERS);
    } catch (e) {
      setError(authErrorMessage(e));
      setBusy(false);
    }
  }

  const carry = next ? `?next=${encodeURIComponent(next)}` : "";

  return (
    <div className="grid w-full max-w-[430px] grid-cols-[minmax(0,1fr)] gap-[18px]">
      <h1 className="type-big text-[min(44px,11.3cqw)] whitespace-nowrap lg:text-[clamp(64px,4.7cqw,92px)]">
        {registering ? "Join the Kai." : "Welcome back."}
      </h1>
      <p className="mb-1.5 text-[17px] leading-[26px] text-soft">
        {registering
          ? "An email and a password. Free, no ads. Then connect Sleeper with just your username."
          : "Sign in for this week, the rankings and the scoring you saved."}
      </p>

      <form method="post" onSubmit={submit} className="grid gap-[18px]">
        <label className="grid gap-[7px] text-[15.5px] leading-6 text-soft">
          Email
          <input ref={email} id="email" type="email" required autoComplete="email" className={FIELD_LARGE} />
        </label>

        <PasswordField ref={password} isNew={registering} shown={shown} onShow={setShown} />

        {error && <FormError>{error}</FormError>}

        {/* Busy is `aria-disabled`: a button that is really disabled drops the keyboard's place on the page. */}
        <button
          type="submit"
          disabled={!ready}
          aria-disabled={busy}
          className={`${BUTTON_JOIN} w-full disabled:cursor-progress disabled:opacity-100 aria-disabled:cursor-progress aria-disabled:opacity-50`}
        >
          {busy ? "Working…" : registering ? "Create account" : "Sign in"}
        </button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-x-6 text-[16px] text-soft">
        <p>
          {registering ? "Already a member? " : "Not a member yet? "}
          <Link href={(registering ? "/login" : "/register") + carry} className={`inline-block py-[11px] text-text ${LINK_QUIET}`}>
            {registering ? "Sign in" : "Join the Kai"}
          </Link>
        </p>
        <Link href="/privacy" className={`py-[11px] ${LINK_QUIET}`}>
          Privacy
        </Link>
      </div>
    </div>
  );
}
