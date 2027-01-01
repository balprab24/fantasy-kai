import type { Metadata } from "next";
import { DeleteAccount } from "@/components/DeleteAccount";
import { AppShell } from "@/components/shell/AppShell";

export const metadata: Metadata = { title: "Delete your account, Fantasy Kai" };

/**
 * Outside the account gate, like /privacy: somebody who can't sign in needs it to say what to do instead, and a member
 * whose account has just gone is still on it.
 */
export default function DeleteAccountPage() {
  return (
    <AppShell>
      <DeleteAccount />
    </AppShell>
  );
}
