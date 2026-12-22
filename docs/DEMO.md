# Running the demo

How to show Séréndeva without a server: the local rig (`docs/DEPLOYMENT.md`, "Local rig") plus a script that fills
it with a demo shopper and a demo vendor. Everything runs on one machine. The garments and the avatar are made by the
real AI worker, not faked.

**Video of the full walk-through:** not recorded yet. When it is, link it here; the file itself stays out of git.

## What you need

- Docker with the compose plugin, with **about 8 GB of memory** for Docker, more if other containers are running. The
  AI repository's default background remover, BiRefNet, takes about 3.5 GB of it on its own.
- Node 22.2 or later, pnpm, and `openssl`.
- Both repositories side by side, each on `develop`:

  ```sh
  git clone https://github.com/Serendeva/Serendeva-Platform.git
  git clone https://github.com/Serendeva/Serendeva-AI.git
  cd Serendeva-Platform
  pnpm install
  ```

## Start it

```sh
pnpm rig:up       # first run: builds the images and downloads the AI models (about 1.6 GB), 20 to 30 minutes
pnpm demo:seed    # creates the demo accounts and their data, about 15 seconds
```

`demo:seed` ends by printing the two accounts. Both use the password `Monsoon-Batik-Lagoon-84`:

| Who          | Email                         | Where              | What they have                                                                                                |
| ------------ | ----------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------- |
| Demo shopper | `shopper@demo.serendeva.test` | mobile app         | 6 garments, 2 outfits (one worn today), style preferences, 3 calendar events in the next week, an avatar      |
| Demo vendor  | `vendor@demo.serendeva.test`  | web vendor portal  | the vendor "Lanka Linen Studio" with 2 catalog items                                                          |

Run `pnpm demo:seed` again whenever you like: what exists is kept, what is missing is added, and a run on a later day
adds new upcoming events. Sign-in is limited to 5 a minute, so if a quick second run stops with `429`, wait a
minute. To start again from nothing: `pnpm rig:down -v`, then the two commands above. The script
only talks to an API on this machine, because the demo password is public.

## Show it

**Vendor portal (browser):**

```sh
# adds the line only if it is missing; never overwrite the file, it may hold other settings (the Sentry DSN)
grep -qs '^NEXT_PUBLIC_API_URL=' apps/web/.env.local ||
  echo 'NEXT_PUBLIC_API_URL=http://localhost:3001/api/v1' >> apps/web/.env.local
pnpm dev:web
```

Open `http://localhost:3000/login` and sign in as the demo vendor. The rig's API accepts the browser only from
`http://localhost:3000`, so use that address, not `127.0.0.1`.

**Mobile app:** `pnpm dev:mobile`, then open the app and sign in as the demo shopper. The rig's API listens on this
machine only (`127.0.0.1:3001`), so:

- **Android emulator:** works as it is (the app uses `10.0.2.2`, which is this machine).
- **Android phone on USB:** run `adb reverse tcp:3001 tcp:3001`, then set
  `EXPO_PUBLIC_API_URL=http://localhost:3001/api/v1` in `apps/mobile/.env`.
- **iPhone:** cannot reach the rig as it is. See "What can go wrong", item 3.

## What can go wrong

1. **No weather in event suggestions.** The rig asks MET Norway for the forecast only when it knows who is asking.
   Before `pnpm rig:up`, export a real app name and a contact, for example
   `export WEATHER_USER_AGENT="serendeva-demo/1.0 you@example.com"`, then start (or restart) the rig.
2. **"Check your email" never arrives.** The rig sends no email: links are written to the API log instead
   (`pnpm rig:logs`). `demo:seed` verifies its two accounts by reading that log, so you only meet this with an
   account you make by hand. A real Resend key in the sandbox sends only to the Resend account owner's own address,
   so use that address or the seeded accounts.
3. **The phone cannot reach the API.** See "Show it": an emulator or a USB Android phone works; an iPhone over Wi-Fi
   needs the rig's port opened to the network, which is a separate decision (the rig is loopback only on purpose).
4. **The worker stops or garments stay PROCESSING.** Usually Docker is out of memory: the worker peaks at about
   1.7 GB with the U²-Netp background remover, and the AI repository's default since 21 Dec 2026, BiRefNet, needs
   about 3.5 GB (and 940 MB more to download on the first start). Give Docker about 8 GB and stop other containers,
   then `pnpm rig:logs` to check. The rig cannot switch the worker to U²-Netp yet.

## Done when

The card (#267) is done when a team member who did not write this runs the demo from this page on a clean machine.
