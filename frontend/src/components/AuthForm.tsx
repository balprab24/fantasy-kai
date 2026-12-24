"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { StillPlate } from "@/components/landing/StillPlate";
import { BUTTON_JOIN, FIELD_LARGE, LINK_QUIET } from "@/components/ui/buttons";
import { FormError } from "@/components/ui/FormError";
import { useAuth } from "@/lib/auth";
import { authErrorMessage } from "@/lib/authErrors";
import { HOME_FOR_MEMBERS } from "@/lib/landing";
import { useNextParam } from "@/lib/useNextParam";

/**
 * Register and sign in differ by one call and one sentence, so they share a
 * component rather than duplicating a form and drifting apart.
 *
 * `next` is where the account gate was sent from (`RequireAccount`). It comes
 * through `useNextParam`, which reads it without `useSearchParams` (written
 * when these routes were prerendered; every page renders per request since
 * 2026-09-29, and the hook still works either way) and only ever through
 * `safeNext`, because anyone can write it.
 */
export function AuthForm({ mode }: { mode: "sign-in" | "register" }) {
  const router = useRouter();
  const { status, signIn, register } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const next = useNextParam();

  const registering = mode === "register";

  // Already a member: this page has nothing to offer, so go where they were headed.
  useEffect(() => {
    if (status === "signed-in" && !busy) router.replace(next ?? HOME_FOR_MEMBERS);
  }, [status, busy, next, router]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await (registering ? register(email, password) : signIn(email, password));
      router.push(next ?? HOME_FOR_MEMBERS);
    } catch (e) {
      setError(authErrorMessage(e));
      setBusy(false);
    }
  }

  const carry = next ? `?next=${encodeURIComponent(next)}` : "";

  // From lg the form stands on the page's content edge with the product beside
  // it, rather than centred alone in an empty field.
  return (
    <div className="page-width grid items-center gap-x-[clamp(48px,7vw,112px)] pt-3.5 md:pt-13 lg:grid-cols-[430px_minmax(0,1fr)] lg:pt-20">
      <div className="w-full max-w-[430px]">
        <h1 className="type-big text-[44px] md:text-[clamp(56px,4.4vw,76px)] lg:whitespace-nowrap">
          {registering ? "Join the Kai." : "Welcome back."}
        </h1>
        <p className="mt-4 text-[17px] leading-[26px] text-soft">
          {registering
            ? "An email and a password. Free, no ads, nothing to upgrade to."
            : "Sign in for this week, the rankings and the scoring you saved."}
        </p>

        <form onSubmit={submit} className="mt-7 grid gap-[18px]">
          <label className="block text-[15.5px] text-soft">
            Email
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={`mt-2 ${FIELD_LARGE}`}
            />
          </label>

          <label className="block text-[15.5px] text-soft">
            Password
            <input
              type="password"
              required
              minLength={registering ? 12 : undefined}
              maxLength={128}
              autoComplete={registering ? "new-password" : "current-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={`mt-2 ${FIELD_LARGE}`}
            />
            {registering && <span className="mt-2 block text-[14.5px] text-mute">At least 12 characters</span>}
          </label>

          {error && <FormError>{error}</FormError>}

          <button type="submit" disabled={busy} className={`${BUTTON_JOIN} w-full`}>
            {busy ? "Working…" : registering ? "Create account" : "Sign in"}
          </button>
        </form>

        <p className="mt-6 text-soft">
          {registering ? "Already a member? " : "Not a member yet? "}
          <Link href={(registering ? "/login" : "/register") + carry} className={`inline-flex min-h-11 items-center text-text ${LINK_QUIET}`}>
            {registering ? "Sign in" : "Join the Kai"}
          </Link>
        </p>
      </div>
      <div className="hidden lg:block">
        <StillPlate />
      </div>
    </div>
  );
}
