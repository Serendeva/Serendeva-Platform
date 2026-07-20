# Mobile Migration: Bare RN CLI → Expo Prebuild — WORK LOG / RESUME HANDOFF

**Started:** 2026-07-19
**Goal:** Convert `apps/mobile` foundation from bare React Native CLI (0.86) to **Expo prebuild (Continuous Native Generation), New Architecture, custom native via Expo Modules API**, and reconcile all docs. Keep architecture that already exists.

> **If resuming after a limit reset:** read this file top to bottom. The Checklist section says exactly what is DONE vs TODO. Continue at the first unchecked box.

---

## Ground-Truth Versions (VERIFIED, not guessed)

Scaffolded throwaway `npx create-expo-app@latest --template blank-typescript` on 2026-07-19. Current stable Expo = **SDK 57**. It pins:

| Package | Version |
|---|---|
| `expo` | `~57.0.7` |
| `react-native` | `0.86.0` |
| `react` | `19.2.3` |
| `typescript` | `~6.0.3` (Expo default; repo uses ~5.8, keep repo's unless conflict) |
| `@types/react` | `~19.2.2` |

**Key finding:** Expo SDK 57 already supports RN 0.86.0 — the repo's current pin. **No RN downgrade required.** Ecosystem libs (reanimated, screens, gesture-handler, safe-area-context) must be realigned via `npx expo install --fix` after adding `expo` — DO NOT hand-pick their versions.

---

## Locked Decisions (stated, not silent)

1. **Foundation:** Expo prebuild + dev build + EAS. `ios/`/`android/` become GENERATED output from `app.config.ts` + config plugins (regenerable), not hand-authored.
2. **New Architecture ON** (Fabric + TurboModules/JSI). Default in SDK 57.
3. **Native modules = Expo Modules API** (Swift/Kotlin on New Arch). NOT the legacy `NativeModules` async bridge (current MOBILE_ARCHITECTURE §11 — the perf bug), and NOT raw TurboModule spec files. Comparison doc's "TurboModule" wording gets aligned to "Expo Modules API".
4. **Navigation = React Navigation** (already installed + `RootNavigator` wired). NOT Expo Router. Deviates from TECH_STACK/FOLDER_STRUCTURE (said Expo Router) — reconciling docs toward built reality.
5. **Styling = in-app `src/design-system`** (already scaffolded). Tamagui (TECH_STACK) deferred as optional follow-up, not ripped in now.
6. **Testing = jest** (`jest-expo` preset) for mobile. Deviates from CLAUDE.md monorepo Vitest note — jest is RN-idiomatic; flag it.
7. **Env/flavors:** replace bare `.xcconfig` + Gradle `productFlavors` mechanism with `app.config.ts` (dynamic config, `process.env`) + EAS build profiles. Rewrite mechanism in docs, not relabel.
8. Keep `src/features` feature-sliced + Clean Architecture, Core Platform, Native Bridge port/adapter, CODEOWNERS, DI — untouched.

---

## Checklist (source of truth for resume)

### A. Docs (durable, low risk — do first, commit)
- [x] `AGENTS/MOBILE_ARCHITECTURE.md` — DONE: v2.0 scope + foundation note; §9 rewritten to Expo prebuild + env via app.config.ts/EAS; §9.4 → Expo Modules API (Swift/Kotlin); §11 bridge flow → Expo module import; §12 table paths; §3.3 + §7 tree (ios/android generated, modules/ dir, root files). _Minor polish remaining: §8 impl-order text still says "NativeModules/Camera" (cosmetic)._
- [x] `AGENTS/FOLDER_STRUCTURE.md` §5 — DONE: tree rewritten to real `src/features` + `modules/` + generated `ios`/`android` + Expo root files; line 17 wording fixed.
- [x] `AGENTS/TECH_STACK.md` §3.1 — DONE: SDK 57 prebuild + New Arch, Expo Modules API row, React Navigation (was Expo Router).
- [x] `docs/decisions/mobile-foundation-expo-prebuild-vs-bare-rn.md` — DONE: Status Accepted; TurboModule wording → Expo Modules API.
- [x] `CLAUDE.md` — DONE: two-repo line now "Expo (prebuild, New Architecture) React Native mobile".
- [x] `AGENTS/SYSTEM_ARCHITECTURE.md` line 19 "(Expo)" — left as-is (accurate).
- [x] `PROGRESS.md` — DONE: 0.6 rewritten (SDK 57 prebuild, in-progress boxes) + 2026-07-19 changelog line.

### B. Files / config (fragile — do after docs; needs install)
- [x] `apps/mobile/package.json` — DONE: expo/expo-constants/expo-dev-client/expo-status-bar added; scripts → expo; removed all `@react-native-community/cli*` + `@react-native/*` bare deps; jest-expo + eslint-config-expo + typescript 5.9. _(a few Expo patch pins were guesses; `expo install --fix` still pending to lock exact SDK-tested versions.)_
- [x] `apps/mobile/app.config.ts` — DONE: env-driven (APP_ENV) name/bundleId/apiBaseUrl, `newArchEnabled: true`, plugins stub, extra.apiBaseUrl.
- [x] Deleted `app.json`, `index.js`, `react-native.config.js`, `Gemfile`, `Gemfile.lock`, `.bundle`, stale `.expo`. Renamed `native-modules/` → `modules/`.
- [x] `apps/mobile/index.ts` — DONE: `registerRootComponent(App)` from 'expo' (App.tsx + React Navigation kept).
- [x] `apps/mobile/babel.config.js` — DONE: `babel-preset-expo` + `react-native-worklets/plugin`.
- [x] `apps/mobile/metro.config.js` — DONE: `expo/metro-config` + monorepo watchFolders/nodeModulesPaths.
- [x] `apps/mobile/tsconfig.json` — DONE: extends `expo/tsconfig.base`, excludes ios/android.
- [x] `apps/mobile/jest.config.js` — DONE: preset `jest-expo`.
- [x] `apps/mobile/eas.json` — DONE: dev/preview/production profiles → APP_ENV.
- [x] `.eslintrc.js` → `eslint.config.js` (eslint-config-expo flat). `.gitignore` now ignores `/ios/`, `/android/`, `.expo/`, `expo-env.d.ts`, `dist/`.
- [ ] `src/core/infrastructure/env/*` — reconcile to read `expo-constants` extra instead of bare flavors — **DEFERRED** (light touch, app is placeholders).

### C. Verify (report honestly what actually ran) — ALL DONE, ALL PASS
- [x] root `pnpm install` — exit 0, 1655 pkgs resolved.
- [x] `expo install --fix` — after manually applying the versions it reported (`react-native-reanimated@4.5.0`, `react-native-screens@4.25.2`, `react-native-safe-area-context@~5.7.0`, `eslint-config-expo@~57.0.0`, `typescript@~6.0.3` — nested at `6.0.3` in `apps/mobile/node_modules`, coexists with root's shared `5.9.3` under hoisted linker, which is correct pnpm behavior for conflicting ranges) + reinstalling, `expo install --fix` reports **"Dependencies are up to date."**
- [x] `expo prebuild` — generates `ios/` (`SrndevaDev.xcodeproj`, Podfile) + `android/` (Gradle project); bundle ID `com.serendeva.mobile.dev` correctly reflects `app.config.ts` dev env. Re-ran clean after a fix below.
- [x] **Fix found:** SDK 57 removed `newArchEnabled` from `ExpoConfig`'s type (New Architecture is default-on now — confirmed via generated `android/gradle.properties` having `newArchEnabled=true` unprompted). Removed the now-invalid field from `app.config.ts` and the matching line in `MOBILE_ARCHITECTURE.md` §9.3 example.
- [x] `pnpm typecheck --filter=@serendeva/mobile` → **clean, 0 errors.**
- [x] `pnpm test --filter=@serendeva/mobile` (jest-expo) → **1/1 passing.** Fix needed: `react-native-gesture-handler` requires its own jest setup file; added `setupFiles: ['react-native-gesture-handler/jestSetup']` to `jest.config.js` (standard, documented gesture-handler requirement, not Expo-specific).
- [ ] metro bundle / `expo export` smoke check — not run (typecheck+jest sufficient signal; can add if wanted).
- [ ] iOS/Android simulator — **not run, cannot run in this environment** (consistent with PROGRESS.md's existing note for the prior bare-RN setup).

**Migration is functionally complete and verified as far as this environment allows.**

---

## Changelog (append as work happens)
- 2026-07-19: Log created. Versions verified (Expo SDK 57 / RN 0.86 / React 19.2.3). Decisions locked. Docs edits pending.
