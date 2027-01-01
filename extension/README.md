# Fantasy Kai for ESPN

A browser extension for Chrome and Edge. With it, a private ESPN league takes one press on My Teams. Without it, the member
saves ESPN's page as a file and uploads that, which still works in every browser.

**It is not published, and the site doesn't show it.** The setting that turns it on is empty: see [Turning it on](#turning-it-on).

## What it does

1. The member presses **Connect ESPN** on My Teams. ESPN's "my team" page opens in a tab behind theirs, for a few seconds.
2. The extension reads the links on it to their leagues, and each league's name and teams. The site lists them.
3. They tick the ones they want, and pick their team if ESPN's page didn't say which it is.
4. The extension reads each league from ESPN, keeps the fields we use, takes out real names, and hands that to the page.
   The page sends it to the import that a saved file uses.
5. **Update** on a league does step 4 again, in one press.

It does nothing at any other time. It stores nothing.

## What it can and can't do

| | |
|---|---|
| Reads | Two addresses: `fantasy.espn.com` and `lm-api-reads.fantasy.espn.com` |
| Permission | `scripting`, to read the links on ESPN's page |
| Cookies, passwords | **Never.** It doesn't ask for the cookies permission, so the browser won't show it any. The browser adds the member's sign-in to ESPN's own request, and the extension doesn't see it |
| Sends | Nothing. Its security policy lets it contact ESPN's data address and no other |
| Who can use it | `fantasykai.com` and `www.fantasykai.com`, in the tab that is showing. Chrome enforces the sites, and `src/questions.ts` checks again |
| Code from elsewhere, tracking | None |

The page checks too: Chrome delivers its questions to the extension with our id and to no other, and what comes back goes
through the same trimming code once more before it is sent to our server.

**A private league can be read this way.** Checked on December 27, 2026, in the owner's Chrome 159, signed in to ESPN: two
private leagues answered 401 without the sign-in and 200 with it, and the extension had no cookies permission.

## Try it on your own computer

You need Node 24 (`frontend/.nvmrc`) and the site running at `http://localhost:3000`.

1. Build the local copy. It answers localhost too, and always has the same id:

   ```bash
   cd extension && node build.mjs --local
   ```

2. In Chrome, open `chrome://extensions`, turn on **Developer mode**, press **Load unpacked** and pick `extension/build/local`.
   In Edge it is `edge://extensions`.
3. Build the site with the setting on, and start it:

   ```bash
   cd frontend
   NEXT_PUBLIC_ESPN_EXTENSION_ID=jdpldjhddcelknnnikhefipphoehpapc npm run build
   npm start
   ```

4. Sign in to ESPN in the same browser, then press Connect ESPN on My Teams.

After you change the extension, build it again and press its reload arrow on `chrome://extensions`.

## Tests

```bash
cd extension
npm test                                   # no browser and no packages: Node runs the TypeScript
../frontend/node_modules/.bin/tsc -p .     # types. src/chrome.d.ts lists all of Chrome that it may use
```

`tests/package.test.ts` builds the extension and reads what would be published: its permissions, its sites, its files. A wider
permission fails there. The site's side is in `frontend/tests/espn-extension.test.ts`.

## Turning it on

These are the owner's to decide, and none of them is done:

- A Chrome Web Store developer account. [Google asks for a one-time fee](https://developer.chrome.com/docs/webstore/register).
- Putting `/privacy` live. [Google requires a privacy page](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)
  for an extension that reads a website's content, even one that stores nothing.
- Submitting it. The words, the privacy answers and the pictures are ready in [`store/listing.md`](store/listing.md).

Then:

1. `node build.mjs`, zip what is inside `build/store`, and upload that. It answers `fantasykai.com` only.
2. The store gives it an id. Once it can be installed, set `NEXT_PUBLIC_ESPN_EXTENSION_ID` to that id in Vercel and deploy.
   A wrong id fails the build.

Edge [can install it from the Chrome Web Store](https://support.microsoft.com/en-us/microsoft-edge/add-turn-off-or-remove-extensions-in-microsoft-edge-9c0ec68c-2fbc-2f2c-9ff0-bdc76f46b026).
To turn it off again, empty the setting and deploy.
