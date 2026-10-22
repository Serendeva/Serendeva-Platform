# Séréndeva Mobile — Architecture Document

**Version:** 2.0
**Scope:** `apps/mobile` — React Native on **Expo prebuild** (Continuous Native Generation), New Architecture, custom native via **Expo Modules API** (Swift/Kotlin)
**Status:** Approved for implementation

> **Foundation note (v2.0):** This app uses the **Expo prebuild** workflow, not bare React Native CLI and not Expo Go. `ios/` and `android/` are **generated output** from `app.config.ts` + config plugins (`npx expo prebuild`), regenerable on every upgrade — treat them as build artifacts, not hand-authored source. All the native capability this document describes (ARKit/ARCore, camera, haptics, payments) is fully available; you get it *plus* EAS Build, OTA updates, and config plugins. Native modules are written with the **Expo Modules API** on the New Architecture — never the legacy `NativeModules` async bridge. The architecture below (feature-slicing, Clean Architecture for complex features, Native Boundary port/adapter, DI, ownership) is unchanged by the foundation choice.

---

## 1. Purpose of This Document

This document defines the mobile application architecture for Séréndeva,
the folder structure that implements it, the rules that keep it from
degrading over time, and the exact steps to implement it on both iOS
and Android.

Every architectural decision recorded here was made deliberately, with
tradeoffs considered against the team's actual size (2 mobile developers)
and timeline (6-month Phase 1). Nothing here is included "because large
companies do it" without a specific reason tied to Séréndeva's real
requirements — data sensitivity (body measurements, personal photos,
payments), multiple native capabilities (ARKit/ARCore, camera, haptics,
payments), and a 6-month build window.

---

## 2. Architectural Style

Séréndeva Mobile uses a **three-layer modular architecture**:

```
                    Séréndeva Mobile
                          │
       ┌──────────────────┼──────────────────────┐
       │                  │                       │
  Feature Layer     Core Platform Layer     Native Boundary
```

This is not simple layered architecture (`screens/`, `components/`,
`services/` flat folders) and it is not full enterprise Clean
Architecture applied uniformly everywhere. It is a **feature-sliced
architecture with Clean Architecture applied selectively**, only where
business complexity genuinely justifies it.

### 2.1 Why Not Simple Layered Architecture

A flat `screens/`, `components/`, `services/` structure works for
apps under roughly 15 screens. Séréndeva has 7+ features, 5 native
capability modules, and a full platform layer (security, images,
animation, notifications, deep linking). At this scope, a flat
structure scatters a single feature's logic across four unrelated
folders, making it hard for any one developer to reason about a
feature in isolation.

### 2.2 Why Not Full Clean Architecture Everywhere

Full Clean Architecture (Entities → Use Cases → Interface Adapters →
Frameworks, applied uniformly to every feature) adds an Entity, a Use
Case, a Repository interface, and a Repository implementation to even
the simplest CRUD operation. For a 2-person mobile team building 7
features in 6 months, applying this everywhere would cost roughly
30–40% more development time per feature, for benefits (framework
independence, extreme unit-test isolation) that matter more at a team
size and lifespan Séréndeva is not yet at.

### 2.3 The Decision Rule

Every feature is classified into exactly one of three categories
before any code is written for it:

| Category | Applies To | Structure Used |
|---|---|---|
| **Simple Feature** | Auth, Profile, Calendar, Settings | Feature Module (screens / hooks / api / state) |
| **Complex Feature** | AI Try-On, Body Scan, Outfit Intelligence | Clean Architecture (presentation / domain / data) |
| **Native Boundary** | AR, Camera, Glass UI, Haptics, Payments hardware access | Native Modules + Port/Adapter |

A feature qualifies as **Complex** only if it meets at least one of:
- Contains a non-trivial scoring, matching, or decision algorithm
- Orchestrates multiple data sources or async steps
- Is likely to be unit-tested independently of the UI
- Would benefit from being swappable (e.g. swapping an AI provider)

If a feature does not meet any of these, it is **Simple** by default,
regardless of how "important" it feels to the product.

---

## 3. The Three Layers in Detail

### 3.1 Feature Layer

Contains all user-facing functionality, split into Simple and Complex
features as classified above.

**Simple Features** (`auth`, `profile`, `calendar`, `wardrobe` listing/
CRUD, `settings`):

```
features/<name>/
├── screens/       UI screens for this feature
├── components/    Feature-specific components
├── hooks/         React hooks (data fetching, local state)
├── api/           Direct calls into @serendeva/api-client
├── store/         Feature-local state (if needed)
└── index.ts        Public exports — the ONLY thing other
                    features are allowed to import
```

**Complex Features** (`try-on`, `body-scan`, `outfits`):

