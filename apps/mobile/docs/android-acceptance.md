# Android acceptance checklist (BL-069)

Every flow in the app, run by hand on an Android phone or emulator against the real API on the local rig. It replaces nothing in the automated tests; it checks what they fake: the network, the keychain, the camera and photo picker, files, the GPU and the worker.

- **Round one:** Malan. Sets up the environment, runs the list and fixes the list where a step is wrong.
- **Round two:** Umaya, as the tester. Runs the same list as written and adds rows to the results table.
- **Status (2 Jan 2027):** written; no round has been run yet. It waits for a dev client (BL-071, #187) and a phone or an emulator that boots (the Mac had 1.9 GB of free disk).

## Before a run

1. **Build:** the `development` dev client installed (see "Android builds" in [the mobile README](../README.md)). Write down its version and the commit Metro serves (`git log -1 --format=%h`).
2. **Rig:** `pnpm rig:up` on the computer. The phone is on the same Wi-Fi. `apps/mobile/.env` has `EXPO_PUBLIC_API_URL=http://<computer's LAN address>:3001/api/v1`. Start Metro with `pnpm --filter @serendeva/mobile dev` and open the dev client.
3. **Worker:** garment processing and avatar generation need the `serendeva-ai` worker (BL-103, BL-113). Without it, mark those steps **blocked** and do not count them as failures.
4. **Accounts:** one fresh e-mail address for A1, plus one verified account with a few ready garments for the rest. The verification and reset links are in the API log on the rig.
5. **Screenshots:** in a folder outside git, named `<flow id>-<date>.png`. They may show e-mail addresses and body photos, so never commit them.

## How to record

For each flow, one row in the results table: **pass**, **fail at step n** (what happened instead), or **blocked** (what is not built or not running). Open a GitHub issue for each failure and link it. Do not fix failures in this card.

## Flows

Each step says what to do and what should happen. A step passes only if what should happen does.

### A. Account

| ID | Flow | Steps and what should happen |
|---|---|---|
| A1 | Register and verify | 1. Onboarding, **Create account**: fill the form, submit; "Check your email." 2. Open the link from the API log on the phone; "Thanks. Your address is verified." 3. **Resend email** on the check screen sends a second mail. |
| A2 | Sign in and out | 1. **Sign in** with the verified account; the tabs appear. 2. Close the app fully and reopen; still signed in. 3. Profile, **Sign out**; back to sign in. |
| A3 | Wrong password and reset | 1. Sign in with a wrong password; an error, no crash. 2. Forgot password, **Send reset link**; open the link; "Choose a new password."; sign in with the new one. |
| A4 | Change password | Profile, **Change password**: wrong current password is refused; a right one shows "Password changed." |

### B. Body data and avatar

| ID | Flow | Steps and what should happen |
|---|---|---|
| B1 | Consent | On a fresh account open the body scan; the consent screen comes first. **Not now** leaves without a scan; accepting continues. Profile, **Body data & consent** shows the choice and can withdraw it. |
| B2 | Body scan | Body scan intro, **Start**; Android asks for the camera once; **Take photo** front and side; the result screen shows the photos; **Retake photos** works. Leave the screen during upload and come back; no crash. |
| B3 | Measurements | **Body measurements**: enter height; **Save**; reopen and see the value. **Use my measurements instead** from the scan path works. |
| B4 | Avatar | **Create avatar**; progress shows; when ready, "Your avatar" shows the 3D model; drag turns it. Needs the worker (BL-113). |

### C. Wardrobe

| ID | Flow | Steps and what should happen |
|---|---|---|
| C1 | Add from camera | Wardrobe, **Add garment**, **Take photo**; the form opens with the photo; save; the item appears as "being prepared", then ready. Ready needs the worker (BL-103). |
| C2 | Add from gallery | **Choose from gallery**; the Android photo picker opens; pick a photo; as C1. |
| C3 | Search, sort, filter | **Search your wardrobe** finds an item by name; **Sort by** changes the order; **Filter** by category; **Clear filters**; "Nothing matches these filters" when nothing does. |
| C4 | Edit | Open a ready item, edit its name and category, **Save changes**; the list shows the change. Change something, press back; the app asks before throwing the edit away. |
| C5 | Favourite and delete | Mark an item favourite; **Favourites** filter shows it. **Delete garment**; it is gone after a reload. |
| C6 | Insights | **Wardrobe insights**: **By category**, **By style**, "Not worn lately" load, or show "Nothing to show yet". |

### D. Outfits and try-on

| ID | Flow | Steps and what should happen |
|---|---|---|
| D1 | Today's looks | Outfits tab, "Today’s looks" loads suggestions, or "No suggestions yet". **Refresh today’s outfit** works. Suggestions need the worker. |
| D2 | Build and save | Avatar tab, **Build a look**, pick pieces, **Save look**; **Saved outfits** lists it. |
| D3 | Wear and delete | On a saved outfit mark it worn; "Last worn" changes. Delete it; it leaves Saved outfits and any calendar plan. |
| D4 | Try on | **Try on** a look; "Putting it on your avatar"; the preview shows. **View in 3D** opens the scene; **Rotate outfit left/right** turn it. Needs the worker; try-on is deferred (decision 0001), so blocked is expected. |

### E. Calendar

| ID | Flow | Steps and what should happen |
|---|---|---|
| E1 | Events | Calendar, **Add event**: title, date, **Starts**/**Ends** pickers (Android's own dialogs), **All day**; save; it shows on the day. Edit it; **Delete event**. |
| E2 | Plan an outfit | On an event, **Plan outfit**; pick an outfit; the day shows "Planned". **Suggest outfits for this event** shows suggestions or an empty state. Plan a day without an event (**Outfit for this day**). |
| E3 | Google Calendar | Calendar, **Connect Google Calendar**; the browser opens Google's consent; back in the app it says Connected; **Sync now** brings Google events in, marked "This event comes from Google". Needs Google OAuth set up on the rig (BL-053). |

### F. Notifications

| ID | Flow | Steps and what should happen |
|---|---|---|
| F1 | In-app banner | With the app open, let a garment finish processing; a banner appears and **Dismiss notification** closes it. Needs the worker. |
| F2 | Push | Profile, **Notifications**: Android 13+ asks once; allow; it shows On. Finish a job with the app closed; a push arrives; tapping it opens the right screen. Needs FCM credentials and `PUSH_ENABLED=true`, so blocked is expected. |

### G. Profile and account data

| ID | Flow | Steps and what should happen |
|---|---|---|
| G1 | Edit profile | Edit first and last name; save; Profile shows them after a restart. |
| G2 | Style preferences | **Style preferences**: change, save, reopen. |
| G3 | Export | **Download my data**, **Request my data**; "Preparing your data", then "Your data is ready"; the download opens on the phone. |
| G4 | Delete account | On a throw-away account: **Delete my account**; signed out. The screen says signing in within 30 days keeps everything: sign in again and the wardrobe is still there. |

### H. Whole-app checks

Run on at least A2, C1, D2 and E1, not only once.

| ID | Check | What should happen |
|---|---|---|
| H1 | Dark theme | Switch Android to dark mode; the app follows; no unreadable text or white boxes. Profile's appearance setting overrides the phone. |
| H2 | Large text | Android font size and display size at the largest; nothing is cut off; buttons still reachable. |
| H3 | TalkBack | Every control reads a name; the tab bar, banners and dialogs can be reached and used. |
| H4 | Offline | Airplane mode on a loaded screen; an error or offline state, no crash; turn the network on and **Try again** recovers. |
| H5 | Back and rotate | The Android back button on every screen does what the on-screen back does; the app stays portrait. |
| H6 | Permissions | After A–G, Settings, Apps, Séréndeva Dev, Permissions lists the camera and notifications only (no microphone). |

## Results

| Flow | Date | Tester | Device and Android version | Build and commit | Result | Issue |
|---|---|---|---|---|---|---|
| none yet | | | | | | |
