# The ESPN extension: review, 2026-12-27

Branch `feat/espn-extension` from `feat/league-pages` at `0b8c015` (#151). A browser extension for Chrome and Edge that brings a
private ESPN league in with one press. **No migration, and no server code changed.** It is not published, and the setting that
shows it on the site is off. What it is, and how to load it: [`extension/README.md`](../../extension/README.md).

**The question that came first.** Can an extension without the cookies permission read a private league? Yes: on December 27, 2026,
in the owner's Chrome 159, two private leagues answered 401 signed out and 200 signed in, whole, and the extension could not see a
cookie. That was a small check made for the purpose. **This extension has not met the real ESPN yet.**

## Choices worth knowing

- **ESPN opens in a tab behind the member's for a few seconds.** ESPN has no list of a member's leagues that we could ask for. Its
  team page links to them, but only after its own code has run: the page as it is sent has none (the owner's check found 0 there
  and 2 on the opened page). The tab closes itself, unless the member went to it to sign in.
- **Real names never reach our page.** A league or team with a member's own name in it arrives as "ESPN league 123" or "Team 4", and
  the page says which. The file is trimmed by the same code, but there the member can check the names first.
- **A league that comes without its members is refused.** With nobody to look for, a name could still be in there.
- **We don't look for the extension before a press.** Without it, pressing says what it is, links to it, and leaves the link and the
  file below, where they were.
- **Phones, Safari and Firefox are not offered it.** They see the page as it was.
- **One id is enough.** Edge installs from the Chrome Web Store, so the site needs one setting.

## What was tried

In a real browser, with the real extension, our own site and server, and a made-up ESPN on this computer that answers 401 without
its sign-in: **50 checks, all passing in Chrome 148 and in Chrome 159**, six times over in three sizes, dark and light.

| Tried | Seen |
|---|---|
| Pressed without the extension | It says what it is, and nothing is asked of ESPN |
| Installed while the page is open | It works without a reload |
| Signed out of ESPN | "Sign in to ESPN in this browser, then try again", after 15 seconds |
| Signed in | Three leagues by name in 2.6 seconds, with one small request each. Two brought in under a second |
| Everything the page sent to our server | No member's name, account id or cookie, and none of the other 9 MB |
| Update | One press, one request, no tab, and their team is kept |
| One of two leagues fails | It says why, the other is in, and only the failed one is still ticked |
| Another site, a frame, a page behind another, ten odd messages | All turned down, and ESPN hears nothing |
| The extension's own code asking for cookies, storage, or another address | None of it is there, and the browser blocks the address |
| ESPN taking 40 seconds for a league, or 45 for five | Chrome keeps the extension going, and they arrive |
| A phone | It gets the link and the file, as before |
| The setting off | Nothing on the page says "extension" or "Connect ESPN" |

The tests: 29 for the extension and 16 for the page's side. 32 deliberate breaks, such as letting any site ask, a wider
permission or skipping the second trim, were each caught.

## What isn't known

- **Whether every member's ESPN page links to all of their leagues.** One account was seen. A league it doesn't link to can still
  come in by its link or a file.
- **Edge.** It runs the same extensions, but it isn't on this computer and was not tried.
- **What ESPN thinks of it.** Its terms were not reviewed for this. That belongs with the decision to publish.
- **Whether Google will approve it,** and how long that takes.

## Findings

Found while testing, and fixed:

1. In a narrow window the answer to "Connect ESPN" came up behind the tab bar, out of sight. The page moves to it now.
2. The page told people to reload after installing. They don't have to.
3. After one of two leagues failed, both were still ticked, so trying again would have sent both.
4. "Update" while signed out offered only the file. It has "Try again" too, for after signing in to ESPN.
5. A link on ESPN's page to a season before 2018 would have had the whole question turned down. Such links are skipped.

## What was not fixed, and why

- **A member who isn't signed in to ESPN waits 15 seconds** to be told. The page fills in by itself, and nothing on it says "there
  won't be any". Less time would fail people with a slow connection.
- **25 leagues at most.** Each is about 10 MB to read.
- **No "a new version is needed" message.** There is one version. It is worth adding with the second.

## The argument against this change

It is a second program to look after, for one press instead of saving a file. ESPN's data address is undocumented and so are the
links on its page, and a fix has to pass Google's review before anybody gets it. It also makes our own site worth attacking: a
script running on `fantasykai.com` could ask it for the member's leagues. It would get no names, no cookies and no sign-in,
only what the import gets, but it would get that.

What limits it: the file still works, nothing else depends on the extension, and emptying one setting takes it off the site.
What would prove it wrong: members who have it and still use the file.

## Pictures

Everybody and every league is made up but for the NFL players.

| | 1710 by 951 | 1280 by 720 | 390 by 844 |
|---|---|---|---|
| Without it | [dark](2026-12-27-espn-extension/1-without-it-1710x951-dark.webp) · [light](2026-12-27-espn-extension/1-without-it-1710x951-light.webp) | [dark](2026-12-27-espn-extension/1-without-it-1280x720-dark.webp) · [light](2026-12-27-espn-extension/1-without-it-1280x720-light.webp) | [dark](2026-12-27-espn-extension/1-without-it-390x844-dark.webp) · [light](2026-12-27-espn-extension/1-without-it-390x844-light.webp) |
| Signed out of ESPN | [dark](2026-12-27-espn-extension/2-signed-out-1710x951-dark.webp) · [light](2026-12-27-espn-extension/2-signed-out-1710x951-light.webp) | [dark](2026-12-27-espn-extension/2-signed-out-1280x720-dark.webp) · [light](2026-12-27-espn-extension/2-signed-out-1280x720-light.webp) | [dark](2026-12-27-espn-extension/2-signed-out-390x844-dark.webp) · [light](2026-12-27-espn-extension/2-signed-out-390x844-light.webp) |
| Their leagues | [dark](2026-12-27-espn-extension/3-found-1710x951-dark.webp) · [light](2026-12-27-espn-extension/3-found-1710x951-light.webp) | [dark](2026-12-27-espn-extension/3-found-1280x720-dark.webp) · [light](2026-12-27-espn-extension/3-found-1280x720-light.webp) | [dark](2026-12-27-espn-extension/3-found-390x844-dark.webp) · [light](2026-12-27-espn-extension/3-found-390x844-light.webp) |
| Picking | [dark](2026-12-27-espn-extension/4-picked-1710x951-dark.webp) · [light](2026-12-27-espn-extension/4-picked-1710x951-light.webp) | [dark](2026-12-27-espn-extension/4-picked-1280x720-dark.webp) · [light](2026-12-27-espn-extension/4-picked-1280x720-light.webp) | [dark](2026-12-27-espn-extension/4-picked-390x844-dark.webp) · [light](2026-12-27-espn-extension/4-picked-390x844-light.webp) |
| A league, with Update | [dark](2026-12-27-espn-extension/5-a-league-1710x951-dark.webp) · [light](2026-12-27-espn-extension/5-a-league-1710x951-light.webp) | [dark](2026-12-27-espn-extension/5-a-league-1280x720-dark.webp) · [light](2026-12-27-espn-extension/5-a-league-1280x720-light.webp) | [dark](2026-12-27-espn-extension/5-a-league-390x844-dark.webp) · [light](2026-12-27-espn-extension/5-a-league-390x844-light.webp) |
| One failed | [dark](2026-12-27-espn-extension/6-one-failed-1710x951-dark.webp) · [light](2026-12-27-espn-extension/6-one-failed-1710x951-light.webp) | [dark](2026-12-27-espn-extension/6-one-failed-1280x720-dark.webp) · [light](2026-12-27-espn-extension/6-one-failed-1280x720-light.webp) | [dark](2026-12-27-espn-extension/6-one-failed-390x844-dark.webp) · [light](2026-12-27-espn-extension/6-one-failed-390x844-light.webp) |
| Update, signed out | [dark](2026-12-27-espn-extension/7-update-signed-out-1710x951-dark.webp) · [light](2026-12-27-espn-extension/7-update-signed-out-1710x951-light.webp) | [dark](2026-12-27-espn-extension/7-update-signed-out-1280x720-dark.webp) · [light](2026-12-27-espn-extension/7-update-signed-out-1280x720-light.webp) | [dark](2026-12-27-espn-extension/7-update-signed-out-390x844-dark.webp) · [light](2026-12-27-espn-extension/7-update-signed-out-390x844-light.webp) |
