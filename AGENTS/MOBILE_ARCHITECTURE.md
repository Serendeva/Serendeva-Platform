# Séréndeva Mobile — Architecture Document

**Version:** 1.0
**Scope:** `apps/mobile` (React Native + Native iOS/Android)
**Status:** Approved for implementation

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
│   ├── colours.ts       Midnight Gold palette
│   ├── typography.ts    Cormorant Garamond + body font scale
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

ios/SerendevaMobile/NativeModules/     Swift implementation
android/.../nativemodules/              Kotlin implementation
```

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
├── ios/
│   ├── SerendevaMobile/
│   │   ├── AppDelegate.swift
│   │   ├── Info.plist
│   │   ├── LaunchScreen.storyboard
│   │   └── NativeModules/
│   │       ├── Shared/
│   │       │   ├── PermissionHelper.swift
│   │       │   └── NativeLogger.swift
│   │       ├── BodyScan/
│   │       │   ├── BodyScanModule.swift
│   │       │   ├── BodyScanModule.m
│   │       │   └── ARBodyTrackingSession.swift
│   │       ├── Glass/
│   │       │   ├── GlassEffectModule.swift
│   │       │   └── GlassEffectModule.m
│   │       ├── Camera/
│   │       │   ├── CameraModule.swift
│   │       │   └── CameraModule.m
│   │       ├── Haptics/
│   │       │   ├── HapticsModule.swift
│   │       │   └── HapticsModule.m
│   │       └── Payments/
│   │           ├── PaymentsModule.swift
│   │           └── PaymentsModule.m
│   ├── Configurations/
│   │   ├── Debug.xcconfig
│   │   ├── Staging.xcconfig
│   │   └── Release.xcconfig
│   ├── SerendevaMobile.xcodeproj/
│   ├── SerendevaMobile.xcworkspace/
│   └── Podfile
│
├── android/
│   ├── app/
│   │   ├── src/main/java/com/serendeva/mobile/
│   │   │   ├── MainActivity.kt
│   │   │   ├── MainApplication.kt
│   │   │   └── nativemodules/
│   │   │       ├── shared/
│   │   │       │   ├── PermissionHelper.kt
│   │   │       │   └── NativeLogger.kt
│   │   │       ├── bodyscan/
│   │   │       │   ├── BodyScanModule.kt
│   │   │       │   └── BodyScanPackage.kt
│   │   │       ├── glass/
│   │   │       │   ├── GlassEffectModule.kt
│   │   │       │   └── GlassEffectPackage.kt
│   │   │       ├── camera/
│   │   │       │   ├── CameraModule.kt
│   │   │       │   └── CameraPackage.kt
│   │   │       ├── haptics/
│   │   │       │   ├── HapticsModule.kt
│   │   │       │   └── HapticsPackage.kt
│   │   │       └── payments/
│   │   │           ├── PaymentsModule.kt
│   │   │           └── PaymentsPackage.kt
│   │   └── build.gradle          (productFlavors: dev, staging, production)
│   └── build.gradle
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
├── index.js
├── app.json
├── app.config.ts
├── babel.config.js
├── metro.config.js
├── react-native.config.js
├── jest.config.js
├── e2e/config.json
├── tsconfig.json
└── package.json
```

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

## 9. iOS Implementation Steps

### 9.1 Project Setup

```bash
cd apps
npx @react-native-community/cli init mobile --template react-native-template-typescript
cd ..
```

Fix `apps/mobile/package.json` to match the workspace:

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

Confirm `pnpm-workspace.yaml` at the repo root already covers it
(`apps/*` glob), then from the **repo root**:

```bash
pnpm install
```

### 9.2 CocoaPods

```bash
sudo gem install cocoapods
cd apps/mobile/ios
pod install
cd ../../..
```

Always open `SerendevaMobile.xcworkspace`, never `.xcodeproj`, once
pods are installed.

### 9.3 Build Configurations (Flavors)

Create three `.xcconfig` files under `ios/Configurations/`:

```
// Debug.xcconfig
API_BASE_URL = http://localhost:3000
BUNDLE_ID_SUFFIX = .dev
APP_DISPLAY_NAME = Séréndeva Dev

// Staging.xcconfig
API_BASE_URL = https://staging-api.serendeva.com
BUNDLE_ID_SUFFIX = .staging
APP_DISPLAY_NAME = Séréndeva Staging

// Release.xcconfig
API_BASE_URL = https://api.serendeva.com
BUNDLE_ID_SUFFIX =
APP_DISPLAY_NAME = Séréndeva
```

In Xcode: **Project → Info → Configurations**, assign each `.xcconfig`
file to a corresponding build scheme (Debug / Staging / Release), and
create three matching Schemes so `Cmd+R` can target any environment.

### 9.4 Adding a Native Module (Pattern: Body Scan)

Every native module in `ios/SerendevaMobile/NativeModules/<Name>/`
follows the same three-file pattern:

