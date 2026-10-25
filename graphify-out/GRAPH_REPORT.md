# Graph Report - Serendeva-mobile-w2  (2026-10-25)

## Corpus Check
- 970 files · ~738,453 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 5925 nodes · 12455 edges · 419 communities (315 shown, 104 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 124 edges (avg confidence: 0.81)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `9085f345`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- AuthUser
- user.http.spec.ts
- devDependencies
- scripts
- devDependencies
- scripts
- ActivityScreen.tsx
- tasks
- api-client/package.json
- config/package.json
- auth.exceptions.ts
- contracts.ts
- AuthService (register/login orchestration)
- design-system/index.ts
- types/package.json
- auth.controller.ts
- Avatar Module Implementation Plan
- compilerOptions
- user.ts
- ui/package.json
- utils/package.json
- enums.ts
- dependencies
- ResetPasswordScreen.tsx
- CacheService
- idempotency.service.ts
- src/analytics.ts
- compilerOptions
- Séréndeva API Design
- Séréndeva Platform Code Architecture (8/10 rating, Phase 0 snapshot)
- PrismaService
- config.module.ts
- compilerOptions
- devDependencies
- Outfit
- mobile/tsconfig.json
- StorageService (R2 upload pipeline)
- compilerOptions
- redis-throttler.storage.ts
- BodyMeasurements
- TryOnRepositoryImpl.ts
- web/tsconfig.json
- base.js
- serendeva-platform repository (TypeScript Turborepo)
- Deployment Architecture (Droplet A App / Droplet B AI)
- EventForm.tsx
- describeApiError
- Decision: Adopt Expo Prebuild over Bare RN CLI
- compilerOptions
- outfit.ts
- Séréndeva — AI-Powered Digital Wardrobe & Fashion Intelligence Platform
- AvatarTryOnResultHandler
- native/index.ts
- Séréndeva Security Architecture (root doc)
- Stage 1 — Personal Closet Digitization (MVP)
- outfit-wear.service.ts
- data-export.service.ts
- RootNavigator.tsx
- compilerOptions
- exclude
- AvatarController
- QueueService
- AI Worker Service — Python FastAPI (serendeva-ai, separate droplet)
- Phase 1 — Core consumer backend (in progress)
- PushTokenService
- compilerOptions
- compilerOptions
- compilerOptions
- compilerOptions
- Button
- CalendarRemoteDataSource
- dependencies
- Cross-Repo Contract JSON Schema Pipeline — Design
- Avatar Module — Design
- exclude
- scripts
- onboarding.test.tsx
- GarmentDetailScreen.tsx
- use-wardrobe.ts
- database/src/index.ts
- google-calendar.client.ts
- ProfileScreen.tsx
- schedule.controller.ts
- mobile/package.json
- idempotency.fingerprint.ts
- Mobile completion D: plan outfits, activity, wardrobe depth, insights, measure from photos
- http.ts
- nest-cli.json
- Global Constraints
- Three-Layer Modular Mobile Architecture
- TimeoutInterceptor
- metro.config.js
- data-isolation.e2e-spec.ts
- app/layout.tsx
- exclude
- EditProfileScreen.tsx
- AGENTS.md
- OnboardingScreen.tsx
- Dilma — per-person workload (design system + admin module)
- LoggingInterceptor
- google-calendar.client.spec.ts
- backend.ts
- schedule.service.ts
- renderSignedInApp
- mobile/app.config.ts
- wardrobe.test.tsx
- Standardized Response Format (§6)
- Why TanStack Query/Table (server-state standard, headless tables)
- garment.ts
- Registered User (The Consumer) — primary user class
- hasErrorCode
- IdempotencyService
- main.ts
- api/client.ts
- BodyScanCameraScreen.tsx
- outfit.controller.ts
- mobile/eslint.config.js
- vendor.ts
- BodyScanBridge.ts
- try-on-input.ts
- StorageService
- DataExportAssembler
- Dev-only local stack vs production Upstash Redis + Droplet A Postgres
- Error Code Registry (§12b)
- Health Endpoints (§10b)
- NestJS Module Pattern (controller→service→repository)
- Redis Key Namespaces (§7)
- Vendor Analytics Anonymization / k-anonymity (§6)
- Password Security (Argon2id)
- Cloudflare R2 (Object Storage)
- Communication Patterns (REST, Job Queue, WebSocket, External APIs)
- Redis / Valkey (Cache + BullMQ Queue, Upstash)
- Prisma 7 ORM
- Avatar Try-On Contract Design
- data-export.e2e-spec.ts
- UserController
- useBodyDataConsent.ts
- class-validator
- cookie-parser
- queue.service.ts
- outfit-recommend.e2e-spec.ts
- CalendarEvent.ts
- BodyMetricsService
- sentry-scrub.ts
- @nestjs/config
- @nestjs/core
- useCalendar.ts
- @nestjs/jwt
- Avatar
- BodyMetrics
- OutfitRepositoryImpl
- auth/index.ts
- sentry.config.ts
- jest.setup.ts
- passport
- passport-jwt
- verification.service.ts
- RealtimeGateway
- @serendeva/database
- sentry-pipeline.spec.ts
- sharp
- GoogleCalendarSyncService
- activity.test.tsx
- calendar.ts
- WardrobeScreen.tsx
- jobs.service.ts
- push.test.tsx
- react-native-reanimated
- queryClient.ts
- route-inventory.e2e-spec.ts
- @react-navigation/native-stack
- 3. Users (profile, consent, body metrics)
- AssetsSweepOrphansHandler
- Payment.ts
- motion.ts
- BodyScanRemoteDataSource.ts
- AvatarViewer.tsx
- google-calendar-sync.service.ts
- all-exceptions.filter.ts
- auth.store.ts
- NotificationBanner.tsx
- MeasurementsEditor.tsx
- recommendation.constants.ts
- next.config.ts
- assets-sweep-orphans.handler.ts
- realtime.ts
- Idempotent
- preferences.ts
- wordmark.tsx
- retry.ts
- calendar.controller.ts
- wardrobe.controller.ts
- .callback
- SRS Development Phases (Phase 1 Consumer Platform, Phase 2 Brand Ecosystem)
- Naming Grammar Registry (§1)
- WebSocket Contract (§5)
- BodyMetrics Model
- CalendarConnection Model
- Why CUID for IDs (§3.1)
- Outfit Model
- OutfitItem Model
- Vendor Model
- Scope Note: AI Repo Not in Monorepo
- Backup, Recovery & Deploy Safety (§10)
- Capacity Reality Check (§9)
- Observability / Correlation (§3)
- Scalability Considerations (Stage 1 vs Stage 2+)
- api/vitest.config.ts
- jest.config.js
- realtimeClient.ts
- Production-Readiness Plan v2 (DRAFT — awaiting team approval)
- FakeRedis
- TryOnService
- Bug Report Issue Template
- Chore Issue Template
- Feature Request Issue Template
- routes.e2e.mjs
- notifications/push.ts
- recommendation.service.ts
- pnpm workspace packages glob (apps/*, packages/*)
- API Consumer — external integration user class
- DevOps / Technical Operations User
- NFR 7.3: Availability & Reliability (NFR-07..NFR-09, 99.5% uptime)
- NFR 7.10: Business Constraints (NFR-29, NFR-30 — no logistics/payment)
- NFR 7.7: Interoperability (NFR-21, NFR-22 — AR frameworks, external APIs)
- NFR 7.6: Maintainability & Modularity (NFR-18..NFR-20)
- NFR 7.1: Performance Requirements (NFR-01..NFR-04)
- NFR 7.2: Scalability Requirements (NFR-05, NFR-06)
- NFR 7.5: Usability Requirements (NFR-15..NFR-17, mobile-first)
- calendar.http.spec.ts
- types/src/index.ts
- database/src/client.ts
- data-export.assembler.ts
- notification.module.ts
- catalog-detail.tsx
- Review Focus
- GoogleCalendarClient
- CircuitBreaker
- app/page.tsx
- ai-styling-section.tsx
- Review Focus
- Mobile Atelier restyle, PR 2: Add garment, Garment detail, body-data consent
- Outfit recommendations (API side) — Design
- DataExportService
- PreferencesController
- DeleteAccountScreen
- Review Focus
- Learning Progress
- wardrobe.service.ts
- Review Focus
- Review Focus
- test-backup-restore.sh
- avatar-try-on.e2e-spec.ts
- InternalCallbackGuard
- 2. Auth
- 8. Calendar
- Review Focus
- File Structure
- 7. Jobs
- tab-navigator.test.tsx
- Séréndeva — Design System & UI/UX Guidelines ("Atelier")
- scripts
- .request
- OAuthStateSigner
- Review Focus
- Idempotency-Key — design
- Project Map
- Frontend redesign — rollout plan
- Mobile Atelier restyle, PR 4: Outfits tab wired to the daily suggestions
- Learner Profile
- 7. Domain patterns (Séréndeva-specific — keep consistent)
- button.tsx
- auth-form.tsx
- push-token.controller.ts
- Séréndeva API Reference (implemented endpoints)
- 4. Wardrobe
- 6. Outfits
- Frontend redesign — design spec
- api-reference.spec.ts
- Authentication Endpoints (§2)
- OutfitService
- Séréndeva Monorepo Folder Structure
- Deploying Séréndeva (Droplet A)
- Mobile Atelier restyle, PR 1: foundation, auth, tab bar, Wardrobe
- jwt.config.ts
- expo-constants
- lib.sh
- dashboard-overview.tsx
- 4. Layout patterns
- jwt.strategy.ts
- MemoryStorage
- observability.module.ts
- useUpdateProfile.ts
- 3. Design tokens (single source of truth)
- 5. Component kit
- expo-font
- 5. Avatar & try-on
- try-on.ts
- 13. Screen inventory — every screen in Atelier
- metro-config.test.ts
- @nestjs/platform-socket.io
- EventCard.tsx
- idempotency.module.ts
- socket.io
- calendar-schema.spec.ts
- queue-prefix.setup.ts
- useTryOn.ts
- 9. Operational endpoints (not for clients)
- http-logger.config.ts
- Security audit: authorization, data isolation, API e2e (2026-10-23)
- expo-gl
- Schedule
- style-preferences.test.tsx
- expo-image-manipulator
- expo-notifications
- body-scan/index.ts
- pg-restore-drill.sh
- expo-file-system
- GoogleCalendarCard.tsx
- react-native-svg
- @react-navigation/native
- @serendeva/api-client
- three
- classify-changes.sh
- push-cleanup.listener.ts
- PreferencesService
- expo-status-bar
- jobs.ts
- backup-entrypoint.sh
- bullmq
- react
- react-native-gesture-handler
- react-native-safe-area-context
- react-native-screens
- socket.io-client
- expo-image-picker
- backup-healthcheck.sh
- pg-backup.sh
- find-garment.test.tsx
- useAvatar.ts
- theme.test.tsx
- google-auth-library
- time.ts
- @nestjs/common
- @nestjs/event-emitter
- @nestjs/schedule
- @nestjs/swagger
- nestjs-zod
- @sentry/nestjs
- zod
- useOutfits.ts
- ioredis
- @expo-google-fonts/inter
- job-events.listener.ts
- queryClient
- expo-asset
- @react-navigation/bottom-tabs
- react-native

## God Nodes (most connected - your core abstractions)
1. `PrismaService` - 131 edges
2. `makeStyles()` - 88 edges
3. `spacing` - 80 edges
4. `useTheme()` - 74 edges
5. `typography` - 71 edges
6. `AuthUser` - 66 edges
7. `CurrentUser` - 61 edges
8. `hasErrorCode` - 60 edges
9. `StorageService` - 58 edges
10. `Button()` - 50 edges

## Surprising Connections (you probably didn't know these)
- `Registered User (The Consumer) — primary user class` --semantically_similar_to--> `Consumer role (Mobile App)`  [INFERRED] [semantically similar]
  Serendeva - SRS-3.pdf → AGENTS/PROJECT_IDEA.md
- `SRS System Architecture Diagram (Client -> API Gateway -> Data/Message Broker -> AI Microservice -> Object Store)` --semantically_similar_to--> `Modular Monolith + one detached AI worker topology`  [AMBIGUOUS] [semantically similar]
  Serendeva - SRS-3.pdf → AGENTS/SYSTEM_ARCHITECTURE.md
- `AI Worker Stack (Python FastAPI, PyTorch/ONNX, MediaPipe, rembg, FashionCLIP/ResNet-50)` --semantically_similar_to--> `AI Microservice Layer (Python FastAPI, Trimesh/SMPL, Photoroom BG-removal, OpenAI metadata)`  [AMBIGUOUS] [semantically similar]
  AGENTS/TECH_STACK.md → Serendeva - SRS-3.pdf
- `Brand Partner (B2B User) — user class` --semantically_similar_to--> `Brand Partner role (Web Portal)`  [INFERRED] [semantically similar]
  Serendeva - SRS-3.pdf → AGENTS/PROJECT_IDEA.md
- `System Administrator — user class` --semantically_similar_to--> `System Admin role (Web Portal)`  [INFERRED] [semantically similar]
  Serendeva - SRS-3.pdf → AGENTS/PROJECT_IDEA.md

## Import Cycles
- 3-file cycle: `apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/core/navigation/TabNavigator.tsx -> apps/mobile/src/features/profile/screens/ProfileScreen.tsx -> apps/mobile/src/core/navigation/RootNavigator.tsx`
- 3-file cycle: `apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/core/navigation/TabNavigator.tsx -> apps/mobile/src/features/try-on/presentation/screens/TryOnScreen.tsx -> apps/mobile/src/core/navigation/RootNavigator.tsx`
- 3-file cycle: `apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/core/navigation/TabNavigator.tsx -> apps/mobile/src/features/calendar/presentation/screens/CalendarScreen.tsx -> apps/mobile/src/core/navigation/RootNavigator.tsx`
- 3-file cycle: `apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/core/navigation/TabNavigator.tsx -> apps/mobile/src/features/wardrobe/screens/WardrobeScreen.tsx -> apps/mobile/src/core/navigation/RootNavigator.tsx`
- 3-file cycle: `apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/features/onboarding/index.ts -> apps/mobile/src/features/onboarding/screens/OnboardingScreen.tsx -> apps/mobile/src/core/navigation/RootNavigator.tsx`
- 3-file cycle: `apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/features/activity/index.ts -> apps/mobile/src/features/activity/screens/ActivityScreen.tsx -> apps/mobile/src/core/navigation/RootNavigator.tsx`
- 3-file cycle: `apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/features/auth/screens/ResetPasswordScreen.tsx -> apps/mobile/src/features/auth/utils/emailLink.ts -> apps/mobile/src/core/navigation/RootNavigator.tsx`
- 3-file cycle: `apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/features/auth/screens/VerifyEmailScreen.tsx -> apps/mobile/src/features/auth/utils/emailLink.ts -> apps/mobile/src/core/navigation/RootNavigator.tsx`
- 3-file cycle: `apps/mobile/src/core/capabilities/notifications/handlers.ts -> apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/features/notifications/components/NotificationBanner.tsx -> apps/mobile/src/core/capabilities/notifications/handlers.ts`
- 3-file cycle: `apps/mobile/src/core/capabilities/notifications/handlers.ts -> apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/features/notifications/components/PushBridge.tsx -> apps/mobile/src/core/capabilities/notifications/handlers.ts`
- 3-file cycle: `apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/features/style-preferences/index.ts -> apps/mobile/src/features/style-preferences/screens/StylePreferencesScreen.tsx -> apps/mobile/src/core/navigation/RootNavigator.tsx`
- 4-file cycle: `apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/core/navigation/TabNavigator.tsx -> apps/mobile/src/features/outfits/presentation/screens/OutfitsScreen.tsx -> apps/mobile/src/features/outfits/presentation/components/SuggestedOutfits.tsx -> apps/mobile/src/core/navigation/RootNavigator.tsx`
- 4-file cycle: `apps/mobile/src/core/infrastructure/cache/queryClient.ts -> apps/mobile/src/core/navigation/navigationRef.ts -> apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/features/auth/store/auth.store.ts -> apps/mobile/src/core/infrastructure/cache/queryClient.ts`
- 4-file cycle: `apps/mobile/src/core/capabilities/notifications/handlers.ts -> apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/features/activity/index.ts -> apps/mobile/src/features/activity/screens/ActivityScreen.tsx -> apps/mobile/src/core/capabilities/notifications/handlers.ts`
- 4-file cycle: `apps/mobile/src/core/capabilities/notifications/handlers.ts -> apps/mobile/src/core/navigation/navigationRef.ts -> apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/features/notifications/components/NotificationBanner.tsx -> apps/mobile/src/core/capabilities/notifications/handlers.ts`
- 4-file cycle: `apps/mobile/src/core/capabilities/notifications/handlers.ts -> apps/mobile/src/core/navigation/navigationRef.ts -> apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/features/notifications/components/PushBridge.tsx -> apps/mobile/src/core/capabilities/notifications/handlers.ts`
- 4-file cycle: `apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/features/onboarding/index.ts -> apps/mobile/src/features/onboarding/components/OnboardingGate.tsx -> apps/mobile/src/core/navigation/navigationRef.ts -> apps/mobile/src/core/navigation/RootNavigator.tsx`
- 5-file cycle: `apps/mobile/src/core/capabilities/notifications/handlers.ts -> apps/mobile/src/core/navigation/TabNavigator.tsx -> apps/mobile/src/features/profile/screens/ProfileScreen.tsx -> apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/features/notifications/components/NotificationBanner.tsx -> apps/mobile/src/core/capabilities/notifications/handlers.ts`
- 5-file cycle: `apps/mobile/src/core/capabilities/notifications/handlers.ts -> apps/mobile/src/core/navigation/TabNavigator.tsx -> apps/mobile/src/features/profile/screens/ProfileScreen.tsx -> apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/features/notifications/components/PushBridge.tsx -> apps/mobile/src/core/capabilities/notifications/handlers.ts`
- 5-file cycle: `apps/mobile/src/core/capabilities/notifications/handlers.ts -> apps/mobile/src/core/navigation/TabNavigator.tsx -> apps/mobile/src/features/profile/screens/ProfileScreen.tsx -> apps/mobile/src/features/activity/index.ts -> apps/mobile/src/features/activity/screens/ActivityScreen.tsx -> apps/mobile/src/core/capabilities/notifications/handlers.ts`

## Hyperedges (group relationships)
- **Cross-Repo Contract Change Governance** — github_issue_template_contract_change, github_pull_request_template, agents_contracts_and_events, packages_types_contracts_ts, agents_agent_guidelines [INFERRED 0.85]
- **Idempotent Job Result Handling Pattern** — agents_contracts_and_events_result_delivery, agents_api_design_internal_callback, agents_operations_and_reliability_job_lifecycle_dlq, agents_database_schema_processingjob [INFERRED 0.85]
- **Two-Repo Platform/AI Boundary Pattern** — agents_agent_guidelines_two_repo_boundary, agents_folder_structure_two_repo_scope_note, agents_contracts_and_events_queue_registry [INFERRED 0.85]
- **Two-Repo Boundary Pattern (serendeva-platform / serendeva-ai coupled via Redis+R2+contract)** — agents_repository_management_serendeva_platform_repo, agents_repository_management_serendeva_ai_repo, agents_system_architecture_ai_worker_service, claude_md_two_repo_boundary [INFERRED 0.85]
- **Séréndeva Platform Team Roster (Dimath, Chamath, Malan, Umaya, Dilma)** — agents_team_workload_dimath, agents_team_workload_chamath, agents_team_workload_malan, agents_team_workload_umaya, agents_team_workload_dilma [EXTRACTED 1.00]
- **SRS Authentication & Body-Profile Flow (user class + module + epic)** — serendeva_srs_3_fr_user_management_security_module, serendeva_srs_3_registered_user_consumer, serendeva_srs_3_epic1_user_profile_body_analysis [INFERRED 0.75]
- **Idempotent Job-Result Delivery Pipeline (QueueEvents + Signed HTTP Callback)** — docs_superpowers_plans_2026_07_31_wardrobe_module_jobresultservice, docs_superpowers_plans_2026_07_31_wardrobe_module_jobscontroller, docs_superpowers_plans_2026_07_31_wardrobe_module_queueeventslistener, docs_superpowers_plans_2026_07_31_wardrobe_module_garmentresulthandler, docs_superpowers_plans_2026_07_31_wardrobe_module_internalcallbackguard [EXTRACTED 1.00]
- **Email Verification + Password Reset Flow (Auth PR3)** — docs_superpowers_plans_2026_07_28_auth_verification_reset_verification_service_rewrite, docs_superpowers_plans_2026_07_28_auth_verification_reset_verify_email_endpoint, docs_superpowers_plans_2026_07_28_auth_verification_reset_resend_verification_endpoint, docs_superpowers_plans_2026_07_28_auth_verification_reset_forgot_password_endpoint, docs_superpowers_plans_2026_07_28_auth_verification_reset_reset_password_endpoint [EXTRACTED 1.00]

## Communities (419 total, 104 thin omitted)

### Community 0 - "AuthUser"
Cohesion: 0.07
Nodes (37): AuthUser, CurrentUser, Get, CalendarController, ApiOperation, ApiTags, Body, Controller (+29 more)

### Community 1 - "user.http.spec.ts"
Cohesion: 0.06
Nodes (28): JwtAuthGuard, Injectable, FakeJwtGuard, AvatarTryOnRequestDto, BODY_METRICS_SELECT, BodyMetricsRow, DeleteAccountDto, SetBodyDataConsentDto (+20 more)

### Community 2 - "devDependencies"
Cohesion: 0.06
Nodes (35): devDependencies, eslint, @nestjs/cli, @nestjs/testing, pino-pretty, prettier, @serendeva/config, socket.io-client (+27 more)

### Community 3 - "scripts"
Cohesion: 0.04
Nodes (45): @commitlint/cli, @commitlint/config-conventional, husky, lint-staged, description, devDependencies, @commitlint/cli, @commitlint/config-conventional (+37 more)

### Community 4 - "devDependencies"
Cohesion: 0.04
Nodes (45): dependencies, next, react, react-dom, @serendeva/api-client, @serendeva/types, @serendeva/utils, @tanstack/react-query (+37 more)

### Community 5 - "scripts"
Cohesion: 0.05
Nodes (41): dotenv, dependencies, pg, @prisma/adapter-pg, @prisma/client, description, devDependencies, dotenv (+33 more)

### Community 6 - "ActivityScreen.tsx"
Cohesion: 0.14
Nodes (23): ActivityRow(), ActivityRowProps, useStyles, ActivitySkeleton(), useStyles, useActiveJobs(), ActivityScreen(), useStyles (+15 more)

### Community 7 - "tasks"
Cohesion: 0.06
Nodes (37): ^build, DATABASE_URL, **/.env.*local, INTERNAL_SERVICE_SECRET, !.next/cache/**, R2_ACCESS_KEY_ID, R2_BUCKET_NAME, R2_ENDPOINT (+29 more)

### Community 8 - "api-client/package.json"
Cohesion: 0.06
Nodes (35): dependencies, @serendeva/types, description, devDependencies, eslint, prettier, react, @serendeva/config (+27 more)

### Community 9 - "config/package.json"
Cohesion: 0.07
Nodes (28): eslint-config-prettier, @eslint/js, eslint-plugin-react-hooks, globals, @next/eslint-plugin-next, dependencies, eslint-config-prettier, @eslint/js (+20 more)

### Community 10 - "auth.exceptions.ts"
Cohesion: 0.04
Nodes (45): isRecordNotFound(), DUMMY_PASSWORD_HASH, AuthModule, Module, EmailAlreadyRegisteredException, InvalidCredentialsException, InvalidGoogleTokenException, InvalidRefreshTokenException (+37 more)

### Community 11 - "contracts.ts"
Cohesion: 0.06
Nodes (50): buildContractSchemaDocument(), ContractSchemaDocument, JSON_SCHEMA_OPTIONS, main(), stringEnumSchema(), HAND_BUILT_ENUM_KEYS, AvatarGenerateData, avatarGenerateDataSchema (+42 more)

### Community 12 - "AuthService (register/login orchestration)"
Cohesion: 0.12
Nodes (27): AuthController, AuthEvent Prisma model (audit trail), AuthModule (NestJS), AuthService (register/login orchestration), EmailService port / LoggerEmailService, JwtStrategy (passport-jwt), Adopt nestjs-zod globally, drop hand-rolled ZodValidationPipe, PasswordService (Argon2id) (+19 more)

### Community 13 - "design-system/index.ts"
Cohesion: 0.05
Nodes (76): Badge(), BadgeProps, useStyles, BottomSheet(), BottomSheetProps, useStyles, ButtonProps, CardProps (+68 more)

### Community 14 - "types/package.json"
Cohesion: 0.06
Nodes (34): ajv, dependencies, zod, description, devDependencies, ajv, eslint, prettier (+26 more)

### Community 15 - "auth.controller.ts"
Cohesion: 0.11
Nodes (28): AuthController, RequestWithCookies, ApiBearerAuth, ApiOperation, ApiTags, Body, Controller, HttpCode (+20 more)

### Community 16 - "Avatar Module Implementation Plan"
Cohesion: 0.17
Nodes (11): Avatar Module Implementation Plan, Global Constraints, Task 1: Create branch + add `AVATAR_NOT_FOUND` error code to the registry doc, Task 2: `avatar.exceptions.ts`, Task 3: `AvatarResponseDto`, Task 4: `AvatarResultHandler` (`avatar:generate`), Task 5: `AvatarService`, Task 6: `AvatarController` + `AvatarModule` (+3 more)

### Community 17 - "compilerOptions"
Cohesion: 0.09
Nodes (21): compilerOptions, declaration, esModuleInterop, forceConsistentCasingInFileNames, incremental, isolatedModules, lib, module (+13 more)

### Community 18 - "user.ts"
Cohesion: 0.07
Nodes (33): AUTH_EVENT_TYPE, Role, valid, ACCOUNT_DELETION_GRACE_DAYS, AuthResponse, authResponseSchema, ChangePasswordInput, changePasswordSchema (+25 more)

### Community 19 - "ui/package.json"
Cohesion: 0.09
Nodes (21): description, devDependencies, eslint, prettier, @serendeva/config, typescript, eslint, prettier (+13 more)

### Community 20 - "utils/package.json"
Cohesion: 0.09
Nodes (21): description, devDependencies, eslint, prettier, @serendeva/config, typescript, eslint, prettier (+13 more)

### Community 21 - "enums.ts"
Cohesion: 0.07
Nodes (36): BodyDataConsentResponse, BodyMetricsResponse, SetBodyDataConsentInput, setBodyDataConsentSchema, UpsertBodyMetricsInput, upsertBodyMetricsSchema, DATA_EXPORT_DAILY_LIMIT, DATA_EXPORT_STATUS (+28 more)

### Community 22 - "dependencies"
Cohesion: 0.08
Nodes (25): dependencies, expo, expo-dev-client, @expo-google-fonts/playfair-display, expo-secure-store, lucide-react-native, @react-native-community/datetimepicker, react-native-web (+17 more)

### Community 23 - "ResetPasswordScreen.tsx"
Cohesion: 0.29
Nodes (11): useAuth(), useResetPassword(), useVerifyEmail(), Props, ResetPasswordScreen(), Props, VerifyEmailScreen(), leaveEmailLinkScreen() (+3 more)

### Community 24 - "CacheService"
Cohesion: 0.12
Nodes (11): CacheService, Injectable, HealthController, ApiExcludeController, Controller, Get, HealthModule, Module (+3 more)

### Community 25 - "idempotency.service.ts"
Cohesion: 0.24
Nodes (9): BeginResult, COMPLETE_IF_OWNER_SCRIPT, DELETE_IF_EQUALS_SCRIPT, IDEMPOTENCY_DONE_TTL_S, IDEMPOTENCY_IN_PROGRESS_TTL_S, IDEMPOTENCY_REDIS_TIMEOUT_MS, IDEMPOTENCY_RETRY_AFTER_S, RELEASE_IF_OWNER_SCRIPT (+1 more)

### Community 26 - "src/analytics.ts"
Cohesion: 0.12
Nodes (18): ANALYTICS_K_ANONYMITY_MIN, CATALOG_EVENT_SOURCE, CatalogEventSource, periodSchema, TrackCatalogEventInput, trackCatalogEventSchema, VendorAnalyticsQuery, vendorAnalyticsQuerySchema (+10 more)

### Community 27 - "compilerOptions"
Cohesion: 0.12
Nodes (16): compilerOptions, baseUrl, declaration, emitDecoratorMetadata, experimentalDecorators, lib, module, moduleResolution (+8 more)

### Community 28 - "Séréndeva API Design"
Cohesion: 0.11
Nodes (27): Séréndeva Agent Guidelines, Two-Repo Boundary Rule, Séréndeva API Design, Internal Job Callback Endpoint (§10a), Séréndeva Code Standards, nestjs-zod Single Source of Validation Truth, Séréndeva Contracts, Events & Naming Registry, Séréndeva Data Lifecycle & Privacy Pipeline (+19 more)

### Community 29 - "Séréndeva Platform Code Architecture (8/10 rating, Phase 0 snapshot)"
Cohesion: 0.11
Nodes (19): Biometric Data Isolation (SRS NFR-14, k-anonymity floor k=20), Compliance Considerations (GDPR, CCPA, PDPA), Data Classification (Critical/Sensitive/Internal/Public), Encryption (TLS 1.3, disk-level DB, R2, AES-256-GCM field encryption), Shared Packages (@serendeva/types, utils, config, database, api-client, ui), apps/mobile README — React Native CLI bootstrap guide (stale, pre-Expo-prebuild), Web components planned layout (ui/, layout/, catalog/, analytics/), The Mobile App — Expo SDK 53 (placeholder screens) (+11 more)

### Community 30 - "PrismaService"
Cohesion: 0.04
Nodes (46): AppModule, Module, CacheModule, Global, Module, createThrottleRedis(), PrismaModule, Global (+38 more)

### Community 31 - "config.module.ts"
Cohesion: 0.14
Nodes (11): appConfig, ConfigModule, Module, databaseConfig, googleConfig, pushConfig, redisConfig, sentryConfig (+3 more)

### Community 32 - "compilerOptions"
Cohesion: 0.12
Nodes (16): compilerOptions, baseUrl, module, moduleResolution, outDir, types, exclude, extends (+8 more)

### Community 33 - "devDependencies"
Cohesion: 0.11
Nodes (19): devDependencies, eslint, eslint-config-expo, jest, jest-expo, @testing-library/react-native, @types/jest, @types/react (+11 more)

### Community 34 - "Outfit"
Cohesion: 0.14
Nodes (11): OutfitPickRowProps, DailyAnswer, LOOKUP_PAGE_SIZE, isOutfitList(), DailySuggestions, Outfit, OutfitPiece, SavedOutfitsPage (+3 more)

### Community 35 - "mobile/tsconfig.json"
Cohesion: 0.13
Nodes (14): compilerOptions, strict, types, exclude, extends, include, expo, **/node_modules (+6 more)

### Community 36 - "StorageService (R2 upload pipeline)"
Cohesion: 0.15
Nodes (15): Fail loud on missing R2 config at boot, image-sanitizer.ts (validateUpload/sanitizeImage), S3_CLIENT DI token, FileTooLargeException / InvalidFileTypeException, StorageService (R2 upload pipeline), Garment/job quota limits (500 garments, 5 active jobs, OPERATIONS_AND_RELIABILITY.md §5), GarmentResultHandler (implements garment:process results), InternalCallbackGuard (HMAC signature verify) (+7 more)

### Community 37 - "compilerOptions"
Cohesion: 0.13
Nodes (14): compilerOptions, declaration, jsx, lib, module, moduleResolution, noEmit, display (+6 more)

### Community 38 - "redis-throttler.storage.ts"
Cohesion: 0.14
Nodes (13): RedisThrottlerStorage, seconds(), THROTTLE_COOLDOWN_MS, THROTTLE_REDIS_TIMEOUT_MS, THROTTLE_SCRIPT, ThrottleRedis, throttleRedisKey(), ThrottlerStorageRecord (+5 more)

### Community 39 - "BodyMeasurements"
Cohesion: 0.31
Nodes (4): BodyScanRepositoryImpl, BodyMeasurements, BodyScanRepository, ProcessBodyScanUseCase

### Community 40 - "TryOnRepositoryImpl.ts"
Cohesion: 0.16
Nodes (10): TryOnAnswer, TryOnRemoteDataSource, isQueued(), TryOnRepositoryImpl, TryOnOutcome, TryOnProgress, TryOnResult, TryOnRepository (+2 more)

### Community 41 - "web/tsconfig.json"
Cohesion: 0.14
Nodes (13): compilerOptions, baseUrl, paths, plugins, exclude, extends, include, node_modules (+5 more)

### Community 42 - "base.js"
Cohesion: 0.14
Nodes (10): globals, prettier, tseslint, base, globals, nextPlugin, react, base (+2 more)

### Community 43 - "serendeva-platform repository (TypeScript Turborepo)"
Cohesion: 0.25
Nodes (9): Branch Protection Rules, Branching Strategy (trunk-friendly GitFlow-lite), CI/CD Workflows (per repo), CODEOWNERS auto-request reviewers, Issues & Project Management (SEV-NNN key), serendeva-ai repository (Python worker + FIM), serendeva-platform repository (TypeScript Turborepo), Conventions Quick Reference (naming, commits, branches) (+1 more)

### Community 44 - "Deployment Architecture (Droplet A App / Droplet B AI)"
Cohesion: 0.17
Nodes (13): Deployment Architecture (Droplet A App / Droplet B AI), PostgreSQL (self-hosted, via Prisma), Why self-hosted PostgreSQL (Neon cold-starts dropped), Infrastructure & Cost Projection (Stage 1 ~$48/mo dev, Stage 2 ~$479-719/mo), Changelog: DB switched from Neon to self-hosted PostgreSQL, Root Commands (pnpm dev/build/lint/test/db:*), docker-compose.prod.yml: api service (docker/api.Dockerfile), docker-compose.prod.yml: nginx service (reverse proxy, ports 80/443) (+5 more)

### Community 45 - "EventForm.tsx"
Cohesion: 0.16
Nodes (24): EventForm(), EventFormProps, OCCASIONS, useStyles, useCalendarEvent(), useDeleteEvent(), useSaveEvent(), AddEvent() (+16 more)

### Community 46 - "describeApiError"
Cohesion: 0.13
Nodes (29): describeApiError(), SWATCH_COLOURS, SwatchColour, StyleStep(), StyleStepForm(), StyleStepFormProps, StyleStepProps, useStyles (+21 more)

### Community 47 - "Decision: Adopt Expo Prebuild over Bare RN CLI"
Cohesion: 0.18
Nodes (13): Migration Checklist (Docs/Config/Verify), Expo SDK 57 / RN 0.86.0 (verified ground-truth versions), Locked Decisions: Expo prebuild foundation, New Arch, Expo Modules API, React Navigation, in-app design-system, jest, app.config.ts env, Mobile Migration Work Log: Bare RN CLI to Expo Prebuild, Bare React Native CLI, Decision: Adopt Expo Prebuild over Bare RN CLI, Expo Modules API (Swift/Kotlin, New Arch), Expo Prebuild (Continuous Native Generation) (+5 more)

### Community 48 - "compilerOptions"
Cohesion: 0.15
Nodes (12): compilerOptions, lib, module, moduleResolution, outDir, rootDir, extends, include (+4 more)

### Community 49 - "outfit.ts"
Cohesion: 0.14
Nodes (20): CalendarEvent, GarmentCategory, GarmentStatus, Occasion, OutfitSource, GarmentResponse, CreateOutfitInput, createOutfitSchema (+12 more)

### Community 50 - "Séréndeva — AI-Powered Digital Wardrobe & Fashion Intelligence Platform"
Cohesion: 0.13
Nodes (16): Brand Partner role (Web Portal), Fashion AI Model (hybrid CF + content-based + context-aware), Occasion Paralysis problem, Revenue Model (commissions, FIM API licensing, subscriptions), Séréndeva — AI-Powered Digital Wardrobe & Fashion Intelligence Platform, Size Uncertainty problem (30-40% return rate), Stage 2 — B2B Fashion Intelligence Platform, System Admin role (Web Portal) (+8 more)

### Community 51 - "AvatarTryOnResultHandler"
Cohesion: 0.14
Nodes (9): AvatarTryOnResultHandler, REQUESTED_SCHEMA, Injectable, JOB, makeTx(), payload(), folder, keysInsideTryOnFolder() (+1 more)

### Community 52 - "native/index.ts"
Cohesion: 0.36
Nodes (6): CameraBridge, GlassBridge, HapticsBridge, PaymentsBridge, NativeBridgeResult, NativeModule

### Community 53 - "Séréndeva Security Architecture (root doc)"
Cohesion: 0.16
Nodes (15): Job Payload Contract Envelope (§3), BullMQ Queue & Job Registry (§2), R2 Object Key Scheme (§6), Idempotent Result Delivery State Machine (§4), The Photo Rule (§1), Retention Table (§3), Upload Ingestion Pipeline (§2), Avatar Model (+7 more)

### Community 54 - "Stage 1 — Personal Closet Digitization (MVP)"
Cohesion: 0.15
Nodes (14): 3D Generation from 2D Photos challenge, Real-Time AR Performance challenge (60 FPS, JSI native modules), Size Accuracy Problem (measurement + garment-fit simulation), Stage 1 — Personal Closet Digitization (MVP), Module Architecture (NestJS, Domain-Driven Design), Chamath — Leads serendeva-ai + iOS AR, Dependency order rationale (auth + storage block everything else), Dimath — Repo lead, core backend, cross-repo contract, Android AR (+6 more)

### Community 55 - "outfit-wear.service.ts"
Cohesion: 0.12
Nodes (14): isForeignKeyViolation(), isSerializationFailure(), isUniqueViolation(), ENTRY_SELECT, EntryRow, OutfitWearService, toEntry(), Injectable (+6 more)

### Community 56 - "data-export.service.ts"
Cohesion: 0.18
Nodes (11): DATA_EXPORT_FAILURE, DATA_EXPORT_STALE_MS, ExportRow, SELECT, ExportAlreadyRunningException, ExportNotFoundException, ExportQuotaExceededException, FakeJwtGuard (+3 more)

### Community 57 - "RootNavigator.tsx"
Cohesion: 0.07
Nodes (33): styles, ThemedStatusBar(), BootSplash(), useStyles, RootNavigator(), RootStackParamList, Stack, FONTS (+25 more)

### Community 58 - "compilerOptions"
Cohesion: 0.18
Nodes (10): compilerOptions, allowJs, jsx, module, moduleResolution, plugins, display, extends (+2 more)

### Community 59 - "exclude"
Cohesion: 0.18
Nodes (10): ./packages/config/typescript/base.json, .turbo, compilerOptions, noEmit, exclude, extends, dist, .expo (+2 more)

### Community 60 - "AvatarController"
Cohesion: 0.10
Nodes (19): ApiConsumes, AvatarController, ApiAcceptedResponse, ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags, Body (+11 more)

### Community 61 - "QueueService"
Cohesion: 0.08
Nodes (15): QueueService, Injectable, makeService(), queueInstances, setup(), AvatarService, Injectable, PLATFORM_SCHEDULES (+7 more)

### Community 62 - "AI Worker Service — Python FastAPI (serendeva-ai, separate droplet)"
Cohesion: 0.13
Nodes (16): Fashion Intelligence Model (FIM), Cross-Host Worker Communication (two droplets, HMAC callback signature), Infrastructure Security (network, firewall, SSH), AI Worker Service — Python FastAPI (serendeva-ai, separate droplet), API Gateway — NestJS (TypeScript), How the worker reports back (QueueEvents primary, signed webhook fallback), Garment Upload Flow (data flow diagram), Modular Monolith + one detached AI worker topology (+8 more)

### Community 63 - "Phase 1 — Core consumer backend (in progress)"
Cohesion: 0.20
Nodes (10): Account-Flow Tokens & Brute-Force Defense (reset/verify tokens, throttling), API Security Middleware Pipeline (helmet, CORS, ValidationPipe), Input Validation (Zod + class-validator, magic-byte sniffing, sharp re-encode), JWT Token Strategy (access 15m / refresh 7d, rotation + family reuse detection), OAuth 2.0 Google Sign-In (server-side verifyIdToken, OAuthAccount link), Rate Limiting (auth 5/min, upload 10/min, read 100/min, AI 20/min, B2B 1000/min), Auth module status (register/login/refresh/verify/reset — done, e2e-verified), Phase 1 — Core consumer backend (in progress) (+2 more)

### Community 64 - "PushTokenService"
Cohesion: 0.16
Nodes (8): describe(), PushTokenController, ApiBearerAuth, ApiTags, Controller, UseGuards, PushTokenService, Injectable

### Community 65 - "compilerOptions"
Cohesion: 0.20
Nodes (9): compilerOptions, module, moduleResolution, outDir, rootDir, extends, include, @serendeva/config/typescript/base.json (+1 more)

### Community 66 - "compilerOptions"
Cohesion: 0.20
Nodes (9): compilerOptions, module, moduleResolution, outDir, rootDir, extends, include, @serendeva/config/typescript/base.json (+1 more)

### Community 67 - "compilerOptions"
Cohesion: 0.20
Nodes (9): compilerOptions, module, moduleResolution, outDir, rootDir, extends, include, @serendeva/config/typescript/base.json (+1 more)

### Community 68 - "compilerOptions"
Cohesion: 0.20
Nodes (9): compilerOptions, module, moduleResolution, outDir, rootDir, extends, include, @serendeva/config/typescript/base.json (+1 more)

### Community 69 - "Button"
Cohesion: 0.05
Nodes (70): day(), Tab, TAB_ITEMS, TabNavigator(), TabParamList, Button(), useStyles, Card() (+62 more)

### Community 70 - "CalendarRemoteDataSource"
Cohesion: 0.13
Nodes (4): CalendarRemoteDataSource, eventBody(), CalendarRepositoryImpl, toEvent()

### Community 71 - "dependencies"
Cohesion: 0.06
Nodes (33): dependencies, argon2, @aws-sdk/client-s3, @aws-sdk/s3-request-presigner, class-transformer, file-type, helmet, @nestjs/passport (+25 more)

### Community 72 - "Cross-Repo Contract JSON Schema Pipeline — Design"
Cohesion: 0.17
Nodes (11): Architecture, `contract-check` (ci.yml), Contracts.ts gap-fill (prerequisite), Cross-Repo Contract JSON Schema Pipeline — Design, Error handling, `generate-contract-schema.ts`, Goal, Non-goals (+3 more)

### Community 73 - "Avatar Module — Design"
Cohesion: 0.20
Nodes (9): Architecture, Avatar create/read/delete, Avatar Module — Design, `AvatarResultHandler` (`avatar:generate`), Cross-team dependency note, Error handling, Goal, Non-goals (+1 more)

### Community 74 - "exclude"
Cohesion: 0.22
Nodes (8): exclude, extends, dist, node_modules, **/*.spec.ts, test, ./tsconfig.json, vitest.config.ts

### Community 75 - "scripts"
Cohesion: 0.18
Nodes (11): scripts, android, bundle:check, dev, go, ios, lint, prebuild (+3 more)

### Community 76 - "onboarding.test.tsx"
Cohesion: 0.17
Nodes (20): FirstRunCheck(), FirstRunCheckProps, isOnMain(), OnboardingGate(), OnboardingScreen(), loadOnboardingSeen(), markOnboardingSeen(), onboardingKey() (+12 more)

### Community 77 - "GarmentDetailScreen.tsx"
Cohesion: 0.06
Nodes (81): isApiError(), linking, LookPicker(), LookPickerProps, useStyles, WARDROBE_PAGE_SIZE, wardrobeApi, AddingNow() (+73 more)

### Community 78 - "use-wardrobe.ts"
Cohesion: 0.09
Nodes (8): ApiClient, ApiClientError, ApiClientOptions, appendGarmentFields(), buildQuery(), createApiClient(), RequestBody, queryKeys

### Community 79 - "database/src/index.ts"
Cohesion: 0.04
Nodes (32): JobResultHandler, DOMAIN_EVENT_BY_JOB_TYPE, HandleOutcome, JobResultService, Injectable, QueueModule, Global, Module (+24 more)

### Community 80 - "google-calendar.client.ts"
Cohesion: 0.14
Nodes (15): CalendarConfig, CalendarModule, Module, eventsResponseSchema, eventTimeSchema, FetchFn, GOOGLE_CALENDAR_FETCH, RawEvent (+7 more)

### Community 81 - "ProfileScreen.tsx"
Cohesion: 0.10
Nodes (28): AppearanceState, INITIAL, isPreference(), loadAppearance(), setAppearance(), useAppearanceStore, AppearancePreference, useSavedOutfitCount() (+20 more)

### Community 82 - "schedule.controller.ts"
Cohesion: 0.08
Nodes (21): CreateScheduleEntryDto, ListScheduleQueryDto, ScheduleEntryResponseDto, ScheduleController, ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation (+13 more)

### Community 83 - "mobile/package.json"
Cohesion: 0.29
Nodes (6): engines, node, main, name, private, version

### Community 84 - "idempotency.fingerprint.ts"
Cohesion: 0.23
Nodes (11): canonicalJson(), collectUploadedFiles(), fingerprintRequest(), isUpload(), parseIdempotencyKey(), sha256(), toUploaded(), UploadedFile (+3 more)

### Community 85 - "Mobile completion D: plan outfits, activity, wardrobe depth, insights, measure from photos"
Cohesion: 0.04
Nodes (47): 0. How the batches stack, 1. Facts from the repo that shape the plan, 2. Gaps audit (mechanical: every `### \`METHOD /path\`` in `docs/API_REFERENCE.md` searched for in `apps/mobile/src`; manually corrected where the search was naive), 3. Open decisions for the owner (not settleable from the repo), 4. Verification (what can and cannot be claimed), Batch 1: `plan-event` — plan an outfit for an event from the Calendar, Batch 2: `activity` — what we're working on, from `GET /jobs`, Batch 3a: `wardrobe-edit` — edit a garment (+39 more)

### Community 86 - "http.ts"
Cohesion: 0.11
Nodes (25): setApiAuthHandlers(), resetAuthForTests(), mockUseFonts, bodyOf(), call(), FetchMock, headersOf(), mockFetch() (+17 more)

### Community 87 - "nest-cli.json"
Cohesion: 0.33
Nodes (5): collection, compilerOptions, deleteOutDir, $schema, sourceRoot

### Community 88 - "Global Constraints"
Cohesion: 0.22
Nodes (8): Cross-Repo Contract JSON Schema Pipeline Implementation Plan, Global Constraints, Task 1: Fill the 3 missing contract schemas + stand up `packages/types`' test infra, Task 2: Generator script — `buildContractSchemaDocument()` + CLI, Task 3: Generator unit test — meta-schema validation, Task 4: Commit the generated artifact + wire `contract-check` into `ci.yml`, Task 5: `publish-contracts.yml` — tag-triggered Release asset upload, Task 6: Full-suite verification + `PROGRESS.md`

### Community 89 - "Three-Layer Modular Mobile Architecture"
Cohesion: 0.40
Nodes (5): Feature Ownership / CODEOWNERS Mapping, The Dependency Rule, Simple/Complex/Native-Boundary Feature Classification, Native Boundary Port/Adapter Pattern, Three-Layer Modular Mobile Architecture

### Community 91 - "metro.config.js"
Cohesion: 0.33
Nodes (5): config, { getDefaultConfig }, path, threeModule, workspaceRoot

### Community 92 - "data-isolation.e2e-spec.ts"
Cohesion: 0.08
Nodes (21): CANARIES, GOOGLE_ENC, METRICS, Recorded, Case, Json, Seed, Method (+13 more)

### Community 93 - "app/layout.tsx"
Cohesion: 0.33
Nodes (4): inter, metadata, playfair, Providers()

### Community 95 - "exclude"
Cohesion: 0.25
Nodes (7): exclude, extends, dist, node_modules, **/*.spec.ts, ./tsconfig.json, vitest.config.ts

### Community 96 - "EditProfileScreen.tsx"
Cohesion: 0.16
Nodes (17): SKIN_TONES, SkinTone, SkinToneSwatches(), SkinToneSwatchesProps, useStyles, useAccount(), EditForm(), EditFormProps (+9 more)

### Community 97 - "AGENTS.md"
Cohesion: 0.22
Nodes (7): Authoritative Documentation, Commands, Conventions Quick Reference, Current State, graphify, Non-Obvious Rules (frequently violated), The Two-Repo Boundary (most important architectural fact)

### Community 98 - "OnboardingScreen.tsx"
Cohesion: 0.12
Nodes (22): AvatarStep(), AvatarStepProps, useStyles, DoneStep(), DoneStepProps, useStyles, FirstPieceStep(), FirstPieceStepProps (+14 more)

### Community 99 - "Dilma — per-person workload (design system + admin module)"
Cohesion: 0.50
Nodes (4): Dilma — Frontend design lead + admin module (backend), Umaya — Backend (user/notification/outfit) + web auth + mockups, Dilma — per-person workload (design system + admin module), Umaya — per-person workload (user/notification/outfit)

### Community 101 - "google-calendar.client.spec.ts"
Cohesion: 0.22
Nodes (5): GOOGLE_CALENDAR_SCOPE, GoogleAuthorizationError, GoogleCalendarUnavailableError, CONFIG, RANGE

### Community 102 - "backend.ts"
Cohesion: 0.09
Nodes (33): calendarEvent(), Failure, compareBy(), listGarments(), patchGarment(), queryObject(), SEED_SEASONS, localTime() (+25 more)

### Community 103 - "schedule.service.ts"
Cohesion: 0.05
Nodes (35): CalendarService, GOOGLE_EVENT_EDITABLE_FIELDS, isRecordNotFound(), toDate(), Injectable, CalendarEventOutfitResponseDto, EVENT_OUTFIT_SELECT, EventOutfitRow (+27 more)

### Community 104 - "renderSignedInApp"
Cohesion: 0.05
Nodes (33): App(), resetAppearanceForTests(), renderSignedInApp(), TEST_USER, FakeBackend, READY_AVATAR, savedMetrics(), seedOutfits() (+25 more)

### Community 105 - "mobile/app.config.ts"
Cohesion: 0.40
Nodes (4): AppEnv, config, envConfig, LINK_PATHS

### Community 106 - "wardrobe.test.tsx"
Cohesion: 0.11
Nodes (23): useLook(), ready(), seedGarments(), localFiles(), cameraPermission(), fakeManipulator, pickerCancels(), pickerReturns() (+15 more)

### Community 107 - "Standardized Response Format (§6)"
Cohesion: 1.00
Nodes (3): Standardized Response Format (§6), Standard Response Envelope (§12a), Standardized API Response (§5.3)

### Community 108 - "Why TanStack Query/Table (server-state standard, headless tables)"
Cohesion: 0.67
Nodes (3): Mobile Stack (React Native New Arch, Expo SDK 57 prebuild, Tamagui, Zustand, TanStack Query), B2B Web Stack (Next.js 15 App Router, CSS Modules, TanStack Query/Table), Why TanStack Query/Table (server-state standard, headless tables)

### Community 109 - "garment.ts"
Cohesion: 0.11
Nodes (22): ANALYSIS_FORGOTTEN_LIMIT, ANALYSIS_MOST_WORN_LIMIT, ANALYSIS_UNWORN_DAYS, count, CreateGarmentInput, createGarmentSchema, GARMENT_SEARCH_MAX_LENGTH, GARMENT_SORT_KEYS (+14 more)

### Community 110 - "Registered User (The Consumer) — primary user class"
Cohesion: 0.12
Nodes (17): Consumer role (Mobile App), Permission Matrix (body metrics never readable by any role), RBAC Role Hierarchy (SUPER_ADMIN > ADMIN > VENDOR_ADMIN/VENDOR_MEMBER, CONSUMER), Epic 1: User Profile & Body Analysis (Stories 1.1-1.4), Epic 2: Digital Wardrobe Management (Stories 2.1-2.4), Epic 4: Outfit Recommendation & Planning (Stories 4.1-4.3), Epic 5: AR/VR Visualization (Stories 5.1-5.3), FR Module 6.7: AR/VR Visualization (FR-35..FR-38) (+9 more)

### Community 111 - "hasErrorCode"
Cohesion: 0.08
Nodes (29): ConcurrentRequestsException, hasErrorCode, JobAlreadyActiveException, JobQueueLimitException, JOB_ENDED_EVENT, JobEndedEvent, TRY_ON_CLAIM_ATTEMPTS, TRY_ON_CLAIM_BACKOFF_MS (+21 more)

### Community 112 - "IdempotencyService"
Cohesion: 0.29
Nodes (7): describe(), idempotencyRedisKey(), IdempotencyService, ownerNeedle(), parseStored(), Injectable, withTimeout()

### Community 113 - "main.ts"
Cohesion: 0.23
Nodes (8): buildCorsOptions(), Controller, Get, Req, WhoAmIController, configureProxyTrust(), parseTrustProxyHops(), bootstrap()

### Community 114 - "api/client.ts"
Cohesion: 0.08
Nodes (32): api, ApiAuthHandlers, authHandlers, buildUrl(), CLIENT_ERROR_CODES, InternalRequest, Page, parse() (+24 more)

### Community 115 - "BodyScanCameraScreen.tsx"
Cohesion: 0.16
Nodes (18): describePhotoError(), discardLocalFile(), ensureCameraPermission(), PHOTO_ERROR_MESSAGES, PhotoError, PhotoErrorReason, PhotoSource, pickPhoto() (+10 more)

### Community 116 - "outfit.controller.ts"
Cohesion: 0.10
Nodes (25): getTraceId(), CreateOutfitDto, DailySuggestionsQueryDto, OutfitListQueryDto, WearOutfitDto, OutfitController, ApiAcceptedResponse, ApiBearerAuth (+17 more)

### Community 118 - "vendor.ts"
Cohesion: 0.11
Nodes (22): item, CatalogItemResponse, catalogItemResponseSchema, CreateCatalogItemInput, createCatalogItemSchema, currencySchema, httpsUrlSchema, ListCatalogQuery (+14 more)

### Community 120 - "try-on-input.ts"
Cohesion: 0.18
Nodes (15): ASSET_UPDATED_AT, GARMENT_PROCESSED_AT, garmentItem(), source(), Asset3D, buildTryOnInput(), canonicalJson(), ContractItem (+7 more)

### Community 121 - "StorageService"
Cohesion: 0.06
Nodes (31): OrphanSweepMode, parseOrphanSweepMode(), platformConfig, assertUsablePrefix(), StorageService, Inject, Injectable, makeMulterFile() (+23 more)

### Community 122 - "DataExportAssembler"
Cohesion: 0.19
Nodes (7): DataExportAssembler, iso(), isoOrNull(), pick(), Injectable, DataExportModule, Module

### Community 123 - "Dev-only local stack vs production Upstash Redis + Droplet A Postgres"
Cohesion: 0.67
Nodes (3): Dev-only local stack vs production Upstash Redis + Droplet A Postgres, Postgres Service (docker-compose), Redis Service (docker-compose)

### Community 134 - "Avatar Try-On Contract Design"
Cohesion: 0.29
Nodes (6): Avatar Try-On Contract Design, Cache Shape, Decisions, Preconditions For The Future Endpoint, Scope, Verification

### Community 135 - "data-export.e2e-spec.ts"
Cohesion: 0.14
Nodes (6): Injectable, UserExportHandler, Account, FakeBucket, newAccount(), WAIT

### Community 136 - "UserController"
Cohesion: 0.12
Nodes (17): ApiBearerAuth, ApiOperation, ApiTags, Body, Controller, Delete, Get, HttpCode (+9 more)

### Community 137 - "useBodyDataConsent.ts"
Cohesion: 0.14
Nodes (13): ConsentRepositoryImpl, Account, hasBodyDataConsent(), ConsentRepository, GrantBodyDataConsentUseCase, WithdrawBodyDataConsentUseCase, accountKey, grantConsent (+5 more)

### Community 140 - "queue.service.ts"
Cohesion: 0.11
Nodes (12): QueueJobSnapshot, bullPrefixOption(), toBullConnection(), LISTENED_QUEUES, QueueEventsListener, Injectable, Handler, handlers (+4 more)

### Community 141 - "outfit-recommend.e2e-spec.ts"
Cohesion: 0.09
Nodes (13): allowedSocketOrigins(), buildSocketServerOptions(), SocketIoAdapter, STALE_RUN_MS, Client, SuggestedOutfit, User, Client (+5 more)

### Community 142 - "CalendarEvent.ts"
Cohesion: 0.14
Nodes (15): toPlanned(), CalendarEvent, EventDraft, EventRange, GoogleConnection, GoogleSyncOutcome, PlannedOutfit, PlanRequest (+7 more)

### Community 143 - "BodyMetricsService"
Cohesion: 0.12
Nodes (15): BodyMetricsController, ApiBearerAuth, ApiOperation, ApiTags, Body, Controller, Delete, Get (+7 more)

### Community 144 - "sentry-scrub.ts"
Cohesion: 0.19
Nodes (22): ALLOWED_BREADCRUMB_DATA, ALLOWED_HEADERS, ALLOWED_TAGS, isRecord(), isSensitiveKey(), KEY_VALUE, METRIC_KEYS, PASSTHROUGH_FIELDS (+14 more)

### Community 147 - "useCalendar.ts"
Cohesion: 0.18
Nodes (24): DayStrip(), describeDay(), useStyles, removeIfThere(), repository, scheduleKey, scheduleRange(), useRemovePlan() (+16 more)

### Community 149 - "Avatar"
Cohesion: 0.12
Nodes (9): AvatarModelCache, AvatarRemoteDataSource, filePart(), AvatarRepositoryImpl, Avatar, BodyPhoto, BodyPhotos, AvatarRepository (+1 more)

### Community 150 - "BodyMetrics"
Cohesion: 0.14
Nodes (11): BodyMetricsRemoteDataSource, BodyMetricsRepositoryImpl, BodyMetrics, BodyMetricsRepository, MeasurementsEditorProps, MeasurementsReadOnlyProps, MeasurementsSummaryProps, metricsKey (+3 more)

### Community 151 - "OutfitRepositoryImpl"
Cohesion: 0.15
Nodes (5): OutfitRemoteDataSource, OutfitRepositoryImpl, toOutfit(), useSaveLook(), useSaveOutfit()

### Community 152 - "auth/index.ts"
Cohesion: 0.08
Nodes (45): AuthNavigator(), AuthStackParamList, Stack, authApi, TokenPair, AuthForm(), useStyles, AuthLink() (+37 more)

### Community 153 - "sentry.config.ts"
Cohesion: 0.23
Nodes (10): Env, nonEmpty(), parseSampleRate(), parseSentryEnv(), SentrySettings, initSentry(), buildSentryOptions(), SESSION_INTEGRATIONS (+2 more)

### Community 154 - "jest.setup.ts"
Cohesion: 0.08
Nodes (9): FakeSocket, MockDirectory, MockFile, mockFiles, MockHandler, mockPushResponseListeners, mockSecureItems, mockSockets (+1 more)

### Community 157 - "verification.service.ts"
Cohesion: 0.07
Nodes (13): InvalidPasswordResetTokenException, InvalidVerificationTokenException, EMAIL_SERVICE, EmailService, LoggerEmailService, Injectable, generateToken(), hashToken() (+5 more)

### Community 158 - "RealtimeGateway"
Cohesion: 0.08
Nodes (22): USER_DEACTIVATED_EVENT, UserDeactivatedEvent, AccessClaims, RealtimeAuthService, RealtimeIdentity, RealtimeUnauthorizedException, Injectable, AuthenticatedSocketData (+14 more)

### Community 160 - "sentry-pipeline.spec.ts"
Cohesion: 0.18
Nodes (9): BoomController, envelopes, rawEvents, SENTINELS, Body, Controller, Post, Query (+1 more)

### Community 164 - "activity.test.tsx"
Cohesion: 0.15
Nodes (21): useRefreshHistoryWhenJobsEnd(), ago(), endedJob(), jobRow(), JobsWorld, newestFirst(), routeJobs(), seedJobs() (+13 more)

### Community 165 - "calendar.ts"
Cohesion: 0.06
Nodes (32): ApiError, ErrorResponse, PaginationMeta, PaginationQuery, paginationQuerySchema, SuccessResponse, CALENDAR_EVENT_SOURCE, CalendarConnectionStatus (+24 more)

### Community 166 - "WardrobeScreen.tsx"
Cohesion: 0.10
Nodes (37): FilterSheet(), FilterSheetProps, useStyles, SortSheet(), SortSheetProps, useStyles, OPTIONS, useStyles (+29 more)

### Community 167 - "jobs.service.ts"
Cohesion: 0.06
Nodes (28): JobNotFoundException, JobStatusController, ApiBearerAuth, ApiTags, Controller, UseGuards, JobRow, JobViewService (+20 more)

### Community 168 - "push.test.tsx"
Cohesion: 0.10
Nodes (23): acceptConnection(), dropConnection(), FakeSocket, handshakeToken(), lastSocket(), serverEmits(), sockets(), garmentDone (+15 more)

### Community 170 - "queryClient.ts"
Cohesion: 0.18
Nodes (12): Register, routeConsentRefusal(), @tanstack/react-query, ConsentResumeTarget, navigationRef, openEdit(), openLinen(), patches() (+4 more)

### Community 171 - "route-inventory.e2e-spec.ts"
Cohesion: 0.13
Nodes (12): ROLES_KEY, RolesGuard, Injectable, asArray(), DEFAULT_THROTTLE_OK, DiscoveredRoute, discoverRoutes(), Guard (+4 more)

### Community 173 - "3. Users (profile, consent, body metrics)"
Cohesion: 0.17
Nodes (12): 3. Users (profile, consent, body metrics), `DELETE /users/me` 🔒, `DELETE /users/me/body-metrics` 🔒, `GET /users/me` 🔒, `GET /users/me/body-metrics` 🔒, `GET /users/me/data-export` 🔒, `GET /users/me/preferences` 🔒, `PATCH /users/me` 🔒 (+4 more)

### Community 174 - "AssetsSweepOrphansHandler"
Cohesion: 0.24
Nodes (6): ago(), AssetsSweepOrphansHandler, timedOutEnvelope(), Injectable, verdictOf(), SweepScope

### Community 178 - "AvatarViewer.tsx"
Cohesion: 0.17
Nodes (14): AvatarModel(), AvatarRotation, AvatarScene(), AvatarSceneProps, AvatarViewer(), AvatarViewerProps, SceneBoundary, useStyles (+6 more)

### Community 179 - "google-calendar-sync.service.ts"
Cohesion: 0.09
Nodes (18): CalendarSyncFailedException, CalendarSyncNotConfiguredException, CallbackReason, differs(), SyncedFields, GoogleCalendarEvent, GoogleEventListing, GoogleTokenSet (+10 more)

### Community 180 - "all-exceptions.filter.ts"
Cohesion: 0.12
Nodes (12): ERROR_CODES, ErrorCode, AllExceptionsFilter, safeMessage(), stackForLog(), ZodIssueLike, FakeRes, sentry (+4 more)

### Community 181 - "auth.store.ts"
Cohesion: 0.21
Nodes (16): clearStoredPushToken(), restorePushRegistration(), unregisterPushToken(), secureStorage, AuthState, bootstrapSession(), clearSession(), completeAccountDeletion() (+8 more)

### Community 182 - "NotificationBanner.tsx"
Cohesion: 0.14
Nodes (22): NotificationTarget, openRoute(), routeForAction(), clearNotifications(), dismiss(), InAppNotification, NotificationQueue, notify() (+14 more)

### Community 183 - "MeasurementsEditor.tsx"
Cohesion: 0.10
Nodes (33): fieldLabel(), METRIC_FIELDS, MetricField, MetricKey, summarize(), EMPTY_DRAFT, MetricErrors, MetricsDraft (+25 more)

### Community 184 - "recommendation.constants.ts"
Cohesion: 0.10
Nodes (19): OutfitModule, Module, Job, SuggestedItem, DAILY_ENTITY_ID, MAX_RESULTS, MIN_OUTFIT_ITEMS, RECENT_OUTFIT_DAYS (+11 more)

### Community 186 - "assets-sweep-orphans.handler.ts"
Cohesion: 0.05
Nodes (42): dataExportObjectKey(), JobVerdict, SweepOrphansResult, daysBefore(), deleteInBatches(), JobsPruneHandler, JobsPruneResult, Injectable (+34 more)

### Community 187 - "realtime.ts"
Cohesion: 0.18
Nodes (15): WS_EVENTS, WsEvent, isRealtimeEventPayload(), WS_AUTH_REFUSED_CODE, WS_CONNECTION_EVENTS, WS_PAYLOAD_SCHEMAS, WsEventPayloads, WsJobFailed (+7 more)

### Community 190 - "Idempotent"
Cohesion: 0.29
Nodes (9): Idempotent(), handler, OpenController, ThingsController, Body, Controller, HttpCode, Post (+1 more)

### Community 191 - "preferences.ts"
Cohesion: 0.17
Nodes (15): GARMENT_STYLE, GarmentStyle, dislikedColorSchema, dislikedColorsSchema, MAX_DISLIKED_COLORS, MAX_PREFERRED_STYLES, parsePreferenceValues(), parseStoredPreferences() (+7 more)

### Community 192 - "wordmark.tsx"
Cohesion: 0.20
Nodes (6): dynamic, dynamic, AuthForm(), ButtonLink(), Wordmark(), WordmarkProps

### Community 193 - "retry.ts"
Cohesion: 0.21
Nodes (13): NotificationRoute, ActivityRetry, destinationFor(), OUTFITS, RESTART, RETRY_WINDOW_MS, retryFor(), tryOn() (+5 more)

### Community 195 - "calendar.controller.ts"
Cohesion: 0.12
Nodes (14): failure(), paginated(), success(), CalendarEventResponseDto, CreateCalendarEventDto, EventOutfitsQueryDto, ListCalendarEventsQueryDto, UpdateCalendarEventDto (+6 more)

### Community 196 - "wardrobe.controller.ts"
Cohesion: 0.14
Nodes (9): IdempotencyConflictException, IdempotencyInProgressException, IdempotencyInterceptor, Injectable, CreateGarmentDto, GarmentResponseDto, ListGarmentsQueryDto, UpdateGarmentDto (+1 more)

### Community 197 - ".callback"
Cohesion: 0.25
Nodes (7): ApiOperation, ApiParam, Body, HttpCode, Param, Post, UseGuards

### Community 233 - "realtimeClient.ts"
Cohesion: 0.11
Nodes (18): Check, CHECKS, isEntityId(), isEventPayload(), isString(), JobProgressEvent, NotificationEvent, OutfitSuggestedEvent (+10 more)

### Community 234 - "Production-Readiness Plan v2 (DRAFT — awaiting team approval)"
Cohesion: 0.12
Nodes (16): 1. Gap list, 2. Per-member plan, 3. Milestones & gates, 4. Working rules, 5. Cut lines (in order, apply at gates), 6. Risks, 7. Decisions recorded (2026-10-18, Dimath), 8. iOS build path (decided 2026-10-18) (+8 more)

### Community 261 - "TryOnService"
Cohesion: 0.21
Nodes (3): sleep(), TryOnService, Injectable

### Community 266 - "routes.e2e.mjs"
Cohesion: 0.40
Nodes (3): nextBin, require, routes

### Community 267 - "notifications/push.ts"
Cohesion: 0.21
Nodes (20): foregroundBehaviour(), getPushPermission(), hasRegisteredPushToken(), isPushOptedOut(), listenToPush(), load(), NotificationsModule, parsePushTarget() (+12 more)

### Community 268 - "recommendation.service.ts"
Cohesion: 0.06
Nodes (34): TransformInterceptor, Injectable, CACHED, FakeJwtGuard, QUEUED, GarmentNotReadyException, OutfitLimitExceededException, OutfitNotFoundException (+26 more)

### Community 287 - "calendar.http.spec.ts"
Cohesion: 0.12
Nodes (13): GoogleCallbackQueryDto, googleCallbackQuerySchema, GoogleCalendarCallbackController, ApiOperation, ApiTags, Controller, Get, Query (+5 more)

### Community 289 - "types/src/index.ts"
Cohesion: 0.12
Nodes (16): AvatarResponse, AvatarStatus, JOB_NOTIFICATION_COPY, JobNotificationCopy, JobOutcome, OUTFIT_SUGGESTIONS_COPY, EXPO_PUSH_TOKEN_PATTERN, expoPushTokenSchema (+8 more)

### Community 290 - "database/src/client.ts"
Cohesion: 0.32
Nodes (4): prisma, createPrismaAdapter(), getPrismaSingleton(), globalForPrisma

### Community 291 - "data-export.assembler.ts"
Cohesion: 0.24
Nodes (8): PageArgs, DATA_EXPORT_MAX_ROWS_PER_SECTION, DATA_EXPORT_PAGE_SIZE, DATA_EXPORT_QUOTA_WINDOW_MS, namesIn(), NOW, T, userRow

### Community 292 - "notification.module.ts"
Cohesion: 0.13
Nodes (16): NotificationModule, Module, ExpoPushTransport, responseSchema, LoggerPushTransport, DEVICE_NOT_REGISTERED, PUSH_TRANSPORT, PushEnvelope (+8 more)

### Community 293 - "catalog-detail.tsx"
Cohesion: 0.40
Nodes (3): dynamic, CatalogDetail(), CatalogDetailProps

### Community 294 - "Review Focus"
Cohesion: 0.13
Nodes (14): Avatar Try-On Endpoint Implementation Plan, Design decisions (spec gaps — my calls, Dimath to veto), Global Constraints, Review Focus, Self-review notes, Task 1: Schema — `TryOnRender`, `ProcessingJob.inputHash`, active-job index, Task 2: Shared types — request schema and response shapes, Task 3: Pure input builder + content hash (+6 more)

### Community 295 - "GoogleCalendarClient"
Cohesion: 0.21
Nodes (4): Inject, GoogleCalendarClient, Inject, Injectable

### Community 296 - "CircuitBreaker"
Cohesion: 0.21
Nodes (6): CircuitBreaker, CircuitBreakerOptions, CircuitOpenError, fail(), failTimes(), OPTIONS

### Community 297 - "app/page.tsx"
Cohesion: 0.24
Nodes (6): AiStylingSection(), AvatarFeatureSection(), CtaFooterSection(), HeroSection(), LandingNav(), Eyebrow()

### Community 298 - "ai-styling-section.tsx"
Cohesion: 0.23
Nodes (10): Badge(), BadgeProps, BadgeTone, TONE_CLASS, Card(), CalendarIcon(), ChartIcon(), IconProps (+2 more)

### Community 299 - "Review Focus"
Cohesion: 0.14
Nodes (13): Design decisions (my calls — the spec is silent; Dimath to veto), Global Constraints, Review Focus, Self-review notes, Task 1: Shared types — body metrics, consent, profile response, Task 2: Prisma — consent column + migration, Task 3: Never-log — redact body-metric fields, Task 4: Exceptions + `UserService` (profile, consent) (+5 more)

### Community 300 - "Mobile Atelier restyle, PR 2: Add garment, Garment detail, body-data consent"
Cohesion: 0.14
Nodes (13): Definition of Done, Edge cases checked at 320 pt and 200 % font, Facts found in the code (they shape this plan), Mobile Atelier restyle, PR 2: Add garment, Garment detail, body-data consent, Risks and unknowns, Scope, Task A: kit and client (presentational, no business logic), Task B2: Profile withdraw row (minimal; the full Profile restyle is PR 4) (+5 more)

### Community 301 - "Outfit recommendations (API side) — Design"
Cohesion: 0.14
Nodes (13): Anti-goals (a failure even if it "works"), Constraints, Decisions (the how), Delivery in three PRs (each ≤ 2000 lines), Design, Flow, Goals, Intent and why (+5 more)

### Community 303 - "PreferencesController"
Cohesion: 0.17
Nodes (11): PreferencesController, ApiBearerAuth, ApiOperation, ApiTags, Body, Controller, Get, HttpCode (+3 more)

### Community 304 - "DeleteAccountScreen"
Cohesion: 0.20
Nodes (7): FORBIDDEN, out, useDeleteAccount(), DeleteAccountScreen(), sameEmail(), useStyles, fillRegister()

### Community 305 - "Review Focus"
Cohesion: 0.15
Nodes (12): Design decisions (spec gaps — my calls), Global Constraints, Review Focus, Socket.io Realtime Gateway Implementation Plan, Task 1: Shared realtime payload schemas, Task 2: Dependencies, adapter, bootstrap, Task 3: Handshake authentication, Task 4: Gateway (rooms, cap, expiry) (+4 more)

### Community 306 - "Learning Progress"
Cohesion: 0.15
Nodes (12): Controlling time and inputs in tests, Documenting a contract, Domain events and transaction timing (job.ended), End-to-end testing of realtime (negative assertions), Integration and live smoke (2026-10-23), Learning Progress, Mobile + backend completion run (2026-10-23), Mobile wiring session (2026-10-23) (+4 more)

### Community 307 - "wardrobe.service.ts"
Cohesion: 0.08
Nodes (18): ALLOWED_FORMATS, isAllowedFormat(), SanitizedFormat, sanitizeImage(), validateUpload(), FileTooLargeException, InvalidFileTypeException, GARMENT_RESPONSE_SELECT (+10 more)

### Community 308 - "Review Focus"
Cohesion: 0.17
Nodes (11): Design decisions (spec gaps — my calls), Global Constraints, Job Status Endpoints (`GET /jobs`, `GET /jobs/:jobId`) Implementation Plan, Review Focus, Task 1: Shared types, Task 2: Extract the shared try-on key-folder helper, Task 3: `JobViewService` (projection), Task 4: `JobsService` (owner-scoped queries) (+3 more)

### Community 309 - "Review Focus"
Cohesion: 0.17
Nodes (11): Global Constraints, Outfit Recommendations (PR A: daily suggestions) Implementation Plan, Review Focus, Task 1: Schema, shared types, response fields, Task 2: Snapshot builder, Task 3: Result handler, Task 4: Client-safe job view and `outfit:suggested` push, Task 5: Recommendation run service (+3 more)

### Community 310 - "test-backup-restore.sh"
Cohesion: 0.13
Nodes (11): check(), drill_dbs(), fresh(), PGHOST, PGPASSWORD, PGPORT, PGUSER, run() (+3 more)

### Community 311 - "avatar-try-on.e2e-spec.ts"
Cohesion: 0.29
Nodes (9): Ctx, deliver(), newUser(), readyScenario(), renderOnce(), resultFor(), seedAvatar(), seedGarment() (+1 more)

### Community 313 - "2. Auth"
Cohesion: 0.18
Nodes (11): 2. Auth, `POST /auth/change-password` 🔒, `POST /auth/forgot-password`, `POST /auth/google`, `POST /auth/login`, `POST /auth/logout`, `POST /auth/refresh`, `POST /auth/register` (+3 more)

### Community 314 - "8. Calendar"
Cohesion: 0.18
Nodes (11): 8. Calendar, `DELETE /calendar/events/:id` 🔒, `DELETE /calendar/sync/google` 🔒, `GET /calendar/events` 🔒, `GET /calendar/events/:id` 🔒, `GET /calendar/events/:id/outfits` 🔒, `GET /calendar/sync/google` 🔒, `GET /calendar/sync/google/callback` (+3 more)

### Community 315 - "Review Focus"
Cohesion: 0.18
Nodes (10): Design decisions (spec gaps — my calls), Global Constraints, Outfit Endpoints (manual outfits) Implementation Plan, Review Focus, Task 1: Shared types, Task 2: Exceptions, Task 3: `OutfitService` + view, Task 4: Controller + module (+2 more)

### Community 316 - "File Structure"
Cohesion: 0.18
Nodes (10): After the tasks, File Structure, Global Constraints, Idempotency-Key Implementation Plan, Review Focus, Task 1: Exceptions, fingerprint and key parsing, Task 2: IdempotencyService, Task 3: Interceptor, decorator, module (HTTP spec) (+2 more)

### Community 317 - "7. Jobs"
Cohesion: 0.50
Nodes (4): 7. Jobs, `GET /jobs` 🔒, `GET /jobs/:jobId` 🔒, Realtime push (Socket.io)

### Community 319 - "Séréndeva — Design System & UI/UX Guidelines ("Atelier")"
Cohesion: 0.20
Nodes (10): 0. TL;DR for AI agents (read this if nothing else), 10. Implementation rules (how code must be written), 11. Definition of Done for any UI change, 12. Governance, 1. Brand & personality, 2. Principles (decision rules when the guide is silent), 6. Screen anatomy & navigation patterns, 8. Voice & microcopy (+2 more)

### Community 320 - "scripts"
Cohesion: 0.12
Nodes (15): description, main, name, private, scripts, build, clean, dev (+7 more)

### Community 321 - ".request"
Cohesion: 0.11
Nodes (16): ApiConflictResponse, ApiNotFoundResponse, ApiTooManyRequestsResponse, DataExportController, ApiAcceptedResponse, ApiBearerAuth, ApiOkResponse, ApiOperation (+8 more)

### Community 323 - "Review Focus"
Cohesion: 0.20
Nodes (9): Design decisions, Review Focus, Task 1: Remove reaped jobs from the queue, Task 2: Validate worker-returned keys, Task 3: Real job start time, Task 4: Cache per option set, Task 5: Honest error on contention, Task 6: Docs, full verification, review (+1 more)

### Community 324 - "Idempotency-Key — design"
Cohesion: 0.20
Nodes (9): Contract / docs touched, Design, Goals, Idempotency-Key — design, Known limitations (documented in `docs/API_REFERENCE.md`), Non-goals, Routes opted in first, Testing (+1 more)

### Community 325 - "Project Map"
Cohesion: 0.20
Nodes (9): Build and Deployment, Components, Data and Trust Boundaries, Main Flow, Outfit recommendations (merged 2026-10-19, PR #33), Project Map, Purpose, Requirements (+1 more)

### Community 326 - "Frontend redesign — rollout plan"
Cohesion: 0.22
Nodes (9): Cut lines (if time runs short, drop in this order), Frontend redesign — rollout plan, Phase 0 — Approval, Phase 1 — Tokens + guardrails (`packages/ui`) — unblocks everything, Phase 2 — Mobile foundation (`apps/mobile/src/design-system`), Phase 3 — Web foundation (`apps/web`), Phase 4 — Restyle existing surfaces (in place, no new features), Phase 5 — Feature-bound patterns (land with their features) (+1 more)

### Community 327 - "Mobile Atelier restyle, PR 4: Outfits tab wired to the daily suggestions"
Cohesion: 0.22
Nodes (8): API facts (docs/API_REFERENCE.md, CONTRACTS_AND_EVENTS.md), Design, Edge cases, Mobile Atelier restyle, PR 4: Outfits tab wired to the daily suggestions, Not in this PR, Tests, Verification, Why this is more than a restyle

### Community 328 - "Learner Profile"
Cohesion: 0.22
Nodes (8): Developing Concepts, Experience, Goals, Learner Profile, Preferences, Project, Revisit, Strong Concepts

### Community 329 - "7. Domain patterns (Séréndeva-specific — keep consistent)"
Cohesion: 0.25
Nodes (8): 7.1 Async AI jobs (garment processing, avatar generation, try-on, catalog processing), 7.2 Avatar / try-on, 7.3 Consent & body data, 7.4 Wardrobe, 7.5 Vendor catalog (portal), 7.6 Account deletion & destructive flows, 7.7 Placeholder data (decided 2026-10-22), 7. Domain patterns (Séréndeva-specific — keep consistent)

### Community 330 - "button.tsx"
Cohesion: 0.29
Nodes (7): Button(), buttonClass(), ButtonLinkProps, ButtonProps, ButtonSize, ButtonStyleProps, ButtonVariant

### Community 331 - "auth-form.tsx"
Cohesion: 0.23
Nodes (6): dynamic, AuthFormProps, CatalogList(), api, getAccessToken(), persistSession()

### Community 332 - "push-token.controller.ts"
Cohesion: 0.21
Nodes (8): RegisterPushTokenDto, UnregisterPushTokenDto, ApiOperation, Body, Delete, HttpCode, Post, Throttle

### Community 333 - "Séréndeva API Reference (implemented endpoints)"
Cohesion: 0.22
Nodes (9): 10. Enum reference, 11. Error codes, 12. Documented but not implemented yet, 1. Conventions, Contents, `DELETE /notifications/push-tokens` 🔒, `POST /notifications/push-tokens` 🔒, Push notifications (+1 more)

### Community 334 - "4. Wardrobe"
Cohesion: 0.22
Nodes (9): 4. Wardrobe, `DELETE /wardrobe/garments/:id` 🔒, `GET /wardrobe/analysis` 🔒, `GET /wardrobe/garments` 🔒, `GET /wardrobe/garments/:id` 🔒, `GET /wardrobe/garments/:id/3d` 🔒, `GET /wardrobe/stats` 🔒, `PATCH /wardrobe/garments/:id` 🔒 (+1 more)

### Community 335 - "6. Outfits"
Cohesion: 0.25
Nodes (8): 6. Outfits, `DELETE /outfits/:id` 🔒, `GET /outfits` 🔒, `GET /outfits/:id` 🔒, `GET /outfits/suggestions/daily` 🔒, `POST /outfits` 🔒, `POST /outfits/:id/save` 🔒, `POST /outfits/:id/wear` 🔒

### Community 336 - "Frontend redesign — design spec"
Cohesion: 0.25
Nodes (8): 0. Direction change (2026-10-22): Web-Dilma "Atelier" replaces "Ink & Ivory + Brass", 1. Why, 2. Goals / non-goals / anti-goals, 3. Decisions (my calls, delegated) and why, 4. Decisions from Dimath (2026-10-22) and what is still open, 5. Constraints, 6. Risks, Frontend redesign — design spec

### Community 337 - "api-reference.spec.ts"
Cohesion: 0.43
Nodes (6): controllerFiles(), MODULES_DIR, normalise(), REFERENCE, routesInCode(), routesInReference()

### Community 338 - "Authentication Endpoints (§2)"
Cohesion: 0.33
Nodes (6): Authentication Endpoints (§2), Account Deletion Flow (§4), AuthEvent Model, OAuthAccount Model, RefreshToken Model, User Model

### Community 339 - "OutfitService"
Cohesion: 0.20
Nodes (4): OutfitService, Injectable, OutfitViewService, Injectable

### Community 340 - "Séréndeva Monorepo Folder Structure"
Cohesion: 0.50
Nodes (5): Séréndeva Monorepo Folder Structure, Séréndeva Mobile Architecture Document, CI Workflow, Deploy API Workflow, Deploy Web Workflow

### Community 341 - "Deploying Séréndeva (Droplet A)"
Cohesion: 0.20
Nodes (9): Backups, Deploying, Deploying Séréndeva (Droplet A), First TLS certificate (not exercised yet: needs a real domain), One-time server setup, Operating notes, Restore drill (quarterly, and after any change to backups), Restoring for real (+1 more)

### Community 342 - "Mobile Atelier restyle, PR 1: foundation, auth, tab bar, Wardrobe"
Cohesion: 0.29
Nodes (6): Definition of Done, Mobile Atelier restyle, PR 1: foundation, auth, tab bar, Wardrobe, Scope, Task A: foundation, auth, tab bar, Task B: Wardrobe, Verification (each task, from the worktree root)

### Community 343 - "jwt.config.ts"
Cohesion: 0.38
Nodes (5): jwtConfig, parseJwtSecrets(), requireProductionSecret(), ACCESS, REFRESH

### Community 345 - "lib.sh"
Cohesion: 0.26
Nodes (11): aws_r2(), dest_get(), dest_init(), dest_list(), dest_put(), dest_rm(), fail(), log() (+3 more)

### Community 346 - "dashboard-overview.tsx"
Cohesion: 0.47
Nodes (3): dynamic, DashboardOverview(), formatError()

### Community 347 - "4. Layout patterns"
Cohesion: 0.40
Nodes (5): 4.1 Mobile (consumer), 4.2 Portal (web, vendor), 4.3 Landing — Web-Dilma, section by section, 4.4 Density, 4. Layout patterns

### Community 348 - "jwt.strategy.ts"
Cohesion: 0.25
Nodes (4): AccessPayload, JwtStrategy, Injectable, access

### Community 350 - "observability.module.ts"
Cohesion: 0.29
Nodes (5): ObservabilityModule, Module, SENTRY_FLUSH_TIMEOUT_MS, SentryLifecycle, Injectable

### Community 351 - "useUpdateProfile.ts"
Cohesion: 0.60
Nodes (3): updateStoredUser(), profileApi, useUpdateProfile()

### Community 352 - "3. Design tokens (single source of truth)"
Cohesion: 0.40
Nodes (5): 3.1 Colour — "Ivory & Ink" with a champagne accent, 3.2 Typography, 3.3 Spacing, layout, radius, elevation, motion, z-index, 3.4 Swatch palettes (user data, outside `Colours`), 3. Design tokens (single source of truth)

### Community 353 - "5. Component kit"
Cohesion: 0.50
Nodes (4): 5.1 Core set (build in this order), 5.2 Buttons & copy, 5.3 Tables & data (portal), 5. Component kit

### Community 355 - "5. Avatar & try-on"
Cohesion: 0.40
Nodes (5): 5. Avatar & try-on, `DELETE /avatar` 🔒, `GET /avatar` 🔒, `POST /avatar` 🔒, `POST /avatar/try-on` 🔒

### Community 356 - "try-on.ts"
Cohesion: 0.24
Nodes (9): item, AvatarTryOnRequest, avatarTryOnRequestSchema, TRY_ON_OUTPUT, TRY_ON_POSE, TryOnOutput, TryOnPose, TryOnQueuedResponse (+1 more)

### Community 358 - "13. Screen inventory — every screen in Atelier"
Cohesion: 0.67
Nodes (3): 13.1 Web (`apps/web`), 13.2 Mobile (`apps/mobile`), 13. Screen inventory — every screen in Atelier

### Community 361 - "EventCard.tsx"
Cohesion: 0.19
Nodes (15): CAPTION_FORMAT, EventCard(), planCaption(), useStyles, clock(), eventTimes(), dateToPlan(), DAY_PARTS (+7 more)

### Community 362 - "idempotency.module.ts"
Cohesion: 0.50
Nodes (3): IdempotencyModule, Global, Module

### Community 366 - "useTryOn.ts"
Cohesion: 0.24
Nodes (9): pollInterval(), MAX_RENDER_WAIT_MS, pollDelayWhileRendering(), RENDER_POLL_MS, repository, TryOnState, useTryOn(), describeTryOnError() (+1 more)

### Community 367 - "9. Operational endpoints (not for clients)"
Cohesion: 0.50
Nodes (4): 9. Operational endpoints (not for clients), `GET /health`, `GET /health/ready`, `POST /internal/jobs/:jobId/callback`

### Community 368 - "http-logger.config.ts"
Cohesion: 0.33
Nodes (7): BODY_METRIC_FIELDS, censor(), getHttpLogRedact(), getHttpLogRedactPaths(), redactSensitiveQuery(), SENSITIVE_QUERY_PARAMS, BODY_METRIC_FIELDS

### Community 369 - "Security audit: authorization, data isolation, API e2e (2026-10-23)"
Cohesion: 0.33
Nodes (5): Coverage map (route to test), Findings, Not checked / limits, Security audit: authorization, data isolation, API e2e (2026-10-23), What the tests prove

### Community 371 - "Schedule"
Cohesion: 0.50
Nodes (4): `DELETE /schedule/:id` 🔒, `GET /schedule` 🔒, `POST /schedule` 🔒, Schedule

### Community 372 - "style-preferences.test.tsx"
Cohesion: 0.36
Nodes (4): openProfile(), openScreen(), press(), puts()

### Community 375 - "body-scan/index.ts"
Cohesion: 0.37
Nodes (10): isGenerating(), AvatarStage(), AvatarStageProps, useStyles, useAvatar(), useDeleteAvatar(), BodyScanResultScreen(), Props (+2 more)

### Community 376 - "pg-restore-drill.sh"
Cohesion: 0.53
Nodes (5): cleanup(), count(), drop_drill_db(), q(), pg-restore-drill.sh script

### Community 378 - "GoogleCalendarCard.tsx"
Cohesion: 0.28
Nodes (9): describeLastSync(), GoogleCalendarCard(), useStyles, useDisconnectGoogle(), useGoogleConnection(), useSyncGoogle(), ChangePlanError, describeCalendarError() (+1 more)

### Community 383 - "classify-changes.sh"
Cohesion: 0.80
Nodes (4): emit(), has(), classify-changes.sh script, yes_if()

### Community 384 - "push-cleanup.listener.ts"
Cohesion: 0.26
Nodes (5): PASSWORD_RESET_EVENT, PasswordResetEvent, PushCleanupListener, Injectable, OnEvent

### Community 385 - "PreferencesService"
Cohesion: 0.22
Nodes (4): KEYS, PreferencesService, Injectable, Row

### Community 387 - "jobs.ts"
Cohesion: 0.25
Nodes (9): JobType, JobStatus, JOB_STATUS_FILTER, JobError, JobListQuery, jobListQuerySchema, JobResponse, JobResultView (+1 more)

### Community 399 - "find-garment.test.tsx"
Cohesion: 0.27
Nodes (6): chooseSort(), expectSent(), lastQuery(), listRequests(), openWardrobe(), press()

### Community 400 - "useAvatar.ts"
Cohesion: 0.20
Nodes (9): newIdempotencyKey(), isViewable(), GetAvatarModelUseCase, AVATAR_POLL_MS, avatarKey, createAvatar, getAvatarModel, repository (+1 more)

### Community 401 - "theme.test.tsx"
Cohesion: 0.24
Nodes (6): Box(), contrast(), luminance(), PAIRS, Probe(), useStyles

### Community 403 - "time.ts"
Cohesion: 0.39
Nodes (6): momentOf(), plural(), spokenAge(), startOfDay(), whenLabel(), NOW

### Community 411 - "useOutfits.ts"
Cohesion: 0.31
Nodes (7): dailyKey, GENERATING_POLL_MS, MAX_GENERATING_WAIT_MS, pollDelayWhileGenerating(), repository, savedCountKey, savedListKey

### Community 414 - "job-events.listener.ts"
Cohesion: 0.10
Nodes (13): PushNotifierService, Injectable, PushService, Inject, Injectable, JobEventsListener, Injectable, OnEvent (+5 more)

### Community 415 - "queryClient"
Cohesion: 0.50
Nodes (7): queryClient, patchSchedule(), refreshAfterRefusal(), restore(), useChangePlan(), usePlanOutfit(), withPlan()

## Ambiguous Edges - Review These
- `Modular Monolith + one detached AI worker topology` → `SRS System Architecture Diagram (Client -> API Gateway -> Data/Message Broker -> AI Microservice -> Object Store)`  [AMBIGUOUS]
  Serendeva - SRS-3.pdf · relation: semantically_similar_to
- `AI Worker Stack (Python FastAPI, PyTorch/ONNX, MediaPipe, rembg, FashionCLIP/ResNet-50)` → `AI Microservice Layer (Python FastAPI, Trimesh/SMPL, Photoroom BG-removal, OpenAI metadata)`  [AMBIGUOUS]
  AGENTS/TECH_STACK.md · relation: semantically_similar_to
- `Phase 0 — Monorepo Scaffold (complete & verified)` → `apps/mobile README — React Native CLI bootstrap guide (stale, pre-Expo-prebuild)`  [AMBIGUOUS]
  apps/mobile/README.md · relation: conceptually_related_to
- `Expo SDK 57 / RN 0.86.0 (verified ground-truth versions)` → `Version targets: Node22/pnpm9/Turborepo2/NestJS11/Prisma7/Next15/Expo SDK53`  [AMBIGUOUS]
  docs/decisions/mobile-expo-prebuild-migration-progress.md · relation: references

## Knowledge Gaps
- **1659 isolated node(s):** `$schema`, `collection`, `sourceRoot`, `deleteOutDir`, `name` (+1654 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **104 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **What is the exact relationship between `Modular Monolith + one detached AI worker topology` and `SRS System Architecture Diagram (Client -> API Gateway -> Data/Message Broker -> AI Microservice -> Object Store)`?**
  _Edge tagged AMBIGUOUS (relation: semantically_similar_to) - confidence is low._
- **What is the exact relationship between `AI Worker Stack (Python FastAPI, PyTorch/ONNX, MediaPipe, rembg, FashionCLIP/ResNet-50)` and `AI Microservice Layer (Python FastAPI, Trimesh/SMPL, Photoroom BG-removal, OpenAI metadata)`?**
  _Edge tagged AMBIGUOUS (relation: semantically_similar_to) - confidence is low._
- **What is the exact relationship between `Phase 0 — Monorepo Scaffold (complete & verified)` and `apps/mobile README — React Native CLI bootstrap guide (stale, pre-Expo-prebuild)`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._
- **What is the exact relationship between `Expo SDK 57 / RN 0.86.0 (verified ground-truth versions)` and `Version targets: Node22/pnpm9/Turborepo2/NestJS11/Prisma7/Next15/Expo SDK53`?**
  _Edge tagged AMBIGUOUS (relation: references) - confidence is low._
- **Why does `PrismaService` connect `PrismaService` to `AuthUser`, `user.http.spec.ts`, `PreferencesService`, `TryOnService`, `data-export.e2e-spec.ts`, `UserController`, `auth.exceptions.ts`, `recommendation.service.ts`, `outfit-recommend.e2e-spec.ts`, `BodyMetricsService`, `CacheService`, `verification.service.ts`, `RealtimeGateway`, `database/src/client.ts`, `GoogleCalendarSyncService`, `data-export.assembler.ts`, `notification.module.ts`, `GoogleCalendarClient`, `jobs.service.ts`, `DataExportService`, `google-calendar-sync.service.ts`, `wardrobe.service.ts`, `outfit-wear.service.ts`, `data-export.service.ts`, `recommendation.constants.ts`, `assets-sweep-orphans.handler.ts`, `avatar-try-on.e2e-spec.ts`, `QueueService`, `PushTokenService`, `database/src/index.ts`, `google-calendar.client.ts`, `OutfitService`, `jwt.strategy.ts`, `data-isolation.e2e-spec.ts`, `schedule.service.ts`, `hasErrorCode`, `StorageService`, `DataExportAssembler`?**
  _High betweenness centrality (0.095) - this node is a cross-community bridge._
- **Why does `day()` connect `Button` to `PrismaService`?**
  _High betweenness centrality (0.080) - this node is a cross-community bridge._
- **What connects `$schema`, `collection`, `sourceRoot` to the rest of the system?**
  _1659 weakly-connected nodes found - possible documentation gaps or missing edges._