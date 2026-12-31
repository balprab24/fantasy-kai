"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { PasswordField } from "@/components/PasswordField";
import { FormError } from "@/components/ui/FormError";
import { PageHead } from "@/components/ui/PageHead";
import { Skeleton } from "@/components/ui/StatusMessage";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, LINK_QUIET } from "@/components/ui/buttons";
import { useAuth } from "@/lib/auth";
import { authErrorMessage } from "@/lib/authErrors";
import { CONTACT } from "@/lib/contact";
import { useHydrated } from "@/lib/useHydrated";

const GOES = [
  "Your email address and password",
  "Your leagues, with their teams, rosters and schedules",
  "Scoring you wrote",
  "Your sign-ins, on every device",
];

/** What goes, and the password that makes it go. It stays here afterwards, to say that it's done. */
export function DeleteAccount() {
  const { status } = useAuth();
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <div className="page-width">
        {/* The button they pressed is gone, so the keyboard and a screen reader are brought here. */}
        <div ref={(said) => said?.focus()} tabIndex={-1} className="focus:outline-none">
          <PageHead title="Your account is deleted">
            Everything that was in it is gone from our database, and you&rsquo;re signed out on every device.
          </PageHead>
        </div>
      </div>
    );
  }
  return (
    <div className="page-width">
      <PageHead title="Delete your account">It happens right away, and we can&rsquo;t undo it.</PageHead>
      <div className="mt-6 mb-12 max-w-[34em] lap:mt-5 lap:mb-9 lap:leading-5">
        <h2 className="font-semibold">What is deleted</h2>
        <ul className="mt-2 grid list-disc gap-1 pl-5 text-soft marker:text-mute">
          {GOES.map((what) => (
            <li key={what}>{what}</li>
          ))}
        </ul>
        <p className="mt-3 text-soft">
          Nothing changes on Sleeper or ESPN. Our backups keep a copy until they&rsquo;re deleted too:{" "}
          <Link href="/privacy" className={`text-text lap:py-1 ${LINK_QUIET}`}>
            Privacy
          </Link>{" "}
          says how long that is.
        </p>
        {status === "restoring" ? (
          <div className="mt-6" aria-busy="true">
            <span className="sr-only">Checking your account</span>
            <Skeleton className="h-11 w-full lap:h-control" />
          </div>
        ) : status === "signed-in" ? (
          <PasswordForm onDeleted={() => setDone(true)} />
        ) : (
          <div className="mt-6 border-t border-line pt-5">
            <Link href="/login?next=%2Fdelete-account" className={BUTTON_PRIMARY}>
              Sign in to delete it
            </Link>
            <p className="mt-4 text-soft">
              Can&rsquo;t sign in? Email{" "}
              <a href={`mailto:${CONTACT}`} className={`text-text lap:py-1 ${LINK_QUIET}`}>
                {CONTACT}
              </a>{" "}
              from the address you signed up with, and a person will do it.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function PasswordForm({ onDeleted }: { onDeleted: () => void }) {
  const { deleteAccount } = useAuth();
  const password = useRef<HTMLInputElement>(null);
  const [shown, setShown] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ready = useHydrated();

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    setShown(false);
    try {
      await deleteAccount(password.current!.value);
      onDeleted();
    } catch (e) {
      setError(authErrorMessage(e));
      setBusy(false);
    }
  }

  // `method="post"` and a field with no name, as in AuthForm: the password must never be in an address.
  return (
    <form method="post" onSubmit={submit} className="mt-6 grid gap-4 border-t border-line pt-5">
      <PasswordField ref={password} isNew={false} shown={shown} onShow={setShown} />
      {error && <FormError>{error}</FormError>}
      <div className="flex flex-wrap gap-2.5">
        <button
          type="submit"
          disabled={!ready}
          aria-disabled={busy}
          className={`${BUTTON_PRIMARY} aria-disabled:cursor-progress aria-disabled:opacity-50`}
        >
          {busy ? "Deleting…" : "Delete my account"}
        </button>
        <Link href="/teams" className={BUTTON_SECONDARY}>
          Keep it
        </Link>
      </div>
    </form>
  );
}
