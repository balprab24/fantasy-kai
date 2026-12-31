import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/AppShell";
import { Facts } from "@/components/ui/Facts";
import { PageHead } from "@/components/ui/PageHead";
import { LINK_QUIET } from "@/components/ui/buttons";
import { CONTACT } from "@/lib/contact";

export const metadata: Metadata = { title: "Privacy, Fantasy Kai" };

const LINK = `text-text lap:py-1 ${LINK_QUIET}`;
const Email = () => (
  <a href={`mailto:${CONTACT}`} className={LINK}>
    {CONTACT}
  </a>
);

/**
 * What is true of the code, the server and the backups on the date at the top, and nothing we only mean to do. A change to
 * any of it changes the words here and the date: tests/privacy.test.ts fails on the ones a test can see. Logs and backups it
 * can't: `deploy/Caddyfile`, `deploy/compose.prod.yml` and `deploy/README.md` sections 10 and 11.
 */
const FACTS: readonly { name: string; say: ReactNode }[] = [
  {
    name: "In short",
    say: (
      <p>
        We keep your email address, a scrambled password, and the leagues and scoring you add, and we use them to run the site
        for you. There are no ads and no tracking. We don&rsquo;t sell anything about you.
      </p>
    ),
  },
  {
    name: "Your account",
    say: (
      <>
        <p>
          When you sign up we store your email address, the date, and your password, scrambled so that even we can&rsquo;t read
          it. The address is how you sign in. We don&rsquo;t send email to it.
        </p>
        <p>
          Using the site renews your sign-in, and we store the time of each renewal. That keeps you signed in for 30 days, and
          lets us shut out a stolen sign-in. Each one is deleted within 31 days.
        </p>
      </>
    ),
  },
  {
    name: "Your leagues",
    say: (
      <>
        <p>
          When you add a league we store its name, scoring, lineup spots, teams, records, rosters and schedule, and which team is
          yours, to make its pages. No other member can see it. We also store any scoring you write yourself.
        </p>
        <p>
          From Sleeper we store your Sleeper account number, and the display name of every manager in the league, who may never
          have used Fantasy Kai. From ESPN we store nobody&rsquo;s name or account. If a league is private, your browser takes
          real names out of it before sending it, and doesn&rsquo;t send one it can&rsquo;t check. If it&rsquo;s public, a team
          named after a person keeps that name.
        </p>
      </>
    ),
  },
  {
    name: "Where it’s kept",
    say: (
      <p>
        On a server in Chicago that we rent from Oracle. One person runs Fantasy Kai, and can open the database. Vercel sends
        you the site&rsquo;s pages, so it sees your internet address and which page you open. The connection to both is
        encrypted.
      </p>
    ),
  },
  {
    name: "Who else gets any of it",
    say: (
      <p>
        For a Sleeper league, our server looks up the username you type on Sleeper, and then the league. For a public ESPN
        league, it sends ESPN the league&rsquo;s number. We don&rsquo;t tell either of them who you are here, and nobody else
        gets any of it. If you email us, that goes through Gmail.
      </p>
    ),
  },
  {
    name: "Cookies and storage",
    say: (
      <p>
        There are two cookies. One holds your sign-in, and the other only says that this browser has signed in. Both last 30
        days from your last visit. Signing out or deleting your account removes them. Your browser also remembers your theme, the
        league and scoring you had open last and, until you close the tab, your place in a list.
      </p>
    ),
  },
  {
    name: "Server logs",
    say: (
      <>
        <p>
          Our server writes down every request: the time, the internet address it came from, the kind of browser, and what it
          asked for, like a player&rsquo;s page. It also counts sign-in tries from each internet address, to stop somebody
          guessing passwords. Old entries go when newer ones need the space, so there&rsquo;s no set number of days.
        </p>
        <p>
          When a save fails, like a second scoring with the same name, the database&rsquo;s own log can keep a line with what was
          being saved. Nothing deletes that by itself.
        </p>
      </>
    ),
  },
  {
    name: "Backups",
    say: (
      <p>
        The whole database is copied every night. The server keeps the last 14 copies, and the computer of the person who runs
        Fantasy Kai keeps the last 30, about a month. We also make a copy by hand before a big change, and nothing deletes those
        by itself.
      </p>
    ),
  },
  {
    name: "The ESPN extension",
    say: (
      <>
        <p>
          Fantasy Kai for ESPN is an optional browser extension for private leagues. It works only when you press a button on
          Fantasy Kai. It reads the links to your leagues on your ESPN team page, and what ESPN has on those leagues. That
          includes the real names of the people in them, which it takes out in your browser.
        </p>
        <p>
          We&rsquo;re sent only the leagues you pick, and store them like any other. It never reads your password, your cookies or
          any other site, and it stores nothing itself. Our use of what it reads follows the Chrome Web Store User Data Policy,
          including the{" "}
          <a href="https://developer.chrome.com/docs/webstore/program-policies/limited-use" className={LINK}>
            Limited Use requirements
          </a>
          .
        </p>
      </>
    ),
  },
  {
    name: "Deleting it",
    say: (
      <>
        <p>
          You can remove a league in its settings on{" "}
          <Link href="/teams" className={LINK}>
            My Teams
          </Link>
          , and scoring you wrote on{" "}
          <Link href="/profiles" className={LINK}>
            Scoring
          </Link>
          . It&rsquo;s gone from our database right away.
        </p>
        <p>
          You can{" "}
          <Link href="/delete-account" className={LINK}>
            delete your account
          </Link>{" "}
          with your password. Your email address, password, leagues, scoring and sign-in times are deleted right away, and
          you&rsquo;re signed out everywhere. If you can&rsquo;t sign in, email <Email /> from the address you signed up with, and
          a person will do it.
        </p>
        <p>
          Copies in logs and backups stay until those go. If we ever restore a backup, accounts deleted since it was made come
          back. You can delete yours again, and we delete the ones we know of.
        </p>
      </>
    ),
  },
];

/**
 * What the site keeps about people, for anybody: it opens without signing in, like /sources. The Chrome Web Store needs the
 * address of a page like this one for the extension.
 */
export default function PrivacyPage() {
  return (
    <AppShell>
      <div className="page-width">
        <PageHead title="Privacy">
          What Fantasy Kai keeps about you, why, and how to delete it. Questions go to <Email />. Last changed December 31, 2026.
        </PageHead>
        <Facts facts={FACTS} />
      </div>
    </AppShell>
  );
}
