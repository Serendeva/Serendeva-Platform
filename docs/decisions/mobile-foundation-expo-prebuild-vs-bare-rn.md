# Mobile Foundation Decision — Expo Prebuild vs Bare React Native CLI

**Status:** Accepted (2026-07-19) — Expo prebuild
**Date:** 2026-07-19
**Deciders:** Mobile team (2 devs) + Tech Lead
**Context:** `apps/mobile` in the `serendeva-platform` monorepo. Séréndeva is a hybrid native app: ARKit/ARCore body scan, camera-heavy wardrobe capture, 3D avatar rendering, hardware payments, haptics, glass UI. 2 mobile devs, 6-month Phase 1.

---

## TL;DR

**Recommendation: Expo with the prebuild (Continuous Native Generation) workflow, on the New Architecture, with custom native modules written using the Expo Modules API** (Swift/Kotlin — JSI/TurboModule under the hood, without hand-writing spec files).

Both approaches give **identical native power** — Swift/Kotlin, ARKit/ARCore, custom JSI/TurboModules, edited `Podfile`/Gradle. They differ only in **who maintains the native project files and the surrounding build tooling**.

- **Bare RN CLI** — you own and hand-maintain `ios/` and `android/` forever, and you rebuild (or live without) the tooling Expo gives for free.
- **Expo prebuild** — `ios/` and `android/` are *generated* from config, regenerable on every version bump, and you keep EAS Build, OTA updates, Expo Notifications, and config plugins.

For a 2-dev team shipping AR in 6 months, prebuild removes an entire category of maintenance work at **zero runtime-performance cost**.

---

## The Core Misconception (settle this first)

> "Expo can't do custom native code / ARKit / low-level modules."

**This has been false since Expo SDK 43 (late 2021).** The confusion is between two different things people both call "Expo":

| Term | What it actually is |
|---|---|
| **Expo Go** | A prebuilt sandbox app for demos. *This* is the one that can't load custom native code. Nobody ships a hybrid app on Expo Go. |
| **Expo prebuild + dev build** | `expo prebuild` generates real `ios/`/`android/` directories. You build your **own** native binary (a "development build"). Full native access. **This is what we would use.** |

Séréndeva would **never** use Expo Go. The whole argument that "Expo is too limited for AR" is arguing against a tool we were never going to use.

---

## What "prebuild" means mechanically

`npx expo prebuild` reads `app.config.ts` + config plugins and **generates** the native `ios/` and `android/` projects — the same `AppDelegate`, `MainApplication`, `Podfile`, `build.gradle`, `Info.plist`, entitlements you'd otherwise write by hand.

The mental shift: native project files are treated as **build output**, not hand-authored source. Native config lives in `app.config.ts` + plugins (version-controlled), and the native dirs can be regenerated at any time. You *can* still drop raw Swift/Kotlin files in and track them in git ("bare-ish" hybrid) — prebuild doesn't forbid hand-written native, it just automates the boilerplate around it.

---

## Side-by-Side Comparison

| Criterion | Expo Prebuild | Bare RN CLI | Winner |
|---|---|---|---|
| **Custom native modules (Swift/Kotlin)** | Full — write TurboModules, edit Podfile/Gradle | Full | **Tie** |
| **ARKit / ARCore access** | Full | Full | **Tie** |
| **JSI / TurboModules / Fabric (New Arch)** | On by default (SDK 52+) | Supported, you enable/wire it | **Tie** (Expo slightly less setup) |
| **Runtime performance / FPS** | Identical compiled binary | Identical compiled binary | **Tie** |
| **Native project maintenance** | Regenerated from config on upgrade | Hand-diff `AppDelegate`/Gradle every RN bump | **Prebuild** |
| **RN/dependency upgrades** | `expo prebuild --clean` + `expo install` reconciles | Manual native migration each time | **Prebuild** |
| **iOS/Android cloud builds** | EAS Build (no local Mac needed for iOS) | Self-managed Xcode signing + CI runners | **Prebuild** |
| **OTA JS updates** | `expo-updates`, first-class | CodePush (deprecated) or DIY | **Prebuild** |
| **Push notifications** | Expo Notifications (already in TECH_STACK) | Wire Firebase/notifee by hand | **Prebuild** |
| **Native permission/plist/entitlement config** | Config plugins, as code, regenerable | Hand-edit plist/manifest, drifts | **Prebuild** |
| **pnpm monorepo integration** | First-class Metro config | Manual `metro.config.js` symlink wrangling | **Prebuild** |
| **Control over raw native files** | High, but regen can clobber un-plugin'd edits | Absolute, files are yours | **Bare** |
| **Zero framework abstraction / no lock-in** | Thin layer; `prebuild` output is standard RN | Nothing between you and RN | **Bare** |
| **Offline / air-gapped native builds** | Local builds fine; EAS is cloud (optional) | Fully local by default | **Slight Bare** |

**Net:** Everything that touches shipping speed and maintenance favors prebuild. The only wins for bare are "absolute control" and "no abstraction" — real, but they cost ongoing labor and buy no runtime advantage.

