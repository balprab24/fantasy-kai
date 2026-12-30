"use client";

import Link from "next/link";
import { useAuth } from "@/lib/auth";

const LOOK = "inline-flex h-11 lap:h-press items-center text-[15px] lap:text-note whitespace-nowrap text-soft hover:transition-colors hover:text-lit";

/** Sign out, or sign in: the quiet word at the end of the header, on a phone and a desktop alike. */
export function AccountButton() {
  const { status, signOut } = useAuth();

  if (status === "restoring") {
    // Deliberately blank rather than "Sign in": the refresh cookie is still
    // being traded for a token, and flashing the signed-out state at a
    // signed-in user on every reload is a worse lie than a gap.
    return <span className="h-11 lap:h-press w-14" aria-hidden />;
  }

  if (status === "signed-in") {
    // A full load of `/`, not a router push: the account gate is already
    // replacing this page with `/login` the moment status flips, and two
    // client navigations race. A hard load also leaves nothing of the session
    // in memory -- the refresh cookie was revoked by the call that just returned.
    // `finally`: signOut clears local state even when the logout call fails,
    // and then rethrows -- which must not strand a signed-out user on a
    // members' page waiting for a redirect the throw skipped.
    const leave = async () => {
      try {
        await signOut();
      } finally {
        window.location.replace("/");
      }
    };
    return (
      <button type="button" onClick={() => void leave()} className={LOOK}>
        Sign out
      </button>
    );
  }

  return (
    <Link href="/login" className={LOOK}>
      Sign in
    </Link>
  );
}
