# The Chrome Web Store listing

**Nothing here has been submitted.** This is what to paste, in the order the store's dashboard asks for it. Checked against
Google's rules on December 31, 2026. `extension/tests/store.test.ts` holds it to the manifest and to Google's limits.

## Store listing

### Name

Comes from the manifest. 75 characters at most.

> Fantasy Kai for ESPN

### Short description

Comes from the manifest. 132 characters at most.

> Brings the ESPN fantasy football leagues you pick into Fantasy Kai. It never reads your password or your cookies.

### Full description

<!-- description -->
Bring your private fantasy football leagues into Fantasy Kai with one button, instead of saving a file and uploading it.

Fantasy Kai is a free website with weekly projections, rankings, injuries and pickups, worked out with your own league's scoring. You need a free account at fantasykai.com, and to be signed in to ESPN in this browser.

How it works:
1. On My Teams, press Connect ESPN.
2. Your leagues are listed by name. Tick the ones you want.
3. They open in Fantasy Kai with your scoring, rosters and schedule. Press Update to read one again.

What it reads:
• The links to your leagues on your fantasy team page, and the data for those leagues.
• Only when you press a button on Fantasy Kai. The rest of the time it does nothing.

What it sends to Fantasy Kai:
• Only the leagues you pick: name, scoring, lineup spots, teams, records, rosters and schedule.
• People's real names are taken out first, in your browser.
• You can remove a league, or delete your whole account, on Fantasy Kai at any time.

What it never does:
• Read your password or your cookies.
• Read any other website.
• Store anything, show ads or track you.

Privacy: https://www.fantasykai.com/privacy
Questions: fantasykai21@gmail.com

Fantasy Kai is independent. It is not made by, endorsed by or connected with ESPN.
<!-- /description -->

### Everything else on that tab

| Field | Answer |
|---|---|
| Category | Tools |
| Language | English (United States) |
| Store icon | `extension/icons/128.png`. Ours, with no logo of anybody else's |
| Screenshots | The four in `screenshots/`, in order. 1280x800, the real site and extension, with made-up leagues |
| Small promo tile, marquee | Optional. Not made. Google ranks an extension without the small tile lower |
| Homepage | https://www.fantasykai.com |
| Support | fantasykai21@gmail.com |

## Privacy

### Single purpose

> Bring the ESPN fantasy football leagues a member picks into their Fantasy Kai account, when they press a button on fantasykai.com.

### Why it needs each permission

**`scripting`**

> When the member presses Connect ESPN, the extension opens their ESPN fantasy team page in a background tab and runs one short function in it. That function returns the page's address and the links that contain a league's number, so the member can choose from a list of their own leagues. Nothing else on the page is read or changed, and the tab is closed.

**`https://fantasy.espn.com/*`**

> The member's team page is on this site. It is the only page that links to all of their leagues, and the function above needs access to run there.

**`https://lm-api-reads.fantasy.espn.com/*`**

> This address returns a league's data. A private league is shown only to its own members, so the request has to come from the member's browser. The extension asks for the member's own leagues, when they press Connect ESPN or Update.

### Remote code

> No, I am not using remote code.

Every file is in the package, and its security policy allows no script from anywhere else.

### Data usage: what to tick

Google counts data that is only handled on the member's own computer, so names that we take out still count.

| Type | Tick | Why |
|---|---|---|
| Personally identifiable information | **Yes** | A league's data has its members' real names. The extension reads them to take them out. None is sent |
| Website content | **Yes** | The links to leagues on the team page, and the leagues' data |
| Authentication information | No | The browser adds the member's sign-in to the request. The extension never sees it |
| Web history | No | It reads one page that it opened itself, and no list of pages visited |
| User activity | No | No clicks, keys or scrolling |
| Personal communications, location, health, financial and payment information | No | None is read |

### The three statements

All three are true today, so tick all three. **They are promises made in your name**, and they go on applying:

1. We don't sell or pass on what it reads, outside the uses Google allows.
2. We don't use it for anything unrelated to the single purpose.
3. We don't use it to decide on credit or lending.

Google's Limited Use rules add one more: nobody reads a member's data except with their consent, for security, or because the law
requires it. So if a member asks for help with their league, get their OK before you look at it.

### Privacy policy

> https://www.fantasykai.com/privacy

## Distribution

Free, public, all regions.

## Test instructions

The reviewer needs an account on each site. Make a Fantasy Kai account for them. **Never write a password in this file.**

> 1. Sign in at https://www.fantasykai.com/login with the account given here.
> 2. In the same browser, sign in to ESPN with an account that is in a fantasy football league.
> 3. On fantasykai.com, open My Teams, choose ESPN and press Connect ESPN. A tab opens behind the page for a few seconds.
> 4. Tick a league and press the button under it. The league opens.
> 5. Press Update on the league to read it again.

## Before you submit

1. The launch is live, so that https://www.fantasykai.com/privacy opens. It is on `feat/compact` until then.
2. Open a store account with fantasykai21@gmail.com. Google asks for a one-time fee, and for 2-Step Verification on the account.
3. `node build.mjs`, zip what is **inside** `build/store`, and upload that. Not `build/local`, which answers localhost.
4. **The site shows Connect ESPN only once it knows the store's id,** and a reviewer who can't see the button can't test it. The
   store gives the id at the first upload, before you submit. Set `NEXT_PUBLIC_ESPN_EXTENSION_ID` to it in Vercel and deploy.
   Members then see the button too, and its link to the store doesn't work until Google approves it. So submit the same day.
5. If the extension or the privacy page changes, change this file with it. Google compares them.
