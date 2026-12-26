# Contrail

Your year of flights, as a passport. Contrail finds the flights buried in your email, stamps each one, and gives you something nice to share. Free, open source, and your mail is read on your own device.

![A Contrail passport](docs/passport.png)

- **It opens like a premiere.** Fifteen seconds of your year: the routes drawing themselves, the distance counting up, your most flown aircraft, your stamps, and a poster at the end.
- **Watch the year again.** Every flight in order on a globe, with the hours and distance adding up.
- **The globe.** Spin it, zoom in, tap an airport. Your flights are sorted into trips, from leaving home to getting back, and picking one flies it from end to end.
- **What delays cost you.** Hours lost, the worst flight, and which airline kept you waiting.
- **What you spent.** In your currency, including money lost on flights you never took.
- **Plans change.** Cancellation and rebooking emails update flights you already have. Mark a flight Canceled or Changed and it stays in the logbook without being counted.
- **Your aircraft.** 3D models built from real dimensions, in the colors of the airline you flew. The hangar lets you turn each one around, or see them all in formation at the same scale.
- **Something to share.** Posters of your distance, time, delays, spending or favorite aircraft, sized for a story or a post, by day or night. And the whole year as a short upright video, made in your browser.
- **On all your devices, if you want.** Sign in with a six-digit code sent to your email. No password, and no account needed for anything else.
- **Nine languages.** English, Spanish, French, German, Italian, Portuguese, Japanese, Korean and Chinese.

## Run it

Needs Node 22.18 or newer and pnpm.

```sh
pnpm install && pnpm build && pnpm start
```

Open http://localhost:4747.

## Getting your flights in

Add as many sources as you like. Contrail merges repeats, and flags canceled and rebooked trips before anything is saved.