```
features/<name>/
├── presentation/           Frameworks & Drivers layer
│   ├── screens/
│   ├── components/
│   └── hooks/               Calls domain use cases, never
│                            talks to data/ directly
│
├── domain/                  Entities + Use Cases
│   ├── entities/             Pure objects. Zero React Native
│   │                          or network imports.
│   ├── usecases/              Business logic. Depends only on
│   │                          repository INTERFACES.
│   └── repositories/           Interface (port) definitions only.
│                              No implementation here.
│
└── data/                     Interface Adapters layer
    ├── repositories/          Implements the domain repository
    │                          interfaces. Calls api-client.
    └── datasources/
        ├── <name>RemoteDataSource.ts
        └── <name>LocalDataSource.ts   (cache access)
```

### 3.2 Core Platform Layer

Contains everything the app needs to function as a platform, but which
is not itself a user-facing feature. Split into **Infrastructure**
(things the app needs to run reliably) and **Capabilities** (shared
services features call into).

```
core/
├── infrastructure/
│   ├── cache/              Offline/cache layer (TanStack Query
│   │                       persistence + write queue)
│   ├── analytics/          Analytics + crash reporting
│   ├── storage/            Secure token/data storage
│   ├── security/           Encryption, certificate pinning,
│   │                       jailbreak detection, biometric auth
│   ├── performance/        Startup time, memory, FPS monitoring,
│   │                       image optimisation helpers
│   ├── env/                Environment configuration (dev/
│   │                       staging/production)
│   └── permissions/        Unified permission request/check API
│
└── capabilities/
    ├── payments/           Shared payment domain logic (used by
    │                       outfits, profile — NOT its own feature)
    ├── images/             Image pipeline: compression, caching,
    │                       progressive loading, format conversion
    ├── animation/          Shared transition presets, easing
    │                       curves, brand-consistent motion
    ├── notifications/      Push notification handling + routing
    ├── deeplink/           Deep link parsing and route resolution
    └── feature-flags/      Local (Phase 1) feature flag system
```

**Design System** sits alongside Core Platform, not inside it — it has
zero business logic and is purely presentational:

```
design-system/
├── tokens/
│   ├── colours.ts       Atelier palette (ivory, black, champagne) (from @serendeva/ui tokens; see AGENTS/DESIGN_SYSTEM.md)
│   ├── typography.ts    Playfair Display (display) + Inter (UI) scale
│   ├── spacing.ts
│   ├── radii.ts
│   └── motion.ts        Shared with core/capabilities/animation
├── components/           Button, Card, Badge, Input, etc.
└── index.ts
```

### 3.3 Native Boundary

Contains the JS-to-native bridge layer and the actual native platform
code. This is the one place in the app where a **Port/Adapter pattern**
is used explicitly and consistently, because native code is, by
definition, the highest-volatility boundary in the app (it changes
per OS version, per device capability, and is the most likely thing
to eventually be swapped or extended).

```
native/                          JS-side bridge (the "port")
├── BodyScanBridge.ts
├── GlassBridge.ts
├── CameraBridge.ts
├── HapticsBridge.ts
├── PaymentsBridge.ts
└── types.ts

modules/<name>/ios/*.swift        Swift + ExpoModulesCore implementation
modules/<name>/android/*.kt        Kotlin + ExpoModulesCore implementation
```

Native modules live in top-level `modules/` (Expo Modules API, local
modules), not inside the generated `ios/`/`android/` projects — so
`expo prebuild` regeneration never touches them.

Any feature, Simple or Complex, may call into the Native Boundary
through `native/*Bridge.ts`. Native capability access is **not**
exclusive to Complex Features — for example, a Simple `profile`
feature uploading a profile photo still goes through
`CameraBridge.ts`, the same boundary Body Scan uses.

---

## 4. The Dependency Rule

This is the single most important governance rule in this architecture.
If violated repeatedly, the entire structure silently degrades back
into an unmaintainable flat codebase within a few months.

**Dependencies only point inward and downward. Never outward or upward.**

```
Feature Layer  ──depends on──►  Core Platform Layer
Core Platform  ──depends on──►  Native Boundary
Native Boundary ──depends on──► iOS / Android SDKs
```

The reverse is **never** allowed:

- `core/` must never import from `features/`
- Native Swift/Kotlin code must never know about business concepts
  (e.g. `BodyScanModule.swift` exposes raw tracking data — it has no
  concept of "outfit scoring" or "wardrobe")

Within a **Complex Feature** specifically, one additional rule applies:

- `domain/` must never import from `presentation/` or `data/`
- `data/` implements interfaces defined in `domain/repositories/`
- `presentation/` calls `domain/` use cases; never the reverse