---

## The "Max Performance" Argument, Directly

The performance lever is the **New Architecture (Fabric renderer + TurboModules/JSI)** — *not* "bare vs Expo".

- An AR native module invoked over JSI hits 60 FPS the same whether the Xcode project was produced by `expo prebuild` or by `react-native-community/cli init`. **The compiled Swift is byte-for-byte identical.**
- Expo enables the New Architecture by default (SDK 52+). Bare RN can too, but you flip the flags and wire it yourself.
- **Bare RN buys zero runtime speed.** It changes maintenance ownership, not frame timing.

> ⚠️ **Real perf bug to fix regardless of this decision:** the current `AGENTS/MOBILE_ARCHITECTURE.md` §11 uses the **legacy `NativeModules` async bridge** (`RCT_EXTERN_MODULE`, `ReactContextBaseJavaModule`). That is exactly the JS bridge that JSI was built to replace, and it contradicts the "JSI, no bridge latency, 60 FPS" promise in `PROJECT_IDEA.md`, `TECH_STACK.md`, and `SYSTEM_ARCHITECTURE.md`. Native modules must use the **Expo Modules API** on the New Architecture (JSI, not the async bridge). This is independent of bare-vs-Expo — bare does not fix it for you.

---

## Steel-Manning Bare RN (the teammate's strongest case)

To be fair, here is the best honest case for bare, and the response:

1. **"Absolute control — no framework can clobber my native files."**
   True. With prebuild, edits made directly in `ios/` that aren't captured in a config plugin can be overwritten by `prebuild --clean`. *Response:* you can commit hand-written native files and simply not run `--clean`; or wrap the change in a small local plugin. Managed, and cheaper than maintaining two whole native projects by hand forever.

2. **"No abstraction layer to debug through."**
   True, prebuild adds a thin config layer. *Response:* the *output* of prebuild is a standard RN project — if Expo ever became the problem, `expo prebuild` + delete `app.config.ts` leaves you with a plain bare RN app. **The exit door is one command.** The reverse (bare → Expo) is much harder. This makes prebuild the lower-risk, reversible choice.

3. **"We might not need EAS/OTA/Expo Notifications."**
   *Response:* `TECH_STACK.md` already commits to OTA updates and Expo Notifications. Dropping Expo means re-implementing both. If we genuinely don't want them, that's a separate decision to make explicitly — not a side effect of picking bare.

4. **"One less dependency."**
   *Response:* it trades one managed dependency for a permanent manual-labor dependency (native upkeep + CI + signing). For a 2-person team, human time is the scarce resource, not the dependency count.

---

## Team & Timeline Fit

- **2 mobile devs, 6 months** (`MOBILE_ARCHITECTURE.md` §1). Bare RN turns part of one dev into a build-infra maintainer: iOS signing, CI runners, native upgrade churn. Prebuild + EAS absorbs that so Dev-2 stays on the actual hard risk (ARKit/ARCore body scan).
- **Monorepo:** `TECH_STACK.md` chose Expo partly for first-class pnpm monorepo support. Bare RN Metro in a pnpm workspace is a known, recurring pain.
- **Data sensitivity:** body measurements, photos, payments. New Architecture + native modules for these is required either way; prebuild doesn't compromise it.

---

## Decision

**Adopt Expo + prebuild (Continuous Native Generation), New Architecture on, custom native modules via the Expo Modules API.**

Rationale in one line: **prebuild = bare RN's full native power + Expo's automation, with a one-command exit to bare if ever needed** — so it strictly dominates bare for our team size and timeline, at no runtime-performance cost.

### Consequences / follow-ups
- `AGENTS/MOBILE_ARCHITECTURE.md` must be reconciled: keep its feature-sliced + Clean Architecture structure, but change the foundation from "bare RN CLI" to "Expo prebuild", and rewrite §11 native modules from the legacy `NativeModules` bridge to the **Expo Modules API** (New Architecture).
- Reconcile remaining doc conflicts (navigation: Expo Router vs React Navigation; styling: Tamagui vs in-app design-system; testing: Jest/Detox vs Vitest) as separate, explicit choices.
- Update `PROGRESS.md` — its checklist still says "Expo SDK 53" while its changelog says it was replaced with bare RN CLI; both must land on the agreed answer.

---

## Appendix: How each is set up

**Expo prebuild**
```bash
npx create-expo-app@latest apps/mobile
# author app.config.ts + config plugins (permissions, ARKit entitlements, etc.)
npx expo prebuild                 # generates ios/ and android/
# add BodyScanModule.swift via Expo Modules API (npx create-expo-module --local); edit config plugins as needed
npx expo run:ios                  # local dev build
# or: eas build --platform ios    # cloud build, no local Mac needed
```

**Bare RN CLI (for reference / the exit door)**
```bash
npx @react-native-community/cli init mobile
cd ios && pod install
# hand-maintain ios/ + android/, signing, CI, upgrades yourself
```
