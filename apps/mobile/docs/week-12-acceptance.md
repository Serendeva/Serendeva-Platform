# Week 12 mobile acceptance — 2026-10-26

Target mobile source: `cadfc17` (`feature/SEV-0-mobile-try-on-scene`). Owner: Malan.

The mobile coding checkpoint is complete. Full feature-freeze acceptance is pending; the checks below do not certify a phone run or a real-worker round trip.

| Check | Result | Evidence / remaining requirement |
|---|---|---|
| Automated mobile verification | Passed on target commit | 831 Jest tests / 73 suites, lint, TypeScript and iOS/Android Metro bundle checks. Native rendering/files/HTTP are mocked in Jest. |
| Generate native projects | Passed | `expo prebuild --no-install --platform all` generated iOS/Android projects without tracked code/package changes. Generated projects remain ignored. |
| iOS permission wording | Passed, generated configuration only | Camera and photo-library descriptions include clothes and body photos for avatar creation. Runtime prompts need an installed build. |
| Android permissions | Passed, generated source manifest only | CAMERA present; RECORD_AUDIO explicitly removed. Final merged manifest is not verified because the Gradle build could not finish. |
| Android system-theme configuration | Needs approval | Prebuild warns that `expo-system-ui` is missing. SDK 57 specifies `~57.0.4`; adding it requires a mobile dependency, shared lockfile update and dev-client rebuild. No dependency change has been applied. |
| Android SDK / emulator | Installed; launch blocked | SDK tools are under `~/Library/Android/sdk`; `Pixel_7` AVD and an Android 37 system image exist. Emulator launch fails its disk-space check (about 600 MB free). No phone is attached. |
| Android development build | Not completed | Gradle download was stopped once disk pressure was confirmed; only the download files created by this attempt were removed. No existing user files or caches were deleted. |
| iOS toolchain / runtime | Xcode installed; runtime unavailable | `DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer` resolves `simctl`. No simulator runtime/device or connected iPhone was listed. Earlier PATH-only checks incorrectly implied these tools were absent. |
| Local API health | Passed for previous compiled API only | Started the existing build against local services: `/health` returned `ok`, `/health/ready` reported database and Redis healthy. Stopped the process after the check. |
| Current API / realtime gateway | Not verified | The previous compiled API has no Socket.io endpoint; a gateway connection returned `websocket error`, not the documented auth refusal. Rebuilding exposed missing declared `@sentry/nestjs` and stale Prisma output. Prisma Client 7.8.0 generation now succeeds; the subsequent build has nine errors from missing Sentry imports/types. Backend source was not changed. Current build readiness must be restored before this counts as a current gateway test. |
| Worker, storage and push | Not verified | No running worker-backed API URL has been supplied for acceptance. Local push is disabled. Need real scene output/storage, gateway expiry/eviction and configured device push delivery. |
| Visual / accessibility acceptance | Not run | Need native app runs in light/dark and large text, camera/picker URIs, embedded GLB textures, drag/rotation, sign-out during uploads/downloads, TalkBack/VoiceOver. |

## Resume native acceptance

1. Make enough disk space available for the existing emulator and Gradle/SDK build artifacts, or connect a test phone. Do not delete unrelated files as part of this task.
2. Approve the `expo-system-ui@~57.0.4` mobile dependency/lockfile change, then regenerate and rebuild the development client.
3. Restore the API's existing locked dependencies and verify its build and database readiness; provide a worker-backed test API. Keep all backend source changes with its owners.
4. On this Mac, use the installed tools explicitly when they are not on PATH:

   ```sh
   DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcrun simctl list runtimes
   "$HOME/Library/Android/sdk/platform-tools/adb" devices -l
   "$HOME/Library/Android/sdk/emulator/emulator" -list-avds
   ```

5. Repeat the week 11/12 journeys and 3D checks in [the mobile README](../README.md) on Android and iPhone. Record device/build/API versions and actual pass/fail results before ticking the full freeze gate.

No PR was opened and no full feature-freeze sign-off is claimed.