| Source | Running on your computer | On a hosted site |
| --- | --- | --- |
| Gmail, any number of accounts | [App password](https://myaccount.google.com/apppasswords), then it searches for you | "Sign in with Google" if configured, otherwise forward as attachment |
| Proton Mail | Proton Mail Bridge (paid plans), or the export tool | [Export tool](https://proton.me/support/proton-mail-export-tool), then drop the folder |
| iCloud, Fastmail, other IMAP | App password | Drop `.eml` or `.mbox` files |
| Calendar | `.ics`, or Google's `.zip` | Same |
| Flighty, Flightradar24, OpenFlights | CSV | Same |
| Boarding passes | Apple Wallet `.pkpass` | Same |
| Your AI assistant | Copy a prompt, paste back the table | Same |
| Any mailbox, by forwarding | Not available | Your own forwarding address, if configured |

**With an assistant.** If you use one that can already read your email, *Ask your AI assistant* gives you a prompt for it. It returns a CSV and you paste that back. Contrail never talks to the assistant. The prompt is in `src/lib/prompt.ts`.

Google Takeout `.mbox` files are streamed, so large ones are fine.

## Where your mail goes

Emails are read in your browser. The local helper connects straight to your mailbox over TLS, opens it read-only, and keeps your password in memory for that one scan. It only listens on `127.0.0.1` and only answers the Contrail page. Flights are saved in your browser's storage, so download a backup if you care about them, or sign in to keep them in your account. Booking references are kept only as a short fingerprint, enough to match a later change.

### Forwarded mail

This is the one case where a server holds mail, so it is built to hold as little as possible.

- Your browser makes a key pair and asks for an address. The private key stays in the browser and can't be exported from it.
- When an email arrives, the server encrypts it with your public key (ECDH P-256, HKDF, AES-256-GCM) and stores only the result. The email passes through the server's memory, and through Cloudflare's mail service, while that happens.
- Only the browser that asked for the address can list, open or delete its mail. Emails are deleted when you add their flights, or after 90 days. An address nobody opens for a year is deleted too.
- Requests aren't logged. Clearing your browser's data loses the address and whatever was waiting in it.

### Accounts

Signing in is optional, and only there when the site has it turned on.

- Your account holds your email address and your passport: flights, name and settings. Your emails are never sent.
- The passport is **not** encrypted against whoever runs the site, so they could read it. Your browser needs it back on a device that has no key, and a lost key would mean a lost passport.
- Codes work once, for 10 minutes, and stop after three wrong tries. They are stored hashed. IP addresses and browser details aren't stored.
- Two devices changing things at once is fine: changes are merged. Signing out clears the passport from that device. Deleting the account removes everything from the server and leaves the flights on the device you're using.

If your flights use more than one currency, the page asks [frankfurter.dev](https://frankfurter.dev) for exchange rates. That request contains currency codes and nothing about your flights.

## Delays

A source that includes delays, such as a Flighty export, is used as is. For US domestic flights, Contrail can also check the Department of Transportation's on-time records. Each month is a file of about 40 MB, matched on your computer and cached in your system's temporary folder. It needs the local copy, and recent months take a while to be published. For anything else, type the delay in the flight's editor.

## Hosting it

`dist/` is a static site and can go on any host. On Cloudflare Workers you also get security headers and, if you want it, mail forwarding:

```sh
pnpm install
npx wrangler login
pnpm run deploy
```

Before your first deploy, run `npx wrangler d1 create contrail` and put the id it prints in `wrangler.jsonc`, in place of the one there. The free plan is enough, with accounts and forwarding off.

A hosted copy never opens mailboxes over IMAP. That would mean sending passwords to a server.

### Accounts

Codes are sent with Cloudflare's Email Sending, which needs a domain on Cloudflare and the Workers Paid plan. Sign-in is made with [Better Auth](https://better-auth.com).

1. `npx wrangler email sending enable example.com`
2. `npx wrangler d1 migrations apply contrail --remote`
3. `openssl rand -base64 32 | npx wrangler secret put BETTER_AUTH_SECRET`
4. Set `LOGIN_FROM` in `wrangler.jsonc` to the sender, for example `hello@example.com`, and deploy.

To try it on your computer, run `npx wrangler d1 migrations apply contrail --local`, then `npx wrangler dev --var LOGIN_FROM:hello@example.com --var BETTER_AUTH_SECRET:$(openssl rand -hex 32)`. Codes show up in the terminal instead of being sent.

### Mail forwarding

You need a domain on Cloudflare. One address is enough for everyone, because each person gets a private tag: `flights+k3xq…@example.com`.

1. In the dashboard, open the domain's Email Routing and turn it on. If the domain already receives mail somewhere else, use a subdomain, so that mail isn't affected.
2. In its settings, turn on subaddressing.
3. Set `MAIL_TO` in `wrangler.jsonc` to the address, for example `flights@example.com`, and deploy.
4. Add a routing rule for that address with the action "Send to a Worker", and pick `contrail`.

Try it on your computer first with `npx wrangler dev --var MAIL_TO:flights@example.com`. Emails can be posted to `/cdn-cgi/local/email?from=…&to=…`.

### One-click Gmail

1. In Google Cloud, enable the Gmail API and create an OAuth client of type "Web application" with your site as an authorized JavaScript origin.
2. Build with `VITE_GOOGLE_CLIENT_ID` set (see `.env.example`).

`gmail.readonly` is a restricted scope. In testing mode it works for test users you list by hand. Opening it to everyone requires Google's verification.

## How it reads an email

1. The structured flight data many airlines embed (JSON-LD or microdata).
2. Attached boarding passes and calendar files.
3. Otherwise the text: known airline codes, real airport codes, and dates in seven languages. Times are kept only if they fit the route's length and time zones. Anything doubtful is marked "Check this one".

If your airline isn't read properly, add a scrubbed example to `tests/import.test.ts`. Airlines are one line each in `src/lib/airlines.ts`.

```sh
pnpm dev     # develop
pnpm test    # parser tests
pnpm data    # refresh airports from OurAirports
```

When times are missing, flight time is estimated from distance.

## Adding to it

- **A language:** copy `src/locales/en.ts`, translate it, and register it in `src/lib/i18n.ts`. The build fails if a line is missing.
- **An aircraft or an airline's colors:** one line each in `src/lib/fleet.ts`. Logos are SVGs in `public/airlines`, listed in `src/lib/logos.ts`.
- **The landing page's pictures:** the same aircraft, photographed in Blender. `scripts/models.html` exports them and `scripts/render.py` takes the pictures.

## Credits

Airports from [OurAirports](https://ourairports.com/data/) (public domain). Map from [Natural Earth](https://www.naturalearthdata.com). City names in other languages from [Wikidata](https://www.wikidata.org) (CC0). Inspired by Flighty Passport, and not affiliated with Flighty. MIT licensed.

The lettering is [Anybody](https://github.com/Etcetera-Type-Co/Anybody) by Etcetera Type Co, under the SIL Open Font License (`public/type/OFL.txt`).

The planet is NASA's: Blue Marble for the ground, Black Marble for the city lights, and a day of clouds seen by VIIRS. They are in the public domain, and NASA has nothing to do with this project. `scripts/earth.py` turns them into the two files used here. The Gmail, Proton Mail and iCloud icons belong to their owners.

Airline names, logos and tail designs are trademarks of their airlines. They are here only to show who flew you, aren't covered by this project's license, and don't mean an airline is involved. Most of the files come from [Soaring Symbols](https://github.com/soaring-symbols/soaring-symbols), a few from Wikipedia. If one is yours and you want it gone, open an issue.
