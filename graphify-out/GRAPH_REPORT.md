# Graph Report - Serendeva-mobile-w2  (2026-10-25)

## Corpus Check
- 953 files · ~725,976 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 5840 nodes · 12156 edges · 423 communities (314 shown, 109 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 122 edges (avg confidence: 0.81)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `b3b32e0c`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- AuthUser
- auth.controller.ts
- devDependencies
- scripts
- devDependencies
- scripts
- useJobs.ts
- tasks
- api-client/package.json
- config/package.json
- EmailService
- contracts.ts
- AuthService (register/login orchestration)
- design-system/index.ts
- types/package.json
- AuthController
- Avatar Module Implementation Plan
- compilerOptions
- user.ts
- ui/package.json
- utils/package.json
- enums.ts
- dependencies
- withTimeout
- HealthService
- auth.exceptions.ts
- src/analytics.ts
- compilerOptions
- Séréndeva API Design
- Séréndeva Platform Code Architecture (8/10 rating, Phase 0 snapshot)
- app.module.ts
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
- QueueService
- describeApiError
- Decision: Adopt Expo Prebuild over Bare RN CLI
- compilerOptions
- outfit.ts
- Séréndeva — AI-Powered Digital Wardrobe & Fashion Intelligence Platform
- avatar-try-on-result.handler.ts
- native/index.ts
- Séréndeva Security Architecture (root doc)
- Stage 1 — Personal Closet Digitization (MVP)
- platform.module.ts
- data-export.service.ts
- EditProfileScreen.tsx
- compilerOptions
- exclude
- avatar.controller.ts
- StorageService
- AI Worker Service — Python FastAPI (serendeva-ai, separate droplet)
- Phase 1 — Core consumer backend (in progress)
- realtime.gateway.ts
- compilerOptions
- compilerOptions
- compilerOptions
- compilerOptions
- TryOnScreen.tsx
- JobStatusController
- dependencies
- Cross-Repo Contract JSON Schema Pipeline — Design
- Avatar Module — Design
- exclude
- scripts
- onboarding.test.tsx
- GarmentDetailScreen.tsx
- use-wardrobe.ts
- database/src/index.ts
- useCalendar.ts
- ProfileScreen.tsx
- schedule.controller.ts
- mobile/package.json
- EventForm.tsx
- Mobile completion D: plan outfits, activity, wardrobe depth, insights, measure from photos
- api/client.ts
- nest-cli.json
- Global Constraints
- Three-Layer Modular Mobile Architecture
- TimeoutInterceptor
- metro.config.js
- audit-app.ts
- app/layout.tsx
- exclude
- RecommendationService
- AGENTS.md
- Button
- Dilma — per-person workload (design system + admin module)
- LoggingInterceptor
- google-calendar.client.ts
- plan-outfit.test.tsx
- hasErrorCode
- backend.ts
- mobile/app.config.ts
- wardrobe.test.tsx
- Standardized Response Format (§6)
- Why TanStack Query/Table (server-state standard, headless tables)
- garment.ts
- Registered User (The Consumer) — primary user class
- try-on.service.ts
- GoogleCalendarCard.tsx
- AssetsSweepOrphansHandler
- env.ts
- RootNavigator.tsx
- outfit.controller.ts
- mobile/eslint.config.js
- vendor.ts
- BodyScanBridge.ts
- TryOnService
- r2-orphan-sweeper.service.ts
- data-export.assembler.ts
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
- AvatarModelCache
- UserController
- useBodyDataConsent.ts
- class-validator
- cookie-parser
- PushService
- realtime.e2e-spec.ts
- CalendarEvent.ts
- BodyMetricsController
- sentry-scrub.ts
- @nestjs/config
- @nestjs/core
- CalendarScreen.tsx
- @nestjs/jwt
- Avatar
- BodyMetrics
- assets-sweep-orphans.handler.ts
- auth/index.ts
- sentry.config.ts
- jest.setup.ts
- passport
- passport-jwt
- JobResultService
- RealtimeGateway
- @serendeva/database
- sentry-pipeline.spec.ts
- sharp
- GoogleCalendarSyncService
- activity.test.tsx
- calendar.ts
- data-export.e2e-spec.ts
- jobs.service.ts
- push.test.tsx
- react-native-reanimated
- outfit-wear.service.ts
- @react-navigation/bottom-tabs
- @react-navigation/native-stack
- VerificationService
- BodyMeasurementsScreen.tsx
- Payment.ts
- motion.ts
- BodyScanRemoteDataSource.ts
- AvatarScene.tsx
- google-calendar-sync.service.ts
- avatar-try-on.http.spec.ts
- auth.store.ts
- notifications/index.ts
- MeasurementsEditor.tsx
- recommendation.service.ts
- next.config.ts
- useTryOn.ts
- realtime.ts
- wardrobe.controller.ts
- preferences.ts
- wordmark.tsx
- idempotency.service.ts
- IdempotencyService
- renderSignedInApp
- idempotency.interceptor.ts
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
- ScheduleService
- data-isolation.e2e-spec.ts
- Bug Report Issue Template
- Chore Issue Template
- Feature Request Issue Template
- routes.e2e.mjs
- notifications/push.ts
- outfit.module.ts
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
- calendar.module.spec.ts
- types/src/index.ts
- wardrobe.service.ts
- GoogleAuthService
- notification.module.ts
- PrismaService
- Review Focus
- GoogleCalendarClient
- CircuitBreaker
- app/page.tsx
- ai-styling-section.tsx
- Review Focus
- Mobile Atelier restyle, PR 2: Add garment, Garment detail, body-data consent
- Outfit recommendations (API side) — Design
- jobs.ts
- PreferencesController
- Séréndeva API Reference (implemented endpoints)
- Review Focus
- Learning Progress
- eventDays.ts
- Review Focus
- Review Focus
- test-backup-restore.sh
- avatar-try-on.e2e-spec.ts
- route-inventory.e2e-spec.ts
- 2. Auth
- 8. Calendar
- Review Focus
- File Structure
- schedule.e2e-spec.ts
- .key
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
- PushTokenService
- 3. Users (profile, consent, body metrics)
- 4. Wardrobe
- 6. Outfits
- Frontend redesign — design spec
- api-reference.spec.ts
- TokenService
- startOfDayInTimeZone
- theme.test.tsx
- Deploying Séréndeva (Droplet A)
- Mobile Atelier restyle, PR 1: foundation, auth, tab bar, Wardrobe
- jwt.config.ts
- expo-constants
- lib.sh
- dashboard-overview.tsx
- 4. Layout patterns
- JwtStrategy
- MemoryStorage
- observability.module.ts
- 5. Avatar & try-on
- 3. Design tokens (single source of truth)
- 5. Component kit
- expo-font
- outfit-recommend.e2e-spec.ts
- try-on.ts
- 13. Screen inventory — every screen in Atelier
- metro-config.test.ts
- @nestjs/platform-socket.io
- calendar.controller.ts
- DataExportController
- socket.io
- calendar-schema.spec.ts
- queue-prefix.setup.ts
- CacheService
- DataExportService
- http-logger.config.ts
- Security audit: authorization, data isolation, API e2e (2026-10-23)
- expo-gl
- main.ts
- style-preferences.test.tsx
- expo-image-manipulator
- expo-notifications
- Authentication Endpoints (§2)
- pg-restore-drill.sh
- avatar.e2e-spec.ts
- expo-asset
- react-native-svg
- @react-navigation/native
- @serendeva/api-client
- three
- classify-changes.sh
- expo-file-system
- Schedule
- expo-status-bar
- 9. Operational endpoints (not for clients)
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
- socket-io.adapter.ts
- useAvatar.ts
- WhoAmIController
- google-auth-library
- FakeRedis
- @nestjs/common
- @nestjs/event-emitter
- @nestjs/schedule
- @nestjs/swagger
- nestjs-zod
- @sentry/nestjs
- zod
- Séréndeva Monorepo Folder Structure
- ioredis
- @expo-google-fonts/inter
- FakeConfigModule
- push-token.controller.ts
- NotificationsRow.tsx
- SceneBoundary
- react-native
- catalog/page.tsx
- idempotency.module.ts
- 7. Jobs
- FakeJwtGuard

## God Nodes (most connected - your core abstractions)
1. `PrismaService` - 131 edges
2. `makeStyles()` - 83 edges
3. `spacing` - 75 edges
4. `useTheme()` - 68 edges
5. `typography` - 67 edges
6. `AuthUser` - 66 edges
7. `CurrentUser` - 61 edges
8. `hasErrorCode` - 60 edges
9. `StorageService` - 58 edges
10. `Button()` - 48 edges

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
- 3-file cycle: `apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/core/navigation/TabNavigator.tsx -> apps/mobile/src/features/calendar/presentation/screens/CalendarScreen.tsx -> apps/mobile/src/core/navigation/RootNavigator.tsx`
- 3-file cycle: `apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/core/navigation/TabNavigator.tsx -> apps/mobile/src/features/profile/screens/ProfileScreen.tsx -> apps/mobile/src/core/navigation/RootNavigator.tsx`
- 3-file cycle: `apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/core/navigation/TabNavigator.tsx -> apps/mobile/src/features/try-on/presentation/screens/TryOnScreen.tsx -> apps/mobile/src/core/navigation/RootNavigator.tsx`
- 3-file cycle: `apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/core/navigation/TabNavigator.tsx -> apps/mobile/src/features/wardrobe/screens/WardrobeScreen.tsx -> apps/mobile/src/core/navigation/RootNavigator.tsx`
- 3-file cycle: `apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/features/activity/index.ts -> apps/mobile/src/features/activity/screens/ActivityScreen.tsx -> apps/mobile/src/core/navigation/RootNavigator.tsx`
- 3-file cycle: `apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/features/auth/screens/ResetPasswordScreen.tsx -> apps/mobile/src/features/auth/utils/emailLink.ts -> apps/mobile/src/core/navigation/RootNavigator.tsx`
- 3-file cycle: `apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/features/auth/screens/VerifyEmailScreen.tsx -> apps/mobile/src/features/auth/utils/emailLink.ts -> apps/mobile/src/core/navigation/RootNavigator.tsx`
- 3-file cycle: `apps/mobile/src/core/capabilities/notifications/handlers.ts -> apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/features/notifications/components/NotificationBanner.tsx -> apps/mobile/src/core/capabilities/notifications/handlers.ts`
- 3-file cycle: `apps/mobile/src/core/capabilities/notifications/handlers.ts -> apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/features/notifications/components/PushBridge.tsx -> apps/mobile/src/core/capabilities/notifications/handlers.ts`
- 3-file cycle: `apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/features/onboarding/index.ts -> apps/mobile/src/features/onboarding/screens/OnboardingScreen.tsx -> apps/mobile/src/core/navigation/RootNavigator.tsx`
- 3-file cycle: `apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/features/style-preferences/index.ts -> apps/mobile/src/features/style-preferences/screens/StylePreferencesScreen.tsx -> apps/mobile/src/core/navigation/RootNavigator.tsx`
- 4-file cycle: `apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/core/navigation/TabNavigator.tsx -> apps/mobile/src/features/outfits/presentation/screens/OutfitsScreen.tsx -> apps/mobile/src/features/outfits/presentation/components/SuggestedOutfits.tsx -> apps/mobile/src/core/navigation/RootNavigator.tsx`
- 4-file cycle: `apps/mobile/src/core/capabilities/notifications/handlers.ts -> apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/features/activity/index.ts -> apps/mobile/src/features/activity/screens/ActivityScreen.tsx -> apps/mobile/src/core/capabilities/notifications/handlers.ts`
- 4-file cycle: `apps/mobile/src/core/infrastructure/cache/queryClient.ts -> apps/mobile/src/core/navigation/navigationRef.ts -> apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/features/auth/store/auth.store.ts -> apps/mobile/src/core/infrastructure/cache/queryClient.ts`
- 4-file cycle: `apps/mobile/src/core/capabilities/notifications/handlers.ts -> apps/mobile/src/core/navigation/navigationRef.ts -> apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/features/notifications/components/NotificationBanner.tsx -> apps/mobile/src/core/capabilities/notifications/handlers.ts`
- 4-file cycle: `apps/mobile/src/core/capabilities/notifications/handlers.ts -> apps/mobile/src/core/navigation/navigationRef.ts -> apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/features/notifications/components/PushBridge.tsx -> apps/mobile/src/core/capabilities/notifications/handlers.ts`
- 4-file cycle: `apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/features/onboarding/index.ts -> apps/mobile/src/features/onboarding/components/OnboardingGate.tsx -> apps/mobile/src/core/navigation/navigationRef.ts -> apps/mobile/src/core/navigation/RootNavigator.tsx`
- 5-file cycle: `apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/core/navigation/TabNavigator.tsx -> apps/mobile/src/features/profile/screens/ProfileScreen.tsx -> apps/mobile/src/features/activity/index.ts -> apps/mobile/src/features/activity/screens/ActivityScreen.tsx -> apps/mobile/src/core/navigation/RootNavigator.tsx`
- 5-file cycle: `apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/core/navigation/TabNavigator.tsx -> apps/mobile/src/features/profile/screens/ProfileScreen.tsx -> apps/mobile/src/features/style-preferences/index.ts -> apps/mobile/src/features/style-preferences/screens/StylePreferencesScreen.tsx -> apps/mobile/src/core/navigation/RootNavigator.tsx`
- 5-file cycle: `apps/mobile/src/core/navigation/RootNavigator.tsx -> apps/mobile/src/core/navigation/TabNavigator.tsx -> apps/mobile/src/features/profile/screens/ProfileScreen.tsx -> apps/mobile/src/features/wardrobe/index.ts -> apps/mobile/src/features/wardrobe/screens/WardrobeScreen.tsx -> apps/mobile/src/core/navigation/RootNavigator.tsx`

## Hyperedges (group relationships)
- **Cross-Repo Contract Change Governance** — github_issue_template_contract_change, github_pull_request_template, agents_contracts_and_events, packages_types_contracts_ts, agents_agent_guidelines [INFERRED 0.85]
- **Idempotent Job Result Handling Pattern** — agents_contracts_and_events_result_delivery, agents_api_design_internal_callback, agents_operations_and_reliability_job_lifecycle_dlq, agents_database_schema_processingjob [INFERRED 0.85]
- **Two-Repo Platform/AI Boundary Pattern** — agents_agent_guidelines_two_repo_boundary, agents_folder_structure_two_repo_scope_note, agents_contracts_and_events_queue_registry [INFERRED 0.85]
- **Two-Repo Boundary Pattern (serendeva-platform / serendeva-ai coupled via Redis+R2+contract)** — agents_repository_management_serendeva_platform_repo, agents_repository_management_serendeva_ai_repo, agents_system_architecture_ai_worker_service, claude_md_two_repo_boundary [INFERRED 0.85]
- **Séréndeva Platform Team Roster (Dimath, Chamath, Malan, Umaya, Dilma)** — agents_team_workload_dimath, agents_team_workload_chamath, agents_team_workload_malan, agents_team_workload_umaya, agents_team_workload_dilma [EXTRACTED 1.00]
- **SRS Authentication & Body-Profile Flow (user class + module + epic)** — serendeva_srs_3_fr_user_management_security_module, serendeva_srs_3_registered_user_consumer, serendeva_srs_3_epic1_user_profile_body_analysis [INFERRED 0.75]
- **Idempotent Job-Result Delivery Pipeline (QueueEvents + Signed HTTP Callback)** — docs_superpowers_plans_2026_07_31_wardrobe_module_jobresultservice, docs_superpowers_plans_2026_07_31_wardrobe_module_jobscontroller, docs_superpowers_plans_2026_07_31_wardrobe_module_queueeventslistener, docs_superpowers_plans_2026_07_31_wardrobe_module_garmentresulthandler, docs_superpowers_plans_2026_07_31_wardrobe_module_internalcallbackguard [EXTRACTED 1.00]
- **Email Verification + Password Reset Flow (Auth PR3)** — docs_superpowers_plans_2026_07_28_auth_verification_reset_verification_service_rewrite, docs_superpowers_plans_2026_07_28_auth_verification_reset_verify_email_endpoint, docs_superpowers_plans_2026_07_28_auth_verification_reset_resend_verification_endpoint, docs_superpowers_plans_2026_07_28_auth_verification_reset_forgot_password_endpoint, docs_superpowers_plans_2026_07_28_auth_verification_reset_reset_password_endpoint [EXTRACTED 1.00]

## Communities (423 total, 109 thin omitted)

### Community 0 - "AuthUser"
Cohesion: 0.09
Nodes (33): AuthUser, CurrentUser, Get, CalendarController, ApiOperation, ApiTags, Body, Controller (+25 more)

### Community 1 - "auth.controller.ts"
Cohesion: 0.12
Nodes (12): ChangePasswordDto, GoogleAuthDto, LoginDto, RefreshDto, RegisterDto, ResetPasswordDto, ResetPasswordRequestDto, VerifyEmailDto (+4 more)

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

### Community 6 - "useJobs.ts"
Cohesion: 0.05
Nodes (56): Page, NotificationRoute, ACTIVE_PAGE_SIZE, HISTORY_PAGE_SIZE, JobListParams, jobsApi, ActivityRow(), useStyles (+48 more)

### Community 7 - "tasks"
Cohesion: 0.06
Nodes (37): ^build, DATABASE_URL, **/.env.*local, INTERNAL_SERVICE_SECRET, !.next/cache/**, R2_ACCESS_KEY_ID, R2_BUCKET_NAME, R2_ENDPOINT (+29 more)

### Community 8 - "api-client/package.json"
Cohesion: 0.06
Nodes (35): dependencies, @serendeva/types, description, devDependencies, eslint, prettier, react, @serendeva/config (+27 more)

### Community 9 - "config/package.json"
Cohesion: 0.07
Nodes (28): eslint-config-prettier, @eslint/js, eslint-plugin-react-hooks, globals, @next/eslint-plugin-next, dependencies, eslint-config-prettier, @eslint/js (+20 more)

### Community 10 - "EmailService"
Cohesion: 0.12
Nodes (5): EmailService, LoggerEmailService, Injectable, Inject, Inject

### Community 11 - "contracts.ts"
Cohesion: 0.06
Nodes (50): buildContractSchemaDocument(), ContractSchemaDocument, JSON_SCHEMA_OPTIONS, main(), stringEnumSchema(), HAND_BUILT_ENUM_KEYS, AvatarGenerateData, avatarGenerateDataSchema (+42 more)

### Community 12 - "AuthService (register/login orchestration)"
Cohesion: 0.12
Nodes (27): AuthController, AuthEvent Prisma model (audit trail), AuthModule (NestJS), AuthService (register/login orchestration), EmailService port / LoggerEmailService, JwtStrategy (passport-jwt), Adopt nestjs-zod globally, drop hand-rolled ZodValidationPipe, PasswordService (Argon2id) (+19 more)

### Community 13 - "design-system/index.ts"
Cohesion: 0.05
Nodes (77): FONTS, useNavigationTheme(), BadgeProps, ButtonProps, CardProps, Chip(), ChipProps, useStyles (+69 more)

### Community 14 - "types/package.json"
Cohesion: 0.06
Nodes (34): ajv, dependencies, zod, description, devDependencies, ajv, eslint, prettier (+26 more)

### Community 15 - "AuthController"
Cohesion: 0.27
Nodes (16): AuthController, RequestWithCookies, ApiBearerAuth, ApiOperation, ApiTags, Body, Controller, HttpCode (+8 more)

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

### Community 24 - "HealthService"
Cohesion: 0.17
Nodes (9): HealthController, ApiExcludeController, Controller, Get, HealthModule, Module, HealthService, ReadinessReport (+1 more)

### Community 25 - "auth.exceptions.ts"
Cohesion: 0.09
Nodes (20): DUMMY_PASSWORD_HASH, EmailAlreadyRegisteredException, InvalidCredentialsException, InvalidPasswordResetTokenException, InvalidVerificationTokenException, PasswordUnchangedException, ReauthBackoffException, ReauthenticationFailedException (+12 more)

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

### Community 30 - "app.module.ts"
Cohesion: 0.04
Nodes (38): AppModule, Module, CacheModule, Global, Module, createThrottleRedis(), PrismaModule, Global (+30 more)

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
Cohesion: 0.09
Nodes (14): OutfitPickRowProps, DailyAnswer, LOOKUP_PAGE_SIZE, OutfitRemoteDataSource, isOutfitList(), OutfitRepositoryImpl, toOutfit(), DailySuggestions (+6 more)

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
Cohesion: 0.17
Nodes (12): RedisThrottlerStorage, seconds(), THROTTLE_COOLDOWN_MS, THROTTLE_REDIS_TIMEOUT_MS, THROTTLE_SCRIPT, ThrottleRedis, throttleRedisKey(), ThrottlerStorageRecord (+4 more)

### Community 39 - "BodyMeasurements"
Cohesion: 0.31
Nodes (4): BodyScanRepositoryImpl, BodyMeasurements, BodyScanRepository, ProcessBodyScanUseCase

### Community 40 - "TryOnRepositoryImpl.ts"
Cohesion: 0.17
Nodes (9): TryOnAnswer, TryOnRemoteDataSource, isQueued(), TryOnRepositoryImpl, TryOnOutcome, TryOnProgress, TryOnRepository, QUEUED (+1 more)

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

### Community 45 - "QueueService"
Cohesion: 0.06
Nodes (27): QueueModule, Global, Module, QueueJobSnapshot, QueueService, Injectable, bullPrefixOption(), toBullConnection() (+19 more)

### Community 46 - "describeApiError"
Cohesion: 0.12
Nodes (32): describeApiError(), Skeleton(), useStyles, SWATCH_COLOURS, SwatchColour, StyleStep(), StyleStepForm(), StyleStepFormProps (+24 more)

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

### Community 51 - "avatar-try-on-result.handler.ts"
Cohesion: 0.14
Nodes (11): AvatarTryOnResultHandler, CacheTarget, JobRef, REQUESTED_SCHEMA, Injectable, JOB, makeTx(), payload() (+3 more)

### Community 52 - "native/index.ts"
Cohesion: 0.36
Nodes (6): CameraBridge, GlassBridge, HapticsBridge, PaymentsBridge, NativeBridgeResult, NativeModule

### Community 53 - "Séréndeva Security Architecture (root doc)"
Cohesion: 0.16
Nodes (15): Job Payload Contract Envelope (§3), BullMQ Queue & Job Registry (§2), R2 Object Key Scheme (§6), Idempotent Result Delivery State Machine (§4), The Photo Rule (§1), Retention Table (§3), Upload Ingestion Pipeline (§2), Avatar Model (+7 more)

### Community 54 - "Stage 1 — Personal Closet Digitization (MVP)"
Cohesion: 0.15
Nodes (14): 3D Generation from 2D Photos challenge, Real-Time AR Performance challenge (60 FPS, JSI native modules), Size Accuracy Problem (measurement + garment-fit simulation), Stage 1 — Personal Closet Digitization (MVP), Module Architecture (NestJS, Domain-Driven Design), Chamath — Leads serendeva-ai + iOS AR, Dependency order rationale (auth + storage block everything else), Dimath — Repo lead, core backend, cross-repo contract, Android AR (+6 more)

### Community 55 - "platform.module.ts"
Cohesion: 0.10
Nodes (16): dataExportObjectKey(), jobSchema, Injectable, UserExportHandler, UserExportResult, MS_PER_DAY, PLATFORM_QUEUE_CONCURRENCY, PLATFORM_JOB_HANDLERS (+8 more)

### Community 56 - "data-export.service.ts"
Cohesion: 0.20
Nodes (11): DATA_EXPORT_FAILURE, DATA_EXPORT_QUOTA_WINDOW_MS, DATA_EXPORT_STALE_MS, ExportRow, SELECT, ExportAlreadyRunningException, ExportNotFoundException, ExportQuotaExceededException (+3 more)

### Community 57 - "EditProfileScreen.tsx"
Cohesion: 0.13
Nodes (20): SKIN_TONES, SkinTone, updateStoredUser(), profileApi, SkinToneSwatches(), SkinToneSwatchesProps, useStyles, useAccount() (+12 more)

### Community 58 - "compilerOptions"
Cohesion: 0.18
Nodes (10): compilerOptions, allowJs, jsx, module, moduleResolution, plugins, display, extends (+2 more)

### Community 59 - "exclude"
Cohesion: 0.18
Nodes (10): ./packages/config/typescript/base.json, .turbo, compilerOptions, noEmit, exclude, extends, dist, .expo (+2 more)

### Community 60 - "avatar.controller.ts"
Cohesion: 0.07
Nodes (24): ApiConsumes, getTraceId(), reportUnexpectedError(), AvatarController, ApiAcceptedResponse, ApiBearerAuth, ApiOkResponse, ApiOperation (+16 more)

### Community 61 - "StorageService"
Cohesion: 0.07
Nodes (15): assertUsablePrefix(), requireConfig(), S3_CLIENT, StorageService, StoredObject, Inject, Injectable, makeMulterFile() (+7 more)

### Community 62 - "AI Worker Service — Python FastAPI (serendeva-ai, separate droplet)"
Cohesion: 0.13
Nodes (16): Fashion Intelligence Model (FIM), Cross-Host Worker Communication (two droplets, HMAC callback signature), Infrastructure Security (network, firewall, SSH), AI Worker Service — Python FastAPI (serendeva-ai, separate droplet), API Gateway — NestJS (TypeScript), How the worker reports back (QueueEvents primary, signed webhook fallback), Garment Upload Flow (data flow diagram), Modular Monolith + one detached AI worker topology (+8 more)

### Community 63 - "Phase 1 — Core consumer backend (in progress)"
Cohesion: 0.20
Nodes (10): Account-Flow Tokens & Brute-Force Defense (reset/verify tokens, throttling), API Security Middleware Pipeline (helmet, CORS, ValidationPipe), Input Validation (Zod + class-validator, magic-byte sniffing, sharp re-encode), JWT Token Strategy (access 15m / refresh 7d, rotation + family reuse detection), OAuth 2.0 Google Sign-In (server-side verifyIdToken, OAuthAccount link), Rate Limiting (auth 5/min, upload 10/min, read 100/min, AI 20/min, B2B 1000/min), Auth module status (register/login/refresh/verify/reset — done, e2e-verified), Phase 1 — Core consumer backend (in progress) (+2 more)

### Community 64 - "realtime.gateway.ts"
Cohesion: 0.17
Nodes (8): PASSWORD_RESET_EVENT, PasswordResetEvent, USER_DEACTIVATED_EVENT, UserDeactivatedEvent, PushCleanupListener, Injectable, OnEvent, AuthenticatedSocketData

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

### Community 69 - "TryOnScreen.tsx"
Cohesion: 0.06
Nodes (61): Card(), useStyles, EmptyState(), useStyles, ScreenHeader(), useStyles, MATCH_SKELETON, OutfitCard() (+53 more)

### Community 70 - "JobStatusController"
Cohesion: 0.18
Nodes (10): JobStatusController, ApiBearerAuth, ApiOperation, ApiParam, ApiTags, Controller, Get, Param (+2 more)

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
Nodes (21): useAuthStore, FirstRunCheck(), FirstRunCheckProps, isOnMain(), OnboardingGate(), OnboardingScreen(), loadOnboardingSeen(), markOnboardingSeen() (+13 more)

### Community 77 - "GarmentDetailScreen.tsx"
Cohesion: 0.06
Nodes (71): LookPicker(), LookPickerProps, useStyles, WARDROBE_PAGE_SIZE, wardrobeApi, AddingNow(), AddingNowProps, AddingRow() (+63 more)

### Community 78 - "use-wardrobe.ts"
Cohesion: 0.09
Nodes (8): ApiClient, ApiClientError, ApiClientOptions, appendGarmentFields(), buildQuery(), createApiClient(), RequestBody, queryKeys

### Community 79 - "database/src/index.ts"
Cohesion: 0.05
Nodes (20): JobResultHandler, ATTEMPT_FAILED_MESSAGE, FailedAttempt, settleFailedAttempt(), AvatarResultHandler, Injectable, AvatarPhotos, AvatarGenerationInProgressException (+12 more)

### Community 80 - "useCalendar.ts"
Cohesion: 0.15
Nodes (24): queryClient, OutfitPickRowSkeleton(), patchSchedule(), refreshAfterRefusal(), removeIfThere(), repository, restore(), scheduleKey (+16 more)

### Community 81 - "ProfileScreen.tsx"
Cohesion: 0.07
Nodes (35): styles, ThemedStatusBar(), AppearanceState, INITIAL, isPreference(), loadAppearance(), setAppearance(), useAppearanceStore (+27 more)

### Community 82 - "schedule.controller.ts"
Cohesion: 0.08
Nodes (24): failure(), paginated(), success(), CreateScheduleEntryDto, ListScheduleQueryDto, ScheduleEntryResponseDto, ScheduleController, ApiBearerAuth (+16 more)

### Community 83 - "mobile/package.json"
Cohesion: 0.29
Nodes (6): engines, node, main, name, private, version

### Community 84 - "EventForm.tsx"
Cohesion: 0.16
Nodes (24): EventForm(), EventFormProps, OCCASIONS, useStyles, useCalendarEvent(), useDeleteEvent(), useSaveEvent(), AddEvent() (+16 more)

### Community 85 - "Mobile completion D: plan outfits, activity, wardrobe depth, insights, measure from photos"
Cohesion: 0.04
Nodes (47): 0. How the batches stack, 1. Facts from the repo that shape the plan, 2. Gaps audit (mechanical: every `### \`METHOD /path\`` in `docs/API_REFERENCE.md` searched for in `apps/mobile/src`; manually corrected where the search was naive), 3. Open decisions for the owner (not settleable from the repo), 4. Verification (what can and cannot be claimed), Batch 1: `plan-event` — plan an outfit for an event from the Calendar, Batch 2: `activity` — what we're working on, from `GET /jobs`, Batch 3a: `wardrobe-edit` — edit a garment (+39 more)

### Community 86 - "api/client.ts"
Cohesion: 0.08
Nodes (36): api, ApiAuthHandlers, authHandlers, buildUrl(), CLIENT_ERROR_CODES, InternalRequest, parse(), QueryValue (+28 more)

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

### Community 92 - "audit-app.ts"
Cohesion: 0.16
Nodes (10): Case, Json, Seed, Method, AuditApp, AuditAppOptions, AuditUser, bearer() (+2 more)

### Community 93 - "app/layout.tsx"
Cohesion: 0.33
Nodes (4): inter, metadata, playfair, Providers()

### Community 95 - "exclude"
Cohesion: 0.25
Nodes (7): exclude, extends, dist, node_modules, **/*.spec.ts, ./tsconfig.json, vitest.config.ts

### Community 96 - "RecommendationService"
Cohesion: 0.21
Nodes (5): utcDayStart(), RecommendationInputService, Injectable, RecommendationService, Injectable

### Community 97 - "AGENTS.md"
Cohesion: 0.22
Nodes (7): Authoritative Documentation, Commands, Conventions Quick Reference, Current State, graphify, Non-Obvious Rules (frequently violated), The Two-Repo Boundary (most important architectural fact)

### Community 98 - "Button"
Cohesion: 0.09
Nodes (30): Badge(), useStyles, Button(), useStyles, CAPTION_FORMAT, PlannedOutfitBlock(), PREVIEW, useStyles (+22 more)

### Community 99 - "Dilma — per-person workload (design system + admin module)"
Cohesion: 0.50
Nodes (4): Dilma — Frontend design lead + admin module (backend), Umaya — Backend (user/notification/outfit) + web auth + mockups, Dilma — per-person workload (design system + admin module), Umaya — per-person workload (user/notification/outfit)

### Community 101 - "google-calendar.client.ts"
Cohesion: 0.19
Nodes (11): CalendarConfig, eventsResponseSchema, eventTimeSchema, FetchFn, GOOGLE_CALENDAR_FETCH, GoogleEventListing, GoogleTokenSet, RawEvent (+3 more)

### Community 102 - "plan-outfit.test.tsx"
Cohesion: 0.14
Nodes (13): savedOutfitsFrom(), choose(), chooseDinner(), Element, FiberLike, keepOutfits(), localDay(), LONG (+5 more)

### Community 103 - "hasErrorCode"
Cohesion: 0.08
Nodes (28): hasErrorCode, IdempotencyConflictException, IdempotencyInProgressException, CalendarEventNotFoundException, CalendarEventReadOnlyException, GarmentNotReadyException, OutfitLimitExceededException, OutfitNotFoundException (+20 more)

### Community 104 - "backend.ts"
Cohesion: 0.07
Nodes (36): useLook(), calendarEvent(), Failure, FakeBackend, localTime(), ready(), RecordedRequest, savedMetrics() (+28 more)

### Community 105 - "mobile/app.config.ts"
Cohesion: 0.40
Nodes (4): AppEnv, config, envConfig, LINK_PATHS

### Community 106 - "wardrobe.test.tsx"
Cohesion: 0.10
Nodes (24): Register, routeConsentRefusal(), @tanstack/react-query, ConsentResumeTarget, navigationRef, localFiles(), cameraPermission(), fakeManipulator (+16 more)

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

### Community 111 - "try-on.service.ts"
Cohesion: 0.10
Nodes (24): ConcurrentRequestsException, JobAlreadyActiveException, JobQueueLimitException, TRY_ON_CLAIM_ATTEMPTS, TRY_ON_CLAIM_BACKOFF_MS, TRY_ON_ESTIMATED_SECONDS, TRY_ON_MAX_ACTIVE_PER_USER, TRY_ON_STALE_PROCESSING_MS (+16 more)

### Community 112 - "GoogleCalendarCard.tsx"
Cohesion: 0.23
Nodes (9): describeLastSync(), GoogleCalendarCard(), useStyles, useDisconnectGoogle(), useGoogleConnection(), useSyncGoogle(), ChangePlanError, describeCalendarError() (+1 more)

### Community 113 - "AssetsSweepOrphansHandler"
Cohesion: 0.36
Nodes (4): ago(), AssetsSweepOrphansHandler, Injectable, SweepScope

### Community 114 - "env.ts"
Cohesion: 0.33
Nodes (5): env, LinkExtra, resolveApiUrl(), resolveLinkPrefixes(), stripTrailingSlashes()

### Community 115 - "RootNavigator.tsx"
Cohesion: 0.06
Nodes (58): isApiError(), describePhotoError(), discardLocalFile(), ensureCameraPermission(), PHOTO_ERROR_MESSAGES, PhotoError, PhotoErrorReason, PhotoSource (+50 more)

### Community 116 - "outfit.controller.ts"
Cohesion: 0.11
Nodes (24): CreateOutfitDto, DailySuggestionsQueryDto, OutfitListQueryDto, WearOutfitDto, OutfitController, ApiAcceptedResponse, ApiBearerAuth, ApiCreatedResponse (+16 more)

### Community 118 - "vendor.ts"
Cohesion: 0.11
Nodes (22): item, CatalogItemResponse, catalogItemResponseSchema, CreateCatalogItemInput, createCatalogItemSchema, currencySchema, httpsUrlSchema, ListCatalogQuery (+14 more)

### Community 120 - "TryOnService"
Cohesion: 0.09
Nodes (18): ASSET_UPDATED_AT, GARMENT_PROCESSED_AT, garmentItem(), source(), Asset3D, buildTryOnInput(), canonicalJson(), ContractItem (+10 more)

### Community 121 - "r2-orphan-sweeper.service.ts"
Cohesion: 0.08
Nodes (24): OrphanSweepMode, parseOrphanSweepMode(), platformConfig, ORPHAN_BREAKER_MAX_RATIO, ORPHAN_BREAKER_MIN_SAMPLE, ORPHAN_DELETE_CHUNK, ORPHAN_MAX_DELETES_PER_RUN, ORPHAN_OBJECT_MIN_AGE_MS (+16 more)

### Community 122 - "data-export.assembler.ts"
Cohesion: 0.16
Nodes (11): DataExportAssembler, iso(), isoOrNull(), PageArgs, pick(), Injectable, DATA_EXPORT_MAX_ROWS_PER_SECTION, DATA_EXPORT_PAGE_SIZE (+3 more)

### Community 123 - "Dev-only local stack vs production Upstash Redis + Droplet A Postgres"
Cohesion: 0.67
Nodes (3): Dev-only local stack vs production Upstash Redis + Droplet A Postgres, Postgres Service (docker-compose), Redis Service (docker-compose)

### Community 134 - "Avatar Try-On Contract Design"
Cohesion: 0.29
Nodes (6): Avatar Try-On Contract Design, Cache Shape, Decisions, Preconditions For The Future Endpoint, Scope, Verification

### Community 136 - "UserController"
Cohesion: 0.13
Nodes (15): ApiBearerAuth, ApiOperation, ApiTags, Body, Controller, Delete, Get, HttpCode (+7 more)

### Community 137 - "useBodyDataConsent.ts"
Cohesion: 0.15
Nodes (10): ConsentRepositoryImpl, Account, hasBodyDataConsent(), ConsentRepository, GrantBodyDataConsentUseCase, WithdrawBodyDataConsentUseCase, accountKey, grantConsent (+2 more)

### Community 140 - "PushService"
Cohesion: 0.14
Nodes (8): PushNotifierService, Injectable, PushService, Inject, Injectable, JobEventsListener, Injectable, OnEvent

### Community 141 - "realtime.e2e-spec.ts"
Cohesion: 0.22
Nodes (6): Client, connect(), rawSocket(), Received, refusal(), User

### Community 142 - "CalendarEvent.ts"
Cohesion: 0.10
Nodes (16): CalendarRemoteDataSource, eventBody(), CalendarRepositoryImpl, toEvent(), toPlanned(), CalendarEvent, EventDraft, EventRange (+8 more)

### Community 143 - "BodyMetricsController"
Cohesion: 0.15
Nodes (12): BodyMetricsController, ApiBearerAuth, ApiOperation, ApiTags, Body, Controller, Delete, Get (+4 more)

### Community 144 - "sentry-scrub.ts"
Cohesion: 0.20
Nodes (22): ALLOWED_BREADCRUMB_DATA, ALLOWED_HEADERS, ALLOWED_TAGS, isRecord(), isSensitiveKey(), KEY_VALUE, METRIC_KEYS, PASSTHROUGH_FIELDS (+14 more)

### Community 147 - "CalendarScreen.tsx"
Cohesion: 0.19
Nodes (19): DayStrip(), describeDay(), useStyles, EventCard(), planCaption(), useStyles, CalendarScreen(), useStyles (+11 more)

### Community 149 - "Avatar"
Cohesion: 0.13
Nodes (10): AvatarRemoteDataSource, filePart(), AvatarRepositoryImpl, Avatar, BodyPhoto, BodyPhotos, AvatarRepository, CreateAvatarUseCase (+2 more)

### Community 150 - "BodyMetrics"
Cohesion: 0.14
Nodes (10): BodyMetricsRemoteDataSource, BodyMetricsRepositoryImpl, BodyMetrics, summarize(), BodyMetricsRepository, MeasurementsEditorProps, MeasurementsReadOnlyProps, MeasurementsSummary() (+2 more)

### Community 151 - "assets-sweep-orphans.handler.ts"
Cohesion: 0.08
Nodes (29): JobVerdict, SweepOrphansResult, daysBefore(), deleteInBatches(), JobsPruneHandler, JobsPruneResult, Injectable, UserPurgeResult (+21 more)

### Community 152 - "auth/index.ts"
Cohesion: 0.06
Nodes (65): FORBIDDEN, out, AuthNavigator(), AuthStackParamList, Stack, Input(), useStyles, AuthForm() (+57 more)

### Community 153 - "sentry.config.ts"
Cohesion: 0.23
Nodes (10): Env, nonEmpty(), parseSampleRate(), parseSentryEnv(), SentrySettings, initSentry(), buildSentryOptions(), SESSION_INTEGRATIONS (+2 more)

### Community 154 - "jest.setup.ts"
Cohesion: 0.08
Nodes (9): FakeSocket, MockDirectory, MockFile, mockFiles, MockHandler, mockPushResponseListeners, mockSecureItems, mockSockets (+1 more)

### Community 157 - "JobResultService"
Cohesion: 0.06
Nodes (20): JobResultService, Injectable, InternalCallbackGuard, Injectable, JobsController, ResultEnvelopeDto, ApiExcludeController, ApiOperation (+12 more)

### Community 158 - "RealtimeGateway"
Cohesion: 0.08
Nodes (19): AccessClaims, RealtimeAuthService, RealtimeIdentity, RealtimeUnauthorizedException, Injectable, MAX_SOCKETS_PER_USER, RealtimeGateway, OnEvent (+11 more)

### Community 160 - "sentry-pipeline.spec.ts"
Cohesion: 0.16
Nodes (10): sentry, BoomController, envelopes, rawEvents, SENTINELS, Body, Controller, Post (+2 more)

### Community 162 - "GoogleCalendarSyncService"
Cohesion: 0.22
Nodes (3): GoogleCalendarSyncService, Injectable, TokenCipher

### Community 164 - "activity.test.tsx"
Cohesion: 0.19
Nodes (18): ago(), endedJob(), jobRow(), JobsWorld, newestFirst(), routeJobs(), seedJobs(), failed() (+10 more)

### Community 165 - "calendar.ts"
Cohesion: 0.06
Nodes (32): ApiError, ErrorResponse, PaginationMeta, PaginationQuery, paginationQuerySchema, SuccessResponse, CALENDAR_EVENT_SOURCE, CalendarConnectionStatus (+24 more)

### Community 166 - "data-export.e2e-spec.ts"
Cohesion: 0.19
Nodes (6): Injectable, UserPurgeHandler, Account, FakeBucket, newAccount(), WAIT

### Community 167 - "jobs.service.ts"
Cohesion: 0.07
Nodes (20): JobNotFoundException, JobRow, JobViewService, PLATFORM_ERROR_MESSAGES, Projector, storedRecommendationSchema, toError(), Injectable (+12 more)

### Community 168 - "push.test.tsx"
Cohesion: 0.10
Nodes (24): LIVE_SAFETY_POLL_MS, BANNER_VISIBLE_MS, acceptConnection(), dropConnection(), FakeSocket, handshakeToken(), lastSocket(), serverEmits() (+16 more)

### Community 170 - "outfit-wear.service.ts"
Cohesion: 0.12
Nodes (13): isForeignKeyViolation(), isSerializationFailure(), isUniqueViolation(), ENTRY_SELECT, EntryRow, OutfitWearService, toEntry(), Injectable (+5 more)

### Community 173 - "VerificationService"
Cohesion: 0.18
Nodes (6): generateToken(), hashToken(), resetKey(), Injectable, VerificationService, verifyKey()

### Community 174 - "BodyMeasurementsScreen.tsx"
Cohesion: 0.20
Nodes (13): MeasurementsReadOnly(), useStyles, metricsKey, repository, useBodyMetrics(), useDeleteBodyMetrics(), BodyMeasurementsScreen(), FIELD_PLACEHOLDERS (+5 more)

### Community 178 - "AvatarScene.tsx"
Cohesion: 0.26
Nodes (10): AvatarModel(), AvatarRotation, AvatarScene(), AvatarSceneProps, approach(), AVATAR_HEIGHT, Bounds, Fit (+2 more)

### Community 179 - "google-calendar-sync.service.ts"
Cohesion: 0.08
Nodes (20): CalendarSyncFailedException, CalendarSyncNotConfiguredException, CallbackReason, differs(), SyncedFields, GOOGLE_CALENDAR_SCOPE, GoogleAuthorizationError, GoogleCalendarEvent (+12 more)

### Community 180 - "avatar-try-on.http.spec.ts"
Cohesion: 0.07
Nodes (25): ERROR_CODES, ErrorCode, AllExceptionsFilter, safeMessage(), stackForLog(), ZodIssueLike, FakeRes, PrismaClientKnownRequestError (+17 more)

### Community 181 - "auth.store.ts"
Cohesion: 0.13
Nodes (18): authApi, TokenPair, AuthState, bootstrapSession(), clearSession(), completeAccountDeletion(), completePasswordChange(), endSession() (+10 more)

### Community 182 - "notifications/index.ts"
Cohesion: 0.17
Nodes (15): routeForAction(), clearNotifications(), dismiss(), InAppNotification, NotificationQueue, notify(), useNotificationQueue, NotificationAction (+7 more)

### Community 183 - "MeasurementsEditor.tsx"
Cohesion: 0.15
Nodes (23): fieldLabel(), METRIC_FIELDS, MetricField, MetricKey, EMPTY_DRAFT, MetricErrors, MetricsDraft, MetricsPlan (+15 more)

### Community 184 - "recommendation.service.ts"
Cohesion: 0.07
Nodes (31): JOB_ENDED_EVENT, JobEndedEvent, DOMAIN_EVENT_BY_JOB_TYPE, HandleOutcome, OUTFIT_SELECT, Job, SuggestedItem, DAILY_ENTITY_ID (+23 more)

### Community 186 - "useTryOn.ts"
Cohesion: 0.24
Nodes (10): pollInterval(), TryOnResult, MAX_RENDER_WAIT_MS, pollDelayWhileRendering(), RENDER_POLL_MS, repository, TryOnState, useTryOn() (+2 more)

### Community 187 - "realtime.ts"
Cohesion: 0.18
Nodes (15): WS_EVENTS, WsEvent, isRealtimeEventPayload(), WS_AUTH_REFUSED_CODE, WS_CONNECTION_EVENTS, WS_PAYLOAD_SCHEMAS, WsEventPayloads, WsJobFailed (+7 more)

### Community 190 - "wardrobe.controller.ts"
Cohesion: 0.12
Nodes (16): IdempotencyInterceptor, Injectable, Idempotent(), handler, OpenController, ThingsController, Body, Controller (+8 more)

### Community 191 - "preferences.ts"
Cohesion: 0.17
Nodes (15): GARMENT_STYLE, GarmentStyle, dislikedColorSchema, dislikedColorsSchema, MAX_DISLIKED_COLORS, MAX_PREFERRED_STYLES, parsePreferenceValues(), parseStoredPreferences() (+7 more)

### Community 192 - "wordmark.tsx"
Cohesion: 0.20
Nodes (6): dynamic, dynamic, AuthForm(), ButtonLink(), Wordmark(), WordmarkProps

### Community 193 - "idempotency.service.ts"
Cohesion: 0.18
Nodes (10): COMPLETE_IF_OWNER_SCRIPT, DELETE_IF_EQUALS_SCRIPT, IDEMPOTENCY_DONE_TTL_S, IDEMPOTENCY_IN_PROGRESS_TTL_S, IDEMPOTENCY_REDIS_TIMEOUT_MS, parseStored(), RELEASE_IF_OWNER_SCRIPT, Stored (+2 more)

### Community 195 - "IdempotencyService"
Cohesion: 0.35
Nodes (6): describe(), idempotencyRedisKey(), IdempotencyService, ownerNeedle(), Injectable, withTimeout()

### Community 196 - "renderSignedInApp"
Cohesion: 0.10
Nodes (14): App(), resetAppearanceForTests(), resetAuthForTests(), mockUseFonts, renderSignedInApp(), TEST_USER, READY_AVATAR, TEST_PASSWORD (+6 more)

### Community 197 - "idempotency.interceptor.ts"
Cohesion: 0.20
Nodes (13): canonicalJson(), collectUploadedFiles(), fingerprintRequest(), isUpload(), parseIdempotencyKey(), sha256(), toUploaded(), UploadedFile (+5 more)

### Community 233 - "realtimeClient.ts"
Cohesion: 0.09
Nodes (21): Check, CHECKS, isEntityId(), isEventPayload(), isString(), JobCompletedEvent, JobFailedEvent, JobProgressEvent (+13 more)

### Community 234 - "Production-Readiness Plan v2 (DRAFT — awaiting team approval)"
Cohesion: 0.12
Nodes (16): 1. Gap list, 2. Per-member plan, 3. Milestones & gates, 4. Working rules, 5. Cut lines (in order, apply at gates), 6. Risks, 7. Decisions recorded (2026-10-18, Dimath), 8. iOS build path (decided 2026-10-18) (+8 more)

### Community 257 - "ScheduleService"
Cohesion: 0.26
Nodes (6): ScheduleEntryRow, CreateScheduleResult, ScheduleService, toDbDate(), Injectable, Opts

### Community 261 - "data-isolation.e2e-spec.ts"
Cohesion: 0.17
Nodes (12): CANARIES, GOOGLE_ENC, METRICS, Recorded, captureLogs(), LogCapture, expectNoSecrets(), findSecretKeys() (+4 more)

### Community 266 - "routes.e2e.mjs"
Cohesion: 0.40
Nodes (3): nextBin, require, routes

### Community 267 - "notifications/push.ts"
Cohesion: 0.19
Nodes (23): clearStoredPushToken(), foregroundBehaviour(), getPushPermission(), hasRegisteredPushToken(), isPushOptedOut(), listenToPush(), load(), NotificationsModule (+15 more)

### Community 268 - "outfit.module.ts"
Cohesion: 0.12
Nodes (8): OutfitModule, Module, OutfitService, Injectable, OutfitRow, OutfitViewService, Signer, Injectable

### Community 287 - "calendar.module.spec.ts"
Cohesion: 0.11
Nodes (16): CalendarModule, Module, GoogleCallbackQueryDto, googleCallbackQuerySchema, GoogleCalendarCallbackController, ApiOperation, ApiTags, Controller (+8 more)

### Community 289 - "types/src/index.ts"
Cohesion: 0.12
Nodes (16): AvatarResponse, AvatarStatus, JOB_NOTIFICATION_COPY, JobNotificationCopy, JobOutcome, OUTFIT_SUGGESTIONS_COPY, EXPO_PUSH_TOKEN_PATTERN, expoPushTokenSchema (+8 more)

### Community 290 - "wardrobe.service.ts"
Cohesion: 0.07
Nodes (20): ALLOWED_FORMATS, isAllowedFormat(), SanitizedFormat, sanitizeImage(), validateUpload(), FileTooLargeException, InvalidFileTypeException, GARMENT_RESPONSE_SELECT (+12 more)

### Community 291 - "GoogleAuthService"
Cohesion: 0.12
Nodes (9): isRecordNotFound(), AuthService, Injectable, GoogleAuthService, isUniqueConstraintViolation(), Injectable, LOGIN_FAIL_KEY(), PasswordChangeService (+1 more)

### Community 292 - "notification.module.ts"
Cohesion: 0.12
Nodes (17): JobsModule, Module, NotificationModule, Module, ExpoPushTransport, responseSchema, LoggerPushTransport, DEVICE_NOT_REGISTERED (+9 more)

### Community 293 - "PrismaService"
Cohesion: 0.05
Nodes (39): PrismaService, Injectable, AccessPayload, AccountDeletionService, Injectable, BODY_METRICS_SELECT, BodyMetricsRow, BodyMetricsService (+31 more)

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

### Community 302 - "jobs.ts"
Cohesion: 0.25
Nodes (9): JobType, JobStatus, JOB_STATUS_FILTER, JobError, JobListQuery, jobListQuerySchema, JobResponse, JobResultView (+1 more)

### Community 303 - "PreferencesController"
Cohesion: 0.15
Nodes (11): PreferencesController, ApiBearerAuth, ApiOperation, ApiTags, Body, Controller, Get, HttpCode (+3 more)

### Community 304 - "Séréndeva API Reference (implemented endpoints)"
Cohesion: 0.22
Nodes (9): 10. Enum reference, 11. Error codes, 12. Documented but not implemented yet, 1. Conventions, Contents, `DELETE /notifications/push-tokens` 🔒, `POST /notifications/push-tokens` 🔒, Push notifications (+1 more)

### Community 305 - "Review Focus"
Cohesion: 0.15
Nodes (12): Design decisions (spec gaps — my calls), Global Constraints, Review Focus, Socket.io Realtime Gateway Implementation Plan, Task 1: Shared realtime payload schemas, Task 2: Dependencies, adapter, bootstrap, Task 3: Handshake authentication, Task 4: Gateway (rooms, cap, expiry) (+4 more)

### Community 306 - "Learning Progress"
Cohesion: 0.15
Nodes (12): Controlling time and inputs in tests, Documenting a contract, Domain events and transaction timing (job.ended), End-to-end testing of realtime (negative assertions), Integration and live smoke (2026-10-23), Learning Progress, Mobile + backend completion run (2026-10-23), Mobile wiring session (2026-10-23) (+4 more)

### Community 307 - "eventDays.ts"
Cohesion: 0.27
Nodes (10): DAYS_SHOWN, dateToPlan(), DAY_PARTS, eventDaysInZone(), EventSpan, formatterFor(), formatters, nextDayKey() (+2 more)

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

### Community 312 - "route-inventory.e2e-spec.ts"
Cohesion: 0.13
Nodes (12): ROLES_KEY, RolesGuard, Injectable, asArray(), DEFAULT_THROTTLE_OK, DiscoveredRoute, discoverRoutes(), Guard (+4 more)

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

### Community 317 - "schedule.e2e-spec.ts"
Cohesion: 0.25
Nodes (3): day(), unthrottled, User

### Community 318 - ".key"
Cohesion: 0.25
Nodes (4): namesIn(), makeStorage(), renderTabBar(), Tab

### Community 319 - "Séréndeva — Design System & UI/UX Guidelines ("Atelier")"
Cohesion: 0.20
Nodes (10): 0. TL;DR for AI agents (read this if nothing else), 10. Implementation rules (how code must be written), 11. Definition of Done for any UI change, 12. Governance, 1. Brand & personality, 2. Principles (decision rules when the guide is silent), 6. Screen anatomy & navigation patterns, 8. Voice & microcopy (+2 more)

### Community 320 - "scripts"
Cohesion: 0.12
Nodes (15): description, main, name, private, scripts, build, clean, dev (+7 more)

### Community 321 - ".request"
Cohesion: 0.15
Nodes (11): ApiConflictResponse, ApiNotFoundResponse, ApiTooManyRequestsResponse, ApiAcceptedResponse, ApiOkResponse, ApiOperation, Get, HttpCode (+3 more)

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
Cohesion: 0.21
Nodes (7): dynamic, AuthFormProps, CatalogDetail(), CatalogDetailProps, api, getAccessToken(), persistSession()

### Community 332 - "PushTokenService"
Cohesion: 0.11
Nodes (14): describe(), PushTokenController, ApiBearerAuth, ApiOperation, ApiTags, Body, Controller, Delete (+6 more)

### Community 333 - "3. Users (profile, consent, body metrics)"
Cohesion: 0.17
Nodes (12): 3. Users (profile, consent, body metrics), `DELETE /users/me` 🔒, `DELETE /users/me/body-metrics` 🔒, `GET /users/me` 🔒, `GET /users/me/body-metrics` 🔒, `GET /users/me/data-export` 🔒, `GET /users/me/preferences` 🔒, `PATCH /users/me` 🔒 (+4 more)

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

### Community 338 - "TokenService"
Cohesion: 0.07
Nodes (12): InvalidGoogleTokenException, InvalidRefreshTokenException, GOOGLE_REAUTH_MAX_AGE_S, GooglePayload, UserRow, AccessPayload, RefreshPayload, TokenPair (+4 more)

### Community 339 - "startOfDayInTimeZone"
Cohesion: 0.36
Nodes (5): startOfDayInTimeZone(), startOfNextDayInTimeZone(), timeZoneOffsetMs(), EventSpan, isDateWithinEvent()

### Community 340 - "theme.test.tsx"
Cohesion: 0.22
Nodes (7): ThemeProvider(), Box(), contrast(), luminance(), PAIRS, Probe(), useStyles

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

### Community 348 - "JwtStrategy"
Cohesion: 0.29
Nodes (3): JwtStrategy, Injectable, access

### Community 350 - "observability.module.ts"
Cohesion: 0.33
Nodes (5): ObservabilityModule, Module, SENTRY_FLUSH_TIMEOUT_MS, SentryLifecycle, Injectable

### Community 351 - "5. Avatar & try-on"
Cohesion: 0.40
Nodes (5): 5. Avatar & try-on, `DELETE /avatar` 🔒, `GET /avatar` 🔒, `POST /avatar` 🔒, `POST /avatar/try-on` 🔒

### Community 352 - "3. Design tokens (single source of truth)"
Cohesion: 0.40
Nodes (5): 3.1 Colour — "Ivory & Ink" with a champagne accent, 3.2 Typography, 3.3 Spacing, layout, radius, elevation, motion, z-index, 3.4 Swatch palettes (user data, outside `Colours`), 3. Design tokens (single source of truth)

### Community 353 - "5. Component kit"
Cohesion: 0.50
Nodes (4): 5.1 Core set (build in this order), 5.2 Buttons & copy, 5.3 Tables & data (portal), 5. Component kit

### Community 355 - "outfit-recommend.e2e-spec.ts"
Cohesion: 0.20
Nodes (3): Client, SuggestedOutfit, User

### Community 356 - "try-on.ts"
Cohesion: 0.24
Nodes (9): item, AvatarTryOnRequest, avatarTryOnRequestSchema, TRY_ON_OUTPUT, TRY_ON_POSE, TryOnOutput, TryOnPose, TryOnQueuedResponse (+1 more)

### Community 358 - "13. Screen inventory — every screen in Atelier"
Cohesion: 0.67
Nodes (3): 13.1 Web (`apps/web`), 13.2 Mobile (`apps/mobile`), 13. Screen inventory — every screen in Atelier

### Community 361 - "calendar.controller.ts"
Cohesion: 0.12
Nodes (14): CalendarService, GOOGLE_EVENT_EDITABLE_FIELDS, isRecordNotFound(), toDate(), Injectable, CalendarEventOutfitResponseDto, CalendarEventResponseDto, EVENT_OUTFIT_SELECT (+6 more)

### Community 362 - "DataExportController"
Cohesion: 0.22
Nodes (7): DataExportController, ApiBearerAuth, ApiTags, Controller, UseGuards, DataExportModule, Module

### Community 368 - "http-logger.config.ts"
Cohesion: 0.33
Nodes (7): BODY_METRIC_FIELDS, censor(), getHttpLogRedact(), getHttpLogRedactPaths(), redactSensitiveQuery(), SENSITIVE_QUERY_PARAMS, BODY_METRIC_FIELDS

### Community 369 - "Security audit: authorization, data isolation, API e2e (2026-10-23)"
Cohesion: 0.33
Nodes (5): Coverage map (route to test), Findings, Not checked / limits, Security audit: authorization, data isolation, API e2e (2026-10-23), What the tests prove

### Community 371 - "main.ts"
Cohesion: 0.44
Nodes (4): buildCorsOptions(), configureProxyTrust(), parseTrustProxyHops(), bootstrap()

### Community 372 - "style-preferences.test.tsx"
Cohesion: 0.36
Nodes (4): openProfile(), openScreen(), press(), puts()

### Community 375 - "Authentication Endpoints (§2)"
Cohesion: 0.33
Nodes (6): Authentication Endpoints (§2), Account Deletion Flow (§4), AuthEvent Model, OAuthAccount Model, RefreshToken Model, User Model

### Community 376 - "pg-restore-drill.sh"
Cohesion: 0.53
Nodes (5): cleanup(), count(), drop_drill_db(), q(), pg-restore-drill.sh script

### Community 383 - "classify-changes.sh"
Cohesion: 0.80
Nodes (4): emit(), has(), classify-changes.sh script, yes_if()

### Community 385 - "Schedule"
Cohesion: 0.50
Nodes (4): `DELETE /schedule/:id` 🔒, `GET /schedule` 🔒, `POST /schedule` 🔒, Schedule

### Community 387 - "9. Operational endpoints (not for clients)"
Cohesion: 0.50
Nodes (4): 9. Operational endpoints (not for clients), `GET /health`, `GET /health/ready`, `POST /internal/jobs/:jobId/callback`

### Community 399 - "socket-io.adapter.ts"
Cohesion: 0.60
Nodes (3): allowedSocketOrigins(), buildSocketServerOptions(), SocketIoAdapter

### Community 400 - "useAvatar.ts"
Cohesion: 0.18
Nodes (9): newIdempotencyKey(), isViewable(), GetAvatarModelUseCase, AVATAR_POLL_MS, avatarKey, createAvatar, getAvatarModel, repository (+1 more)

### Community 401 - "WhoAmIController"
Cohesion: 0.40
Nodes (4): Controller, Get, Req, WhoAmIController

### Community 411 - "Séréndeva Monorepo Folder Structure"
Cohesion: 0.50
Nodes (5): Séréndeva Monorepo Folder Structure, Séréndeva Mobile Architecture Document, CI Workflow, Deploy API Workflow, Deploy Web Workflow

### Community 414 - "FakeConfigModule"
Cohesion: 0.50
Nodes (4): FakeConfigModule, FakeJobsModule, Global, Module

### Community 416 - "NotificationsRow.tsx"
Cohesion: 0.50
Nodes (4): PushSetting, NotificationsRow(), useStyles, VALUES

### Community 420 - "idempotency.module.ts"
Cohesion: 0.50
Nodes (3): IdempotencyModule, Global, Module

### Community 421 - "7. Jobs"
Cohesion: 0.50
Nodes (4): 7. Jobs, `GET /jobs` 🔒, `GET /jobs/:jobId` 🔒, Realtime push (Socket.io)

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
- **1649 isolated node(s):** `$schema`, `collection`, `sourceRoot`, `deleteOutDir`, `name` (+1644 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **109 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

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
- **Why does `PrismaService` connect `PrismaService` to `ScheduleService`, `data-isolation.e2e-spec.ts`, `UserController`, `EmailService`, `outfit.module.ts`, `realtime.e2e-spec.ts`, `assets-sweep-orphans.handler.ts`, `HealthService`, `auth.exceptions.ts`, `JobResultService`, `RealtimeGateway`, `calendar.module.spec.ts`, `push-token.controller.ts`, `app.module.ts`, `GoogleCalendarSyncService`, `GoogleAuthService`, `notification.module.ts`, `wardrobe.service.ts`, `data-export.e2e-spec.ts`, `GoogleCalendarClient`, `jobs.service.ts`, `outfit-wear.service.ts`, `VerificationService`, `QueueService`, `PreferencesController`, `google-calendar-sync.service.ts`, `avatar-try-on.http.spec.ts`, `platform.module.ts`, `recommendation.service.ts`, `data-export.service.ts`, `avatar-try-on.e2e-spec.ts`, `avatar.controller.ts`, `StorageService`, `schedule.e2e-spec.ts`, `idempotency.service.ts`, `PushTokenService`, `database/src/index.ts`, `TokenService`, `JwtStrategy`, `audit-app.ts`, `RecommendationService`, `outfit-recommend.e2e-spec.ts`, `hasErrorCode`, `calendar.controller.ts`, `avatar.e2e-spec.ts`, `CacheService`, `try-on.service.ts`, `DataExportService`, `TryOnService`, `r2-orphan-sweeper.service.ts`, `data-export.assembler.ts`?**
  _High betweenness centrality (0.096) - this node is a cross-community bridge._
- **Why does `day()` connect `schedule.e2e-spec.ts` to `useCalendar.ts`?**
  _High betweenness centrality (0.080) - this node is a cross-community bridge._
- **Why does `DayChoice()` connect `useCalendar.ts` to `schedule.e2e-spec.ts`?**
  _High betweenness centrality (0.080) - this node is a cross-community bridge._