Where practical, this should be enforced with an ESLint rule
(`import/no-restricted-paths` or equivalent) rather than relying on
code review alone.

---

## 5. Dependency Injection

**Decision: Manual (constructor) dependency injection. No DI
container framework.**

Large apps often use a DI container (e.g. `tsyringe`, `InversifyJS`,
or NestJS's own container on the backend side). For Séréndeva Mobile,
this is a deliberate **no** — a container adds a new dependency, a
decorator-based learning curve, and a class of silent runtime
resolution failures, in exchange for automation that a 2-person team
does not need.

Instead, dependencies are passed explicitly wherever a Complex Feature
needs testability or swappability:

```typescript
// domain/repositories/OutfitRepository.ts — the interface (port)
export interface OutfitRepository {
  getWardrobe(userId: string): Promise<ClothingItem[]>
}

// domain/usecases/ScoreOutfitUseCase.ts — pure business logic
export class ScoreOutfitUseCase {
  constructor(private outfitRepository: OutfitRepository) {}

  async execute(userId: string, event: Event): Promise<OutfitCombination[]> {
    const wardrobe = await this.outfitRepository.getWardrobe(userId)
    return this.scoreAndRank(wardrobe, event)
  }
}

// data/repositories/OutfitRepositoryImpl.ts — the real implementation
export class OutfitRepositoryImpl implements OutfitRepository {
  async getWardrobe(userId: string) {
    return apiClient.wardrobe.list(userId)
  }
}

// presentation/hooks/useOutfitSuggestions.ts — manual wiring
const scoreOutfitUseCase = new ScoreOutfitUseCase(new OutfitRepositoryImpl())

export function useOutfitSuggestions(userId: string, event: Event) {
  return useQuery(['outfits', userId, event.id], () =>
    scoreOutfitUseCase.execute(userId, event)
  )
}
```

Testing benefits are retained in full, without any container:

```typescript
const mockRepo: OutfitRepository = {
  getWardrobe: jest.fn().mockResolvedValue(fakeWardrobeData)
}
const useCase = new ScoreOutfitUseCase(mockRepo)
// tests pure scoring logic — zero network, zero React Native
```

---

## 6. Feature Ownership

Architecture is mapped directly to team ownership so that two
developers working in parallel never collide on ambiguous boundaries.
This mapping is implemented literally as the repository's
`CODEOWNERS` file, not just as a conceptual diagram.

| Owner | Owns |
|---|---|
| Mobile Dev 1 (UI-focused) | `auth`, `profile`, `calendar`, `wardrobe` (Simple Features) |
| Mobile Dev 2 (native-focused) | `body-scan`, `try-on`, all of `ios/`, all of `android/` |
| Shared | `outfits` (domain logic is native-agnostic; both review), `native/` bridge layer, `core/` |

```
# .github/CODEOWNERS

apps/mobile/src/features/auth/         @mobile-dev-1
apps/mobile/src/features/profile/      @mobile-dev-1
apps/mobile/src/features/calendar/     @mobile-dev-1
apps/mobile/src/features/wardrobe/     @mobile-dev-1

apps/mobile/src/features/body-scan/    @mobile-dev-2
apps/mobile/src/features/try-on/       @mobile-dev-2
apps/mobile/ios/                       @mobile-dev-2
apps/mobile/android/                   @mobile-dev-2

apps/mobile/src/features/outfits/      @mobile-dev-1 @mobile-dev-2
apps/mobile/src/native/                @mobile-dev-2
apps/mobile/src/core/                  @tech-lead @mobile-dev-1 @mobile-dev-2
```

---

## 7. Complete Folder Structure

```
apps/mobile/
│
├── ios/                         GENERATED by `expo prebuild` — build output,
│                                 gitignored. Native config comes from
│                                 app.config.ts + config plugins, not hand-edits.
├── android/                     GENERATED by `expo prebuild` — same.
│
├── modules/                     Expo Modules API — local native modules.
│   │                            Lives OUTSIDE ios/android so prebuild never
│   │                            regenerates it. One folder per capability.
│   ├── body-scan/
│   │   ├── expo-module.config.json
│   │   ├── ios/BodyScanModule.swift       (ExpoModulesCore + ARKit)
│   │   ├── android/BodyScanModule.kt       (ExpoModulesCore + ARCore)
│   │   └── src/index.ts                     (typed JS interface)
│   ├── glass/         (ios/*.swift · android/*.kt · src/)
│   ├── camera/        (ios/*.swift · android/*.kt · src/)
│   ├── haptics/       (ios/*.swift · android/*.kt · src/)
│   └── payments/      (ios/*.swift · android/*.kt · src/)
│
├── src/
│   ├── features/
│   │   ├── auth/                          Simple Feature
│   │   │   ├── screens/
│   │   │   │   ├── LoginScreen.tsx
│   │   │   │   └── RegisterScreen.tsx
│   │   │   ├── components/AuthForm.tsx
│   │   │   ├── hooks/useAuth.ts
│   │   │   ├── api/auth.api.ts
│   │   │   ├── store/auth.store.ts
│   │   │   └── index.ts
│   │   │
│   │   ├── profile/                       Simple Feature
│   │   │   ├── screens/ProfileScreen.tsx
│   │   │   ├── components/StatsRow.tsx
│   │   │   ├── hooks/useProfile.ts
│   │   │   ├── api/profile.api.ts
│   │   │   └── index.ts
│   │   │
│   │   ├── calendar/                      Simple Feature
│   │   │   ├── screens/CalendarScreen.tsx
│   │   │   ├── components/EventCard.tsx
│   │   │   ├── hooks/useEvents.ts
│   │   │   ├── api/events.api.ts
│   │   │   └── index.ts
│   │   │
│   │   ├── wardrobe/                      Simple Feature
│   │   │   ├── screens/
│   │   │   │   ├── WardrobeScreen.tsx
│   │   │   │   └── AddClothingScreen.tsx
│   │   │   ├── components/
│   │   │   │   ├── ClothingCard.tsx
│   │   │   │   └── CategoryFilter.tsx
│   │   │   ├── hooks/useWardrobe.ts
│   │   │   ├── api/wardrobe.api.ts
│   │   │   └── index.ts
│   │   │
│   │   ├── outfits/                       Complex Feature
│   │   │   ├── presentation/
│   │   │   │   ├── screens/OutfitsScreen.tsx
│   │   │   │   ├── components/OutfitCard.tsx
│   │   │   │   └── hooks/useOutfitSuggestions.ts
│   │   │   ├── domain/
│   │   │   │   ├── entities/OutfitCombination.ts
│   │   │   │   ├── usecases/ScoreOutfitUseCase.ts
│   │   │   │   └── repositories/OutfitRepository.ts
│   │   │   └── data/
│   │   │       ├── repositories/OutfitRepositoryImpl.ts
│   │   │       └── datasources/
│   │   │           ├── OutfitRemoteDataSource.ts
│   │   │           └── OutfitLocalDataSource.ts
│   │   │
│   │   ├── try-on/                        Complex Feature
│   │   │   ├── presentation/
│   │   │   │   ├── screens/TryOnScreen.tsx
│   │   │   │   ├── components/TryOnResultCard.tsx
│   │   │   │   └── hooks/useVirtualTryOn.ts
│   │   │   ├── domain/
│   │   │   │   ├── entities/TryOnResult.ts
│   │   │   │   ├── usecases/GenerateTryOnUseCase.ts
│   │   │   │   └── repositories/TryOnRepository.ts
│   │   │   └── data/
│   │   │       ├── repositories/TryOnRepositoryImpl.ts
│   │   │       └── datasources/TryOnRemoteDataSource.ts
│   │   │
│   │   └── body-scan/                     Complex Feature
│   │       ├── presentation/
│   │       │   ├── screens/
│   │       │   │   ├── BodyScanIntroScreen.tsx
│   │       │   │   ├── BodyScanCameraScreen.tsx
│   │       │   │   └── BodyScanResultScreen.tsx
│   │       │   ├── components/AvatarViewer.tsx
│   │       │   └── hooks/useBodyScan.ts
│   │       ├── domain/
│   │       │   ├── entities/BodyMeasurements.ts
│   │       │   ├── usecases/ProcessBodyScanUseCase.ts
│   │       │   └── repositories/BodyScanRepository.ts
│   │       ├── data/
│   │       │   ├── repositories/BodyScanRepositoryImpl.ts
│   │       │   └── datasources/BodyScanRemoteDataSource.ts
│   │       └── native/
│   │           └── BodyScanBridge.ts       (feature-specific
│   │                                          native access)
│   │
│   ├── design-system/
│   │   ├── tokens/
│   │   │   ├── colours.ts
│   │   │   ├── typography.ts
│   │   │   ├── spacing.ts
│   │   │   ├── radii.ts
│   │   │   └── motion.ts
│   │   ├── components/
│   │   │   ├── Button.tsx
│   │   │   ├── Card.tsx
│   │   │   ├── Badge.tsx
│   │   │   └── Input.tsx
│   │   └── index.ts
│   │
│   ├── core/
│   │   ├── navigation/
│   │   │   ├── RootNavigator.tsx
│   │   │   ├── AuthNavigator.tsx
│   │   │   └── TabNavigator.tsx
│   │   │
│   │   ├── infrastructure/
│   │   │   ├── cache/
│   │   │   │   ├── queryClient.ts
│   │   │   │   ├── persister.ts
│   │   │   │   └── offlineQueue.ts
│   │   │   ├── analytics/
│   │   │   │   ├── analytics.ts
│   │   │   │   ├── crashReporting.ts
│   │   │   │   └── events.ts
│   │   │   ├── storage/
│   │   │   │   └── secureStorage.ts
│   │   │   ├── security/
│   │   │   │   ├── encryption.ts
│   │   │   │   ├── certificatePinning.ts
│   │   │   │   ├── jailbreakDetection.ts
│   │   │   │   └── biometricAuth.ts
│   │   │   ├── performance/
│   │   │   │   ├── startup.ts
│   │   │   │   ├── memory.ts
│   │   │   │   ├── fpsMonitor.ts
│   │   │   │   └── imageOptimization.ts
│   │   │   ├── env/
│   │   │   │   ├── env.ts
│   │   │   │   ├── env.development.ts
│   │   │   │   ├── env.staging.ts
│   │   │   │   └── env.production.ts
│   │   │   └── permissions/
│   │   │       ├── permissions.ts
│   │   │       ├── camera.permission.ts
│   │   │       ├── notifications.permission.ts
│   │   │       └── usePermission.ts
│   │   │
│   │   ├── capabilities/
│   │   │   ├── payments/
│   │   │   │   ├── domain/
│   │   │   │   │   ├── entities/Payment.ts
│   │   │   │   │   └── usecases/ProcessPaymentUseCase.ts
│   │   │   │   └── data/PaymentRepositoryImpl.ts
│   │   │   ├── images/
│   │   │   │   ├── ImagePipeline.ts
│   │   │   │   ├── ImageCache.ts
│   │   │   │   ├── ProgressiveImage.tsx
│   │   │   │   └── formatConverter.ts
│   │   │   ├── animation/
│   │   │   │   ├── transitions.ts
│   │   │   │   ├── easing.ts
│   │   │   │   ├── useSharedTransition.ts
│   │   │   │   └── avatarRevealAnimation.ts
│   │   │   ├── notifications/
│   │   │   │   ├── push.ts
│   │   │   │   └── handlers.ts
│   │   │   ├── deeplink/
│   │   │   │   ├── linkingConfig.ts
│   │   │   │   ├── routeResolver.ts
│   │   │   │   └── universalLinks.ts
│   │   │   └── feature-flags/
│   │   │       ├── flags.ts
│   │   │       ├── useFeatureFlag.ts
│   │   │       └── flags.config.json
│   │   │
│   │   └── api/
│   │       └── client.ts                  (base wrapper around
│   │                                        @serendeva/api-client)
│   │
│   ├── native/
│   │   ├── GlassBridge.ts
│   │   ├── CameraBridge.ts
│   │   ├── HapticsBridge.ts
│   │   ├── PaymentsBridge.ts
│   │   └── types.ts
│   │
│   └── App.tsx
│
├── __tests__/
│   ├── unit/
│   │   ├── features/outfits/ScoreOutfitUseCase.test.ts
│   │   └── core/permissions.test.ts
│   ├── integration/
│   │   └── body-scan/BodyScanBridge.test.ts
│   └── e2e/
│       ├── auth-flow.e2e.ts
│       └── body-scan-to-outfit.e2e.ts
│
├── index.ts                    registerRootComponent(App) from 'expo'
├── app.config.ts               Expo dynamic config (env-driven, plugins)
├── eas.json                    EAS Build profiles (dev/preview/production)
├── babel.config.js             babel-preset-expo
├── metro.config.js             expo/metro-config (monorepo watchFolders)
├── jest.config.js              preset: jest-expo
├── e2e/config.json
├── tsconfig.json               extends expo/tsconfig.base
└── package.json
```

> `ios/`, `android/` (generated) and `.xcconfig`/`Podfile`/
> `react-native.config.js` from the old bare setup are **removed** —
> prebuild + `app.config.ts` replace them.

---

## 8. Implementation Order

Everything above is **scaffolded** (folders and stub files created) in
one pass. It is **not** all implemented at once. Implementation follows
this order, tied to when each piece is actually needed:

| Order | Item | Reason |
|---|---|---|
| 1 | `core/infrastructure/env/` + iOS/Android build flavors | Needed just to develop safely against dev/staging/prod |
| 2 | `core/infrastructure/permissions/` | Blocks camera/body-scan features without it |
| 3 | `core/infrastructure/security/` (biometric, encryption) | Non-negotiable given body measurement + photo sensitivity |
| 4 | `features/auth/`, `features/profile/` | First real Simple Features, prove the pattern |
| 5 | `native/CameraBridge.ts` + `NativeModules/Camera/` | Needed for wardrobe photo capture |
| 6 | `core/capabilities/images/` | Needed as soon as wardrobe photos exist |
| 7 | `features/wardrobe/` | First real image-heavy feature |
| 8 | `native/BodyScanBridge.ts` + `NativeModules/BodyScan/` | Highest-risk native work; start early |
| 9 | `features/body-scan/` (full Clean Architecture) | Depends on native bridge above |
| 10 | `features/outfits/` (full Clean Architecture) | Depends on wardrobe + body-scan data existing |
| 11 | `core/capabilities/notifications/` + `deeplink/` | Needed once body-scan/outfit async jobs exist |
| 12 | `features/try-on/` (full Clean Architecture) | Depends on outfits + notifications |
| 13 | `features/calendar/` | Simple Feature, can be built any time after step 4 |
| 14 | `core/infrastructure/analytics/` | Before any real user testing, even internal |
| 15 | `core/infrastructure/cache/` (offline queue) | Retrofit onto existing features once stable |
| 16 | `core/capabilities/animation/` polish pass | Once core flows work functionally |
| 17 | `core/infrastructure/performance/` monitoring | Ongoing, dev-only tooling |
| 18 | `core/capabilities/feature-flags/` | Whenever the first real flag is needed |

---

## 9. Project Setup & Build (Expo Prebuild)

### 9.1 Scaffold

The app is an **Expo** project (SDK 57) using the **prebuild** workflow.
It is created once with `create-expo-app`, then wired into the pnpm
workspace:

```bash
cd apps
npx create-expo-app@latest mobile --template blank-typescript
cd ..
```

Fix `apps/mobile/package.json` to match the workspace (keep `expo` /
`react` / `react-native` at the versions the SDK pins — SDK 57 →
`expo ~57`, `react-native 0.86`, `react 19.2`):

```json
{
  "name": "@serendeva/mobile",
  "private": true,
  "dependencies": {
    "@serendeva/types": "workspace:*",
    "@serendeva/utils": "workspace:*",
    "@serendeva/api-client": "workspace:*"
  }
}
```

From the **repo root** (`pnpm-workspace.yaml` already covers `apps/*`):

```bash
pnpm install
npx expo install --fix   # aligns RN-ecosystem lib versions to the SDK
```

> **Never hand-pick versions** of `react-native-reanimated`,
> `react-native-screens`, `react-native-gesture-handler`, or
> `react-native-safe-area-context`. `expo install` resolves the exact
> versions the SDK is tested against — mismatches are the #1 cause of
> broken native builds.

### 9.2 Generate Native Projects (Prebuild)

`ios/` and `android/` do **not** exist in source control by default —
they are generated:

```bash
npx expo prebuild            # generates ios/ + android/ from app.config.ts
npx expo run:ios             # local dev build (or run:android)
# or, no local Mac needed:
npx eas build --platform ios --profile development
```

Treat `ios/` and `android/` as **build output**. Native config
(permissions, entitlements, bundle IDs, plist keys, Gradle settings)
lives in `app.config.ts` + config plugins, so a later
`expo prebuild --clean` reproduces it. Hand-written native *source*
files (a Swift/Kotlin module, below) are committed and preserved; run
`prebuild` without `--clean` so they are not clobbered, or wrap
scaffolding-level changes in a local config plugin.

### 9.3 Environments (no `.xcconfig`, no Gradle flavors)

Environments are driven by `app.config.ts` reading `process.env.APP_ENV`
plus **EAS build profiles** — not Xcode schemes or Android product
flavors.

```ts
// app.config.ts (excerpt)
const APP_ENV = process.env.APP_ENV ?? 'development'

const envConfig = {
  development: { suffix: '.dev',     name: 'Séréndeva Dev',     apiBaseUrl: 'http://localhost:3000' },
  staging:     { suffix: '.staging', name: 'Séréndeva Staging', apiBaseUrl: 'https://staging-api.serendeva.com' },
  production:  { suffix: '',         name: 'Séréndeva',         apiBaseUrl: 'https://api.serendeva.com' },
}[APP_ENV]

export default {
  expo: {
    name: envConfig.name,
    // New Architecture (Fabric + TurboModules/JSI) is default-on in SDK 57+,
    // no config flag needed.
    ios:     { bundleIdentifier: `com.serendeva.mobile${envConfig.suffix}` },
    android: { package:          `com.serendeva.mobile${envConfig.suffix}` },
    extra:   { apiBaseUrl: envConfig.apiBaseUrl },
    plugins: [ /* expo-camera, expo-updates, custom AR plugins… */ ],
  },
}
```

```jsonc
// eas.json — build profiles select APP_ENV
{
  "build": {
    "development": { "developmentClient": true, "env": { "APP_ENV": "development" } },
    "preview":     { "distribution": "internal", "env": { "APP_ENV": "staging" } },
    "production":  { "env": { "APP_ENV": "production" } }
  }
}
```

App code reads config via `expo-constants` (`Constants.expoConfig.extra.apiBaseUrl`).
The Android-emulator `10.0.2.2` → host `localhost` alias still applies for
the development `apiBaseUrl` when running on the emulator.

### 9.4 Adding a Native Module — Expo Modules API (Pattern: Body Scan)

Native modules use the **Expo Modules API** (New Architecture, Swift +
Kotlin), **not** the legacy `NativeModules` async bridge and **not**
raw `RCT_EXTERN_MODULE` / `ReactContextBaseJavaModule` spec files. This
is what gives synchronous JSI calls (60 FPS AR) and one idiomatic
definition shape shared across both platforms.

Create the module scaffold with the Expo CLI, then implement:

```bash
npx create-expo-module@latest --local BodyScan
```

```
modules/body-scan/
├── expo-module.config.json     platforms + native entry points
├── ios/BodyScanModule.swift    ARKit implementation
├── android/BodyScanModule.kt   ARCore implementation
└── src/BodyScanModule.ts        typed JS interface (the "port")
```

```swift
// ios/BodyScanModule.swift
import ExpoModulesCore
import ARKit

public class BodyScanModule: Module {
  public func definition() -> ModuleDefinition {
    Name("BodyScan")

    AsyncFunction("startTracking") { () -> [String: Any] in
      guard ARBodyTrackingConfiguration.isSupported else {
        throw Exception(name: "UNSUPPORTED", description: "ARKit body tracking not supported")
      }
      // ARBodyTrackingConfiguration setup, delegate assignment…
      return ["status": "tracking_started"]
    }

    Function("stopTracking") {
      // tear down AR session
    }
  }
}
```

```kotlin
// android/BodyScanModule.kt
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class BodyScanModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("BodyScan")

    AsyncFunction("startTracking") {
      // ARCore session setup, body tracking config
      mapOf("status" to "tracking_started")
    }

    Function("stopTracking") {
      // tear down ARCore session
    }
  }
}
```

The Expo Modules API auto-registers the module (no `ReactPackage`, no
`.m` bridge header, no `MainApplication` edits). Repeat this same shape
for `Glass`, `Camera`, `Haptics`, and `Payments` — one `modules/<name>/`
folder each, with `ios/*.swift` + `android/*.kt` + typed `src/*.ts`.

---

### 9.5 Running and verifying the app (Expo Go first)

Every native module the app uses today (secure storage, camera and photo picker, image manipulation, GL, SVG, fonts, Reanimated, file system) ships inside Expo Go, and `modules/` holds no custom native code, so the UI can be run without building anything:

```sh
docker compose up -d && pnpm --filter @serendeva/api dev          # the API
echo 'EXPO_PUBLIC_API_URL=http://<lan-ip>:3001/api/v1' > apps/mobile/.env
pnpm --filter @serendeva/mobile go                                 # Metro for Expo Go, prints a QR code
```

- The phone and the machine must reach each other. **A phone cannot reach a laptop that is tethered to that same phone's Personal Hotspot**, so Expo Go on the hotspot's own phone never connects; use a second phone, a shared Wi-Fi, or an emulator. A host firewall (`ufw`) must allow Metro (8081) and the API (3001) from the phone's network.
- After changing `metro.config.js` or `babel.config.js`, start with `--clear`.
- Use a **development build** (`pnpm --filter @serendeva/mobile ios|android`) only for a native module Expo Go does not include; adding one is an owner decision (`AGENT_GUIDELINES.md` §2.5) and needs a rebuild.
- Do not change production code to make a browser preview work: the app targets iOS and Android only.

**Startup crashes.** `[runtime not ready]: TypeError: undefined is not a function` and similar errors carry a stack of bundle line numbers. Fetch the same bundle Metro serves (`curl "http://localhost:8081/apps/mobile/index.ts.bundle?platform=ios&dev=true&hot=false&lazy=true&transform.engine=hermes&transform.bytecode=1&transform.routerRoot=app&unstable_transformProfile=hermes-stable" -o ios.js`) and read the line the first frame points at. That is how the `three` bug was found: `three@0.186`'s `require` entry (`three.cjs`) calls `process.emitWarning`, which React Native does not have, so `metro.config.js` resolves the bare `three` import to `three.module.js` (a test pins this rule).

**CI guard.** `pnpm --filter @serendeva/mobile bundle:check` bundles for iOS and Android and fails on patterns known to crash at startup (`scripts/check-bundle.mjs`). Jest cannot catch these because it never runs the real bundle on Hermes. When you trace a startup crash to a library, add its signature there in the same PR as the fix.

## 11. How the Native Bridge Actually Connects — Full Flow

This is the complete chain from a JS function call to native platform
code and back, using Body Scan as the reference example. The same
shape applies to every native module.

```
┌─────────────────────────────────────────────────────────────┐
│  1. UI Layer                                                 │
│     features/body-scan/presentation/screens/                 │
│     BodyScanCameraScreen.tsx                                  │
│     calls → useBodyScan() hook                                │
└───────────────────────────┬───────────────────────────────────┘
                            │
┌───────────────────────────▼───────────────────────────────────┐
│  2. Domain Layer (Complex Feature)                             │
│     features/body-scan/domain/usecases/                        │
│     ProcessBodyScanUseCase.ts                                   │
│     orchestrates: capture → upload → poll for FastAPI result    │
└───────────────────────────┬───────────────────────────────────┘
                            │
┌───────────────────────────▼───────────────────────────────────┐
│  3. Native Bridge (JS side — the "port")                        │
│     features/body-scan/native/BodyScanBridge.ts                  │
│     import BodyScan from 'modules/body-scan'  // Expo module     │
│     export async function startBodyTracking() {                  │
│       return await BodyScan.startTracking()   // JSI, sync-capable│
│     }                                                             │
└───────┬─────────────────────────────────────────┬───────────────┘
        │                                          │
┌───────▼───────────────┐              ┌───────────▼───────────────┐
│ 4a. iOS Adapter         │              │ 4b. Android Adapter        │
│ modules/body-scan/ios/  │              │ modules/body-scan/android/ │
│ BodyScanModule.swift    │              │ BodyScanModule.kt          │
│ (ExpoModulesCore +      │              │ (ExpoModulesCore +         │
│  ARKit; auto-registered)│              │  ARCore; auto-registered)  │
└─────────────────────────┘              └────────────────────────────┘
        │                                          │
┌───────▼──────────────────────────────────────────▼───────────────┐
│  5. Platform SDK                                                    │
│     ARKit (ARBodyTrackingConfiguration)  /  ARCore                  │
└──────────────────────────────────────────────────────────────────┘
```

The key architectural property: **`BodyScanCameraScreen.tsx` never
imports `NativeModules` directly.** It only ever talks to the domain
use case, which only ever talks to `BodyScanBridge.ts`. If the native
implementation changes (e.g. switching ARKit approach, or later
replacing with a different SDK), only `BodyScanModule.swift` /
`BodyScanModule.kt` change — nothing in `domain/` or `presentation/`
is touched.

---

## 12. What Is Shared Between iOS and Android

| Layer | Shared? | Notes |
|---|---|---|
| `features/**/presentation` | ✅ Fully shared | Same React Native UI code renders on both platforms |
| `features/**/domain` | ✅ Fully shared | Pure TypeScript, no platform dependency at all |
| `features/**/data` | ✅ Fully shared | Calls the same `@serendeva/api-client`, platform-agnostic |
| `native/*Bridge.ts` | ✅ Fully shared | Same JS file imports the Expo module (`modules/<name>`) — Expo resolves to the correct platform implementation automatically at runtime |
| `modules/*/ios/*.swift` | ❌ iOS only | Swift + ExpoModulesCore, ARKit-specific |
| `modules/*/android/*.kt` | ❌ Android only | Kotlin + ExpoModulesCore, ARCore-specific |
| `design-system/` | ✅ Fully shared | Tokens and components render identically on both |
| `core/infrastructure/*` | ✅ Mostly shared | Most logic is JS; a few (biometric auth, secure storage) call into platform-specific libraries under the hood, but the calling code is one shared file |

The rule of thumb: **everything above the Native Boundary is written
once.** Only the boundary itself (`ios/` and `android/` folders) is
duplicated by necessity, because ARKit and ARCore are fundamentally
different platform SDKs with no shared API.

---

## 13. Summary

```
Simple Features   → Feature Module (screens/hooks/api/state)
Complex Features  → Clean Architecture (presentation/domain/data)
Native capability  → Native Modules + explicit Port/Adapter boundary
                     (available to ANY feature, not just Complex ones)

Dependency direction  → Feature → Core Platform → Native Boundary,
                        never reversed
Dependency injection  → Manual/constructor injection, no container
Feature ownership      → Mapped directly to CODEOWNERS
Cross-platform code    → Everything above the Native Boundary is
                          written once; only Swift/Kotlin duplicate
```

This architecture is scaffolded in full up front, then implemented
feature-by-feature in the order defined in Section 8 — never all at
once, and never speculatively ahead of actual need.