```
ios/SerendevaMobile/NativeModules/BodyScan/
├── BodyScanModule.swift    Actual implementation (ARKit logic)
├── BodyScanModule.m        Objective-C bridge header (required
│                           for Swift native modules to be visible
│                           to React Native's bridge)
└── ARBodyTrackingSession.swift   Supporting logic, kept separate
                                   from the exposed module itself
```

```objc
// BodyScanModule.m
#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(BodyScanModule, NSObject)
RCT_EXTERN_METHOD(startTracking:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(stopTracking)
@end
```

```swift
// BodyScanModule.swift
import ARKit

@objc(BodyScanModule)
class BodyScanModule: NSObject {

  @objc
  func startTracking(_ resolve: @escaping RCTPromiseResolveBlock,
                      rejecter reject: @escaping RCTPromiseRejectBlock) {
    guard ARBodyTrackingConfiguration.isSupported else {
      reject("UNSUPPORTED", "ARKit body tracking not supported", nil)
      return
    }
    let configuration = ARBodyTrackingConfiguration()
    // session setup, delegate assignment...
    resolve(["status": "tracking_started"])
  }

  @objc
  func stopTracking() {
    // tear down AR session
  }
}
```

Repeat this exact three-file pattern for `Glass`, `Camera`, `Haptics`,
and `Payments` — each gets its own folder, its own `.swift`
implementation, and its own `.m` bridge header.

---

## 10. Android Implementation Steps

### 10.1 Product Flavors

```gradle
// android/app/build.gradle

android {
    flavorDimensions "environment"
    productFlavors {
        dev {
            dimension "environment"
            applicationIdSuffix ".dev"
            resValue "string", "app_name", "Séréndeva Dev"
            buildConfigField "String", "API_BASE_URL", '"http://10.0.2.2:3000"'
        }
        staging {
            dimension "environment"
            applicationIdSuffix ".staging"
            resValue "string", "app_name", "Séréndeva Staging"
            buildConfigField "String", "API_BASE_URL", '"https://staging-api.serendeva.com"'
        }
        production {
            dimension "environment"
            resValue "string", "app_name", "Séréndeva"
            buildConfigField "String", "API_BASE_URL", '"https://api.serendeva.com"'
        }
    }
}
```

Note the `10.0.2.2` address for the `dev` flavor — this is the Android
emulator's alias for the host machine's `localhost`, needed since the
emulator runs in its own virtual network.

### 10.2 Adding a Native Module (Pattern: Body Scan)

Every native module in `android/.../nativemodules/<name>/` follows the
same two-file pattern:

```
android/app/src/main/java/com/serendeva/mobile/nativemodules/bodyscan/
├── BodyScanModule.kt      Actual implementation (ARCore logic)
└── BodyScanPackage.kt      Registers the module with React Native
```

```kotlin
// BodyScanModule.kt
class BodyScanModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName() = "BodyScanModule"

    @ReactMethod
    fun startTracking(promise: Promise) {
        // ARCore session setup, body tracking config
        promise.resolve(Arguments.createMap().apply {
            putString("status", "tracking_started")
        })
    }

    @ReactMethod
    fun stopTracking() {
        // tear down ARCore session
    }
}
```

```kotlin
// BodyScanPackage.kt
class BodyScanPackage : ReactPackage {
    override fun createNativeModules(reactContext: ReactApplicationContext) =
        listOf(BodyScanModule(reactContext))

    override fun createViewManagers(reactContext: ReactApplicationContext) =
        emptyList<ViewManager<*, *>>()
}
```

Register the package in `MainApplication.kt`:

```kotlin
override fun getPackages(): List<ReactPackage> =
    PackageList(this).packages.apply {
        add(BodyScanPackage())
    }
```

Repeat this exact two-file pattern for `glass`, `camera`, `haptics`,
and `payments`.

---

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
│     import { NativeModules } from 'react-native'                 │
│     const { BodyScanModule } = NativeModules                     │
│     export async function startBodyTracking() {                  │
│       return await BodyScanModule.startTracking()                │
│     }                                                             │
└───────┬─────────────────────────────────────────┬───────────────┘
        │                                          │
┌───────▼───────────────┐              ┌───────────▼───────────────┐
│ 4a. iOS Adapter         │              │ 4b. Android Adapter        │
│ BodyScanModule.m        │              │ (no bridge header needed   │
│ (Obj-C bridge header)   │              │  — Kotlin registers via    │
│         │               │              │  ReactPackage directly)    │
│         ▼               │              │            │                │
│ BodyScanModule.swift    │              │ BodyScanModule.kt           │
│ (ARKit implementation)  │              │ (ARCore implementation)     │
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
| `native/*Bridge.ts` | ✅ Fully shared | Same JS file calls `NativeModules.X` — RN resolves to the correct platform implementation automatically at runtime |
| `ios/.../NativeModules/*.swift` | ❌ iOS only | Swift, ARKit-specific |
| `android/.../nativemodules/*.kt` | ❌ Android only | Kotlin, ARCore-specific |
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