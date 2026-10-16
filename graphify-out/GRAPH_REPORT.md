# Graph Report - Serendeva-Platform  (2026-08-22)

## Corpus Check
- 398 files · ~365,189 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 2120 nodes · 2786 edges · 298 communities (189 shown, 109 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 76 edges (avg confidence: 0.9)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `39756f14`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- CurrentUser
- GarmentResultHandler
- devDependencies
- scripts
- devDependencies
- scripts
- PrismaService
- tasks
- api-client/package.json
- config/package.json
- verification.service.ts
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
- hasErrorCode
- dependencies
- Dimath (Repo Lead)
- HealthService
- auth.exceptions.ts
- enums.ts
- compilerOptions
- Séréndeva API Design
- Séréndeva Platform Code Architecture (8/10 rating, Phase 0 snapshot)
- app.module.ts
- config.module.ts
- api/tsconfig.json
- devDependencies
- OutfitCombination
- mobile/tsconfig.json
- StorageService (R2 upload pipeline)
- compilerOptions
- StorageService
- BodyMeasurements
- TryOnResult
- web/tsconfig.json
- base.js
- serendeva-platform repository (TypeScript Turborepo)
- Deployment Architecture (Droplet A App / Droplet B AI)
- avatar.service.ts
- AuthNavigator.tsx
- Decision: Adopt Expo Prebuild over Bare RN CLI
- compilerOptions
- garment.ts
- Séréndeva — AI-Powered Digital Wardrobe & Fashion Intelligence Platform
- RootNavigator.tsx
- native/index.ts
- Séréndeva Security Architecture (root doc)
- Stage 1 — Personal Closet Digitization (MVP)
- image-sanitizer.ts
- TokenService
- TabNavigator.tsx
- compilerOptions
- exclude
- AvatarService
- .create
- AI Worker Service — Python FastAPI (serendeva-ai, separate droplet)
- Phase 1 — Core consumer backend (in progress)
- job-result.service.ts
- compilerOptions
- compilerOptions
- compilerOptions
- compilerOptions
- Séréndeva Monorepo Folder Structure
- QueueEventsListener
- dependencies
- Cross-Repo Contract JSON Schema Pipeline — Design
- Avatar Module — Design
- exclude
- scripts
- body-scan/index.ts
- wardrobe/index.ts
- use-wardrobe.ts
- database/src/client.ts
- core/index.ts
- profile/index.ts
- src/api.ts
- mobile/package.json
- api/client.ts
- Authentication Endpoints (§2)
- Biometric Data Isolation (SRS NFR-14, k-anonymity floor k=20)
- nest-cli.json
- Global Constraints
- Three-Layer Modular Mobile Architecture
- TimeoutInterceptor
- metro.config.js
- try-on/index.ts
- app/layout.tsx
- exclude
- VerificationService
- AGENTS.md
- avatar.controller.ts
- Dilma — per-person workload (design system + admin module)
- LoggingInterceptor
- TransformInterceptor
- CacheModule
- buildContractSchemaDocument
- .create
- mobile/app.config.ts
- Malan (Backend + Mobile RN)
- Standardized Response Format (§6)
- Why TanStack Query/Table (server-state standard, headless tables)
- AvatarResultHandler
- Registered User (The Consumer) — primary user class
- Epic 1: User Profile & Body Analysis (Stories 1.1-1.4)
- AuthUser
- WardrobeService
- wardrobe.controller.ts
- .callback
- expo-status-bar
- mobile/eslint.config.js
- AuthForm.tsx
- BodyScanBridge.ts
- OutfitCard.tsx
- TryOnResultCard.tsx
- ClothingCard.tsx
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
- GoogleAuthService
- JobResultService
- bullmq
- class-validator
- cookie-parser
- file-type
- google-auth-library
- helmet
- ioredis
- @nestjs/common
- @nestjs/config
- @nestjs/core
- @nestjs/event-emitter
- @nestjs/jwt
- @nestjs/passport
- nestjs-pino
- @nestjs/schedule
- @nestjs/swagger
- @nestjs/throttler
- nestjs-zod
- passport
- passport-jwt
- pino-http
- rxjs
- @serendeva/database
- @serendeva/utils
- sharp
- zod
- all-exceptions.filter.ts
- AI Microservice Layer (Python FastAPI, Trimesh/SMPL, Photoroom BG-removal, OpenAI metadata)
- expo-dev-client
- @aws-sdk/s3-request-presigner
- react
- react-native-reanimated
- react-native-screens
- @react-navigation/bottom-tabs
- @react-navigation/native-stack
- @serendeva/types
- zustand
- Payment.ts
- motion.ts
- BodyScanRemoteDataSource.ts
- OutfitLocalDataSource.ts
- OutfitRemoteDataSource.ts
- TryOnRemoteDataSource.ts
- next.config.ts
- auth-form.tsx
- Séréndeva Platform — Pull Request Tracker
- System Admin role (Web Portal)
- 16-Week Schedule (Phase 1: 12 dev + 4 test weeks)
- wardrobe.e2e-spec.ts
- app/page.tsx
- PrismaModule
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
- InternalCallbackGuard
- Bug Report Issue Template
- Chore Issue Template
- Feature Request Issue Template
- routes.e2e.mjs
- argon2
- http-logger.config.ts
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
- class-transformer
- QueueModule
- StorageModule
- NotificationModule
- UserModule
- VendorModule
- .onModuleDestroy
- JobsModule
- WardrobeModule

## God Nodes (most connected - your core abstractions)
1. `PrismaService` - 31 edges
2. `TokenService` - 23 edges
3. `hasErrorCode` - 21 edges
4. `scripts` - 19 edges
5. `AuthUser` - 18 edges
6. `AuthController` - 18 edges
7. `StorageService` - 17 edges
8. `JobResultService` - 16 edges
9. `CurrentUser` - 15 edges
10. `compilerOptions` - 15 edges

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
- None detected.

## Hyperedges (group relationships)
- **Cross-Repo Contract Change Governance** — github_issue_template_contract_change, github_pull_request_template, agents_contracts_and_events, packages_types_contracts_ts, agents_agent_guidelines [INFERRED 0.85]
- **Idempotent Job Result Handling Pattern** — agents_contracts_and_events_result_delivery, agents_api_design_internal_callback, agents_operations_and_reliability_job_lifecycle_dlq, agents_database_schema_processingjob [INFERRED 0.85]
- **Two-Repo Platform/AI Boundary Pattern** — agents_agent_guidelines_two_repo_boundary, agents_folder_structure_two_repo_scope_note, agents_contracts_and_events_queue_registry [INFERRED 0.85]
- **Two-Repo Boundary Pattern (serendeva-platform / serendeva-ai coupled via Redis+R2+contract)** — agents_repository_management_serendeva_platform_repo, agents_repository_management_serendeva_ai_repo, agents_system_architecture_ai_worker_service, claude_md_two_repo_boundary [INFERRED 0.85]
- **Séréndeva Platform Team Roster (Dimath, Chamath, Malan, Umaya, Dilma)** — agents_team_workload_dimath, agents_team_workload_chamath, agents_team_workload_malan, agents_team_workload_umaya, agents_team_workload_dilma [EXTRACTED 1.00]
- **SRS Authentication & Body-Profile Flow (user class + module + epic)** — serendeva_srs_3_fr_user_management_security_module, serendeva_srs_3_registered_user_consumer, serendeva_srs_3_epic1_user_profile_body_analysis [INFERRED 0.75]
- **Phase 1 16-Week Team Roster (Dimath, Chamath, Malan, Umaya, Dilma)** — docs_team_workload_dimath, docs_team_workload_chamath, docs_team_workload_malan, docs_team_workload_umaya, docs_team_workload_dilma [EXTRACTED 1.00]
- **Idempotent Job-Result Delivery Pipeline (QueueEvents + Signed HTTP Callback)** — docs_superpowers_plans_2026_07_31_wardrobe_module_jobresultservice, docs_superpowers_plans_2026_07_31_wardrobe_module_jobscontroller, docs_superpowers_plans_2026_07_31_wardrobe_module_queueeventslistener, docs_superpowers_plans_2026_07_31_wardrobe_module_garmentresulthandler, docs_superpowers_plans_2026_07_31_wardrobe_module_internalcallbackguard [EXTRACTED 1.00]
- **Email Verification + Password Reset Flow (Auth PR3)** — docs_superpowers_plans_2026_07_28_auth_verification_reset_verification_service_rewrite, docs_superpowers_plans_2026_07_28_auth_verification_reset_verify_email_endpoint, docs_superpowers_plans_2026_07_28_auth_verification_reset_resend_verification_endpoint, docs_superpowers_plans_2026_07_28_auth_verification_reset_forgot_password_endpoint, docs_superpowers_plans_2026_07_28_auth_verification_reset_reset_password_endpoint [EXTRACTED 1.00]

## Communities (298 total, 109 thin omitted)

### Community 0 - "CurrentUser"
Cohesion: 0.17
Nodes (13): CurrentUser, GarmentResponseDto, ApiOperation, ApiTags, Body, Controller, Delete, Get (+5 more)

### Community 2 - "devDependencies"
Cohesion: 0.04
Nodes (48): description, devDependencies, eslint, @nestjs/cli, @nestjs/testing, pino-pretty, prettier, @serendeva/config (+40 more)

### Community 3 - "scripts"
Cohesion: 0.04
Nodes (45): @commitlint/cli, @commitlint/config-conventional, husky, lint-staged, description, devDependencies, @commitlint/cli, @commitlint/config-conventional (+37 more)

### Community 4 - "devDependencies"
Cohesion: 0.04
Nodes (45): dependencies, next, react, react-dom, @serendeva/api-client, @serendeva/types, @serendeva/utils, @tanstack/react-query (+37 more)

### Community 5 - "scripts"
Cohesion: 0.05
Nodes (41): dotenv, dependencies, pg, @prisma/adapter-pg, @prisma/client, description, devDependencies, dotenv (+33 more)

### Community 6 - "PrismaService"
Cohesion: 0.11
Nodes (9): PrismaService, Injectable, GooglePayload, UserRow, AccessPayload, RefreshPayload, TokenPair, UserRow (+1 more)

### Community 7 - "tasks"
Cohesion: 0.06
Nodes (37): ^build, DATABASE_URL, **/.env.*local, INTERNAL_SERVICE_SECRET, !.next/cache/**, R2_ACCESS_KEY_ID, R2_BUCKET_NAME, R2_ENDPOINT (+29 more)

### Community 8 - "api-client/package.json"
Cohesion: 0.06
Nodes (35): dependencies, @serendeva/types, description, devDependencies, eslint, prettier, react, @serendeva/config (+27 more)

### Community 9 - "config/package.json"
Cohesion: 0.07
Nodes (28): eslint-config-prettier, @eslint/js, eslint-plugin-react-hooks, globals, @next/eslint-plugin-next, dependencies, eslint-config-prettier, @eslint/js (+20 more)

### Community 10 - "verification.service.ts"
Cohesion: 0.12
Nodes (9): CacheService, Injectable, EMAIL_SERVICE, EmailService, LoggerEmailService, Injectable, PasswordService, Injectable (+1 more)

### Community 11 - "contracts.ts"
Cohesion: 0.07
Nodes (41): ContractSchemaDocument, JSON_SCHEMA_OPTIONS, AvatarGenerateData, avatarGenerateDataSchema, AvatarGenerateResult, avatarGenerateResultSchema, AvatarRenderTryOnData, avatarRenderTryOnDataSchema (+33 more)

### Community 12 - "AuthService (register/login orchestration)"
Cohesion: 0.12
Nodes (27): AuthController, AuthEvent Prisma model (audit trail), AuthModule (NestJS), AuthService (register/login orchestration), EmailService port / LoggerEmailService, JwtStrategy (passport-jwt), Adopt nestjs-zod globally, drop hand-rolled ZodValidationPipe, PasswordService (Argon2id) (+19 more)

### Community 13 - "design-system/index.ts"
Cohesion: 0.19
Nodes (16): Badge(), BadgeProps, styles, Button(), ButtonProps, styles, Card(), CardProps (+8 more)

### Community 14 - "types/package.json"
Cohesion: 0.06
Nodes (34): ajv, dependencies, zod, description, devDependencies, ajv, eslint, prettier (+26 more)

### Community 15 - "auth.controller.ts"
Cohesion: 0.11
Nodes (26): AuthController, RequestWithCookies, ApiOperation, ApiTags, Body, Controller, HttpCode, Post (+18 more)

### Community 16 - "Avatar Module Implementation Plan"
Cohesion: 0.17
Nodes (11): Avatar Module Implementation Plan, Global Constraints, Task 1: Create branch + add `AVATAR_NOT_FOUND` error code to the registry doc, Task 2: `avatar.exceptions.ts`, Task 3: `AvatarResponseDto`, Task 4: `AvatarResultHandler` (`avatar:generate`), Task 5: `AvatarService`, Task 6: `AvatarController` + `AvatarModule` (+3 more)

### Community 17 - "compilerOptions"
Cohesion: 0.09
Nodes (21): compilerOptions, declaration, esModuleInterop, forceConsistentCasingInFileNames, incremental, isolatedModules, lib, module (+13 more)

### Community 18 - "user.ts"
Cohesion: 0.09
Nodes (21): AuthResponse, authResponseSchema, GoogleAuthInput, googleAuthSchema, hexColor, LoginInput, loginSchema, PublicUser (+13 more)

### Community 19 - "ui/package.json"
Cohesion: 0.09
Nodes (21): description, devDependencies, eslint, prettier, @serendeva/config, typescript, eslint, prettier (+13 more)

### Community 20 - "utils/package.json"
Cohesion: 0.09
Nodes (21): description, devDependencies, eslint, prettier, @serendeva/config, typescript, eslint, prettier (+13 more)

### Community 21 - "hasErrorCode"
Cohesion: 0.16
Nodes (7): hasErrorCode, JobQueueLimitException, InvalidFileTypeException, AvatarGenerationInProgressException, AvatarNotFoundException, GarmentLimitExceededException, GarmentNotFoundException

### Community 22 - "dependencies"
Cohesion: 0.11
Nodes (19): dependencies, expo, expo-constants, react-native, react-native-gesture-handler, react-native-safe-area-context, @react-navigation/native, @serendeva/api-client (+11 more)

### Community 23 - "Dimath (Repo Lead)"
Cohesion: 0.12
Nodes (19): admin module (ownership), auth module (ownership), auth + storage block almost everything else (dependency order), avatar module (ownership), Chamath (serendeva-ai Lead + iOS AR), Dilma (Frontend Design Lead + Some Backend), Dimath (Repo Lead), Native Android/iOS AR (ARCore/ARKit) (+11 more)

### Community 24 - "HealthService"
Cohesion: 0.17
Nodes (9): ApiExcludeController, HealthController, Controller, Get, HealthModule, Module, HealthService, ReadinessReport (+1 more)

### Community 25 - "auth.exceptions.ts"
Cohesion: 0.15
Nodes (6): EmailAlreadyRegisteredException, InvalidCredentialsException, InvalidGoogleTokenException, InvalidPasswordResetTokenException, InvalidRefreshTokenException, InvalidVerificationTokenException

### Community 26 - "enums.ts"
Cohesion: 0.13
Nodes (15): AvatarResponse, AUTH_EVENT_TYPE, AuthEventType, AVATAR_STATUS, AvatarStatus, CATALOG_EVENT_TYPE, CatalogEventType, GARMENT_STATUS (+7 more)

### Community 27 - "compilerOptions"
Cohesion: 0.12
Nodes (16): compilerOptions, baseUrl, declaration, emitDecoratorMetadata, experimentalDecorators, lib, module, moduleResolution (+8 more)

### Community 28 - "Séréndeva API Design"
Cohesion: 0.22
Nodes (16): Séréndeva Agent Guidelines, Two-Repo Boundary Rule, Séréndeva API Design, Internal Job Callback Endpoint (§10a), Séréndeva Code Standards, nestjs-zod Single Source of Validation Truth, Séréndeva Contracts, Events & Naming Registry, Séréndeva Data Lifecycle & Privacy Pipeline (+8 more)

### Community 29 - "Séréndeva Platform Code Architecture (8/10 rating, Phase 0 snapshot)"
Cohesion: 0.13
Nodes (16): Shared Packages (@serendeva/types, utils, config, database, api-client, ui), apps/mobile README — React Native CLI bootstrap guide (stale, pre-Expo-prebuild), Web components planned layout (ui/, layout/, catalog/, analytics/), apps/api — NestJS Backend (boot sequence, module tree), The Mobile App — Expo SDK 53 (placeholder screens), The Web App — Next.js 15 (B2B Portal, placeholder routes), Data Flow Patterns (sync request, async job, orchestration), Database Schema (23 tables) (+8 more)

### Community 30 - "app.module.ts"
Cohesion: 0.12
Nodes (14): AdminModule, Module, AnalyticsModule, Module, AuthModule, Module, AvatarModule, Module (+6 more)

### Community 31 - "config.module.ts"
Cohesion: 0.19
Nodes (8): appConfig, ConfigModule, Module, databaseConfig, googleConfig, jwtConfig, redisConfig, storageConfig

### Community 32 - "api/tsconfig.json"
Cohesion: 0.13
Nodes (14): compilerOptions, baseUrl, outDir, types, exclude, extends, include, dist (+6 more)

### Community 33 - "devDependencies"
Cohesion: 0.13
Nodes (15): devDependencies, eslint, eslint-config-expo, jest, jest-expo, @types/jest, @types/react, typescript (+7 more)

### Community 34 - "OutfitCombination"
Cohesion: 0.28
Nodes (5): OutfitRepositoryImpl, OutfitCombination, OutfitItem, OutfitRepository, ScoreOutfitUseCase

### Community 35 - "mobile/tsconfig.json"
Cohesion: 0.13
Nodes (14): compilerOptions, strict, types, exclude, extends, include, expo, **/node_modules (+6 more)

### Community 36 - "StorageService (R2 upload pipeline)"
Cohesion: 0.15
Nodes (15): Fail loud on missing R2 config at boot, image-sanitizer.ts (validateUpload/sanitizeImage), S3_CLIENT DI token, FileTooLargeException / InvalidFileTypeException, StorageService (R2 upload pipeline), Garment/job quota limits (500 garments, 5 active jobs, OPERATIONS_AND_RELIABILITY.md §5), GarmentResultHandler (implements garment:process results), InternalCallbackGuard (HMAC signature verify) (+7 more)

### Community 37 - "compilerOptions"
Cohesion: 0.13
Nodes (14): compilerOptions, declaration, jsx, lib, module, moduleResolution, noEmit, display (+6 more)

### Community 38 - "StorageService"
Cohesion: 0.18
Nodes (7): requireConfig(), S3_CLIENT, StorageService, Inject, Injectable, makeMulterFile(), makeValidJpegFile()

### Community 39 - "BodyMeasurements"
Cohesion: 0.31
Nodes (4): BodyScanRepositoryImpl, BodyMeasurements, BodyScanRepository, ProcessBodyScanUseCase

### Community 40 - "TryOnResult"
Cohesion: 0.31
Nodes (4): TryOnRepositoryImpl, TryOnResult, TryOnRepository, GenerateTryOnUseCase

### Community 41 - "web/tsconfig.json"
Cohesion: 0.14
Nodes (13): compilerOptions, baseUrl, paths, plugins, exclude, extends, include, node_modules (+5 more)

### Community 42 - "base.js"
Cohesion: 0.14
Nodes (10): globals, prettier, tseslint, base, globals, nextPlugin, react, base (+2 more)

### Community 43 - "serendeva-platform repository (TypeScript Turborepo)"
Cohesion: 0.17
Nodes (13): Branch Protection Rules, Branching Strategy (trunk-friendly GitFlow-lite), CI/CD Workflows (per repo), CODEOWNERS auto-request reviewers, Contract Versioning (SemVer: additive-only preferred, contractVersion field), Cross-Repo Contract Management (the one boundary that matters), Issues & Project Management (SEV-NNN key), Rollout Order for Breaking Contract Change (5-step dance) (+5 more)

### Community 44 - "Deployment Architecture (Droplet A App / Droplet B AI)"
Cohesion: 0.17
Nodes (13): Deployment Architecture (Droplet A App / Droplet B AI), PostgreSQL (self-hosted, via Prisma), Why self-hosted PostgreSQL (Neon cold-starts dropped), Infrastructure & Cost Projection (Stage 1 ~$48/mo dev, Stage 2 ~$479-719/mo), Changelog: DB switched from Neon to self-hosted PostgreSQL, Root Commands (pnpm dev/build/lint/test/db:*), docker-compose.prod.yml: api service (docker/api.Dockerfile), docker-compose.prod.yml: nginx service (reverse proxy, ports 80/443) (+5 more)

### Community 45 - "avatar.service.ts"
Cohesion: 0.24
Nodes (3): QueueService, Injectable, AvatarPhotos

### Community 46 - "AuthNavigator.tsx"
Cohesion: 0.24
Nodes (7): AuthNavigator(), AuthStackParamList, Stack, authApi, useAuth(), LoginScreen(), RegisterScreen()

### Community 47 - "Decision: Adopt Expo Prebuild over Bare RN CLI"
Cohesion: 0.18
Nodes (13): Migration Checklist (Docs/Config/Verify), Expo SDK 57 / RN 0.86.0 (verified ground-truth versions), Locked Decisions: Expo prebuild foundation, New Arch, Expo Modules API, React Navigation, in-app design-system, jest, app.config.ts env, Mobile Migration Work Log: Bare RN CLI to Expo Prebuild, Bare React Native CLI, Decision: Adopt Expo Prebuild over Bare RN CLI, Expo Modules API (Swift/Kotlin, New Arch), Expo Prebuild (Continuous Native Generation) (+5 more)

### Community 48 - "compilerOptions"
Cohesion: 0.15
Nodes (12): compilerOptions, lib, module, moduleResolution, outDir, rootDir, extends, include (+4 more)

### Community 49 - "garment.ts"
Cohesion: 0.13
Nodes (17): GARMENT_CATEGORY, GARMENT_STYLE, GarmentCategory, GarmentStatus, GarmentStyle, Season, booleanish, CreateGarmentInput (+9 more)

### Community 50 - "Séréndeva — AI-Powered Digital Wardrobe & Fashion Intelligence Platform"
Cohesion: 0.18
Nodes (12): Brand Partner role (Web Portal), Fashion AI Model (hybrid CF + content-based + context-aware), Occasion Paralysis problem, Revenue Model (commissions, FIM API licensing, subscriptions), Séréndeva — AI-Powered Digital Wardrobe & Fashion Intelligence Platform, Size Uncertainty problem (30-40% return rate), Stage 2 — B2B Fashion Intelligence Platform, Vendor Disconnect problem (+4 more)

### Community 51 - "RootNavigator.tsx"
Cohesion: 0.24
Nodes (7): App(), styles, RootNavigator(), RootStackParamList, Stack, AuthState, useAuthStore

### Community 52 - "native/index.ts"
Cohesion: 0.36
Nodes (6): CameraBridge, GlassBridge, HapticsBridge, PaymentsBridge, NativeBridgeResult, NativeModule

### Community 53 - "Séréndeva Security Architecture (root doc)"
Cohesion: 0.16
Nodes (15): Job Payload Contract Envelope (§3), BullMQ Queue & Job Registry (§2), R2 Object Key Scheme (§6), Idempotent Result Delivery State Machine (§4), The Photo Rule (§1), Retention Table (§3), Upload Ingestion Pipeline (§2), Avatar Model (+7 more)

### Community 54 - "Stage 1 — Personal Closet Digitization (MVP)"
Cohesion: 0.22
Nodes (10): 3D Generation from 2D Photos challenge, Real-Time AR Performance challenge (60 FPS, JSI native modules), Size Accuracy Problem (measurement + garment-fit simulation), Stage 1 — Personal Closet Digitization (MVP), Module Architecture (NestJS, Domain-Driven Design), Chamath — Leads serendeva-ai + iOS AR, Dimath — Repo lead, core backend, cross-repo contract, Android AR, Chamath — per-person workload (serendeva-ai + iOS AR) (+2 more)

### Community 55 - "image-sanitizer.ts"
Cohesion: 0.24
Nodes (6): ALLOWED_FORMATS, isAllowedFormat(), SanitizedFormat, sanitizeImage(), validateUpload(), FileTooLargeException

### Community 56 - "TokenService"
Cohesion: 0.17
Nodes (5): AuthService, LOGIN_FAIL_KEY(), Injectable, TokenService, Injectable

### Community 57 - "TabNavigator.tsx"
Cohesion: 0.25
Nodes (6): Tab, TabNavigator(), TabParamList, CalendarScreen(), useOutfitSuggestions(), OutfitsScreen()

### Community 58 - "compilerOptions"
Cohesion: 0.18
Nodes (10): compilerOptions, allowJs, jsx, module, moduleResolution, plugins, display, extends (+2 more)

### Community 59 - "exclude"
Cohesion: 0.18
Nodes (10): ./packages/config/typescript/base.json, .turbo, compilerOptions, noEmit, exclude, extends, dist, .expo (+2 more)

### Community 61 - ".create"
Cohesion: 0.29
Nodes (6): HttpCode, Post, Req, Throttle, UseInterceptors, UploadedFile

### Community 62 - "AI Worker Service — Python FastAPI (serendeva-ai, separate droplet)"
Cohesion: 0.17
Nodes (12): Fashion Intelligence Model (FIM), Cross-Host Worker Communication (two droplets, HMAC callback signature), Infrastructure Security (network, firewall, SSH), AI Worker Service — Python FastAPI (serendeva-ai, separate droplet), API Gateway — NestJS (TypeScript), How the worker reports back (QueueEvents primary, signed webhook fallback), Garment Upload Flow (data flow diagram), Modular Monolith + one detached AI worker topology (+4 more)

### Community 63 - "Phase 1 — Core consumer backend (in progress)"
Cohesion: 0.20
Nodes (10): Account-Flow Tokens & Brute-Force Defense (reset/verify tokens, throttling), API Security Middleware Pipeline (helmet, CORS, ValidationPipe), Input Validation (Zod + class-validator, magic-byte sniffing, sharp re-encode), JWT Token Strategy (access 15m / refresh 7d, rotation + family reuse detection), OAuth 2.0 Google Sign-In (server-side verifyIdToken, OAuthAccount link), Rate Limiting (auth 5/min, upload 10/min, read 100/min, AI 20/min, B2B 1000/min), Auth module status (register/login/refresh/verify/reset — done, e2e-verified), Phase 1 — Core consumer backend (in progress) (+2 more)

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

### Community 69 - "Séréndeva Monorepo Folder Structure"
Cohesion: 0.25
Nodes (9): Séréndeva Monorepo Folder Structure, packages/types Shared Package Layout, Séréndeva Mobile Architecture Document, Contract Change Issue Template, Pull Request Template, CI Workflow, Deploy API Workflow, Deploy Web Workflow (+1 more)

### Community 71 - "dependencies"
Cohesion: 0.22
Nodes (9): dependencies, @aws-sdk/client-s3, @nestjs/platform-express, reflect-metadata, @serendeva/types, @serendeva/types, @aws-sdk/client-s3, @nestjs/platform-express (+1 more)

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
Cohesion: 0.22
Nodes (9): scripts, android, dev, ios, lint, prebuild, start, test (+1 more)

### Community 76 - "body-scan/index.ts"
Cohesion: 0.33
Nodes (4): useBodyScan(), BodyScanCameraScreen(), BodyScanIntroScreen(), BodyScanResultScreen()

### Community 77 - "wardrobe/index.ts"
Cohesion: 0.33
Nodes (4): wardrobeApi, useWardrobe(), AddClothingScreen(), WardrobeScreen()

### Community 78 - "use-wardrobe.ts"
Cohesion: 0.09
Nodes (8): ApiClient, ApiClientError, ApiClientOptions, appendGarmentFields(), buildQuery(), createApiClient(), RequestBody, queryKeys

### Community 79 - "database/src/client.ts"
Cohesion: 0.33
Nodes (5): prisma, createPrismaAdapter(), getPrismaSingleton(), globalForPrisma, prisma

### Community 81 - "profile/index.ts"
Cohesion: 0.43
Nodes (3): profileApi, useProfile(), ProfileScreen()

### Community 82 - "src/api.ts"
Cohesion: 0.15
Nodes (6): ApiError, ErrorResponse, PaginationMeta, PaginationQuery, paginationQuerySchema, SuccessResponse

### Community 83 - "mobile/package.json"
Cohesion: 0.29
Nodes (6): engines, node, main, name, private, version

### Community 84 - "api/client.ts"
Cohesion: 0.39
Nodes (3): api, eventsApi, useEvents()

### Community 85 - "Authentication Endpoints (§2)"
Cohesion: 0.33
Nodes (6): Authentication Endpoints (§2), Account Deletion Flow (§4), AuthEvent Model, OAuthAccount Model, RefreshToken Model, User Model

### Community 86 - "Biometric Data Isolation (SRS NFR-14, k-anonymity floor k=20)"
Cohesion: 0.33
Nodes (6): Biometric Data Isolation (SRS NFR-14, k-anonymity floor k=20), Compliance Considerations (GDPR, CCPA, PDPA), Data Classification (Critical/Sensitive/Internal/Public), Encryption (TLS 1.3, disk-level DB, R2, AES-256-GCM field encryption), Non-Obvious Rules (frequently violated), NFR 7.9: Privacy & Ethics Requirements (NFR-26..NFR-28, AI explainability)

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
Cohesion: 0.40
Nodes (4): config, { getDefaultConfig }, path, workspaceRoot

### Community 95 - "exclude"
Cohesion: 0.25
Nodes (7): exclude, extends, dist, node_modules, **/*.spec.ts, ./tsconfig.json, vitest.config.ts

### Community 96 - "VerificationService"
Cohesion: 0.20
Nodes (6): generateToken(), hashToken(), resetKey(), Injectable, VerificationService, verifyKey()

### Community 97 - "AGENTS.md"
Cohesion: 0.22
Nodes (7): Authoritative Documentation, Commands, Conventions Quick Reference, Current State, graphify, Non-Obvious Rules (frequently violated), The Two-Repo Boundary (most important architectural fact)

### Community 98 - "avatar.controller.ts"
Cohesion: 0.36
Nodes (3): JwtAuthGuard, Injectable, AvatarResponseDto

### Community 99 - "Dilma — per-person workload (design system + admin module)"
Cohesion: 0.50
Nodes (4): Dilma — Frontend design lead + admin module (backend), Umaya — Backend (user/notification/outfit) + web auth + mockups, Dilma — per-person workload (design system + admin module), Umaya — per-person workload (user/notification/outfit)

### Community 102 - "CacheModule"
Cohesion: 0.67
Nodes (3): CacheModule, Global, Module

### Community 103 - "buildContractSchemaDocument"
Cohesion: 0.40
Nodes (4): buildContractSchemaDocument(), main(), stringEnumSchema(), HAND_BUILT_ENUM_KEYS

### Community 104 - ".create"
Cohesion: 0.13
Nodes (14): ApiConsumes, AvatarController, ApiOperation, ApiTags, Controller, Delete, Get, HttpCode (+6 more)

### Community 105 - "mobile/app.config.ts"
Cohesion: 0.50
Nodes (3): AppEnv, config, envConfig

### Community 106 - "Malan (Backend + Mobile RN)"
Cohesion: 0.50
Nodes (4): calendar module (ownership), Malan (Backend + Mobile RN), Malan — per-person view, Malan is the single heaviest lane (load risk)

### Community 107 - "Standardized Response Format (§6)"
Cohesion: 1.00
Nodes (3): Standardized Response Format (§6), Standard Response Envelope (§12a), Standardized API Response (§5.3)

### Community 108 - "Why TanStack Query/Table (server-state standard, headless tables)"
Cohesion: 0.67
Nodes (3): Mobile Stack (React Native New Arch, Expo SDK 57 prebuild, Tamagui, Zustand, TanStack Query), B2B Web Stack (Next.js 15 App Router, CSS Modules, TanStack Query/Table), Why TanStack Query/Table (server-state standard, headless tables)

### Community 110 - "Registered User (The Consumer) — primary user class"
Cohesion: 0.25
Nodes (8): Consumer role (Mobile App), Epic 2: Digital Wardrobe Management (Stories 2.1-2.4), Epic 4: Outfit Recommendation & Planning (Stories 4.1-4.3), FR Module 6.4: Digital Wardrobe Management (FR-15..FR-22), FR Module 6.6: Outfit Recommendation & Planning (FR-28..FR-34), Guest User (Unauthenticated) — secondary user class, Registered User (The Consumer) — primary user class, Use Case Catalog (UC-01 to UC-14)

### Community 111 - "Epic 1: User Profile & Body Analysis (Stories 1.1-1.4)"
Cohesion: 0.25
Nodes (8): Permission Matrix (body metrics never readable by any role), RBAC Role Hierarchy (SUPER_ADMIN > ADMIN > VENDOR_ADMIN/VENDOR_MEMBER, CONSUMER), Epic 1: User Profile & Body Analysis (Stories 1.1-1.4), Epic 5: AR/VR Visualization (Stories 5.1-5.3), FR Module 6.7: AR/VR Visualization (FR-35..FR-38), FR Module 6.3: Digital Avatar (FR-11..FR-14), FR Module 6.1: User Management & Security (FR-01..FR-05), NFR 7.4: Security Requirements (NFR-10..NFR-14, RBAC, encryption)

### Community 112 - "AuthUser"
Cohesion: 0.16
Nodes (7): AuthUser, ROLES_KEY, RolesGuard, Injectable, AccessPayload, JwtStrategy, Injectable

### Community 114 - "wardrobe.controller.ts"
Cohesion: 0.27
Nodes (6): failure(), paginated(), success(), CreateGarmentDto, ListGarmentsQueryDto, UpdateGarmentDto

### Community 115 - ".callback"
Cohesion: 0.25
Nodes (7): ApiParam, ApiOperation, Body, HttpCode, Param, Post, UseGuards

### Community 123 - "Dev-only local stack vs production Upstash Redis + Droplet A Postgres"
Cohesion: 0.67
Nodes (3): Dev-only local stack vs production Upstash Redis + Droplet A Postgres, Postgres Service (docker-compose), Redis Service (docker-compose)

### Community 134 - "Avatar Try-On Contract Design"
Cohesion: 0.29
Nodes (6): Avatar Try-On Contract Design, Cache Shape, Decisions, Preconditions For The Future Endpoint, Scope, Verification

### Community 135 - "GoogleAuthService"
Cohesion: 0.31
Nodes (3): GoogleAuthService, isUniqueConstraintViolation(), Injectable

### Community 136 - "JobResultService"
Cohesion: 0.20
Nodes (7): JobResultService, Injectable, JobsController, ResultEnvelopeDto, ApiTags, Controller, LISTENED_QUEUES

### Community 164 - "all-exceptions.filter.ts"
Cohesion: 0.25
Nodes (4): ERROR_CODES, ErrorCode, AllExceptionsFilter, Catch

### Community 165 - "AI Microservice Layer (Python FastAPI, Trimesh/SMPL, Photoroom BG-removal, OpenAI metadata)"
Cohesion: 0.40
Nodes (5): AI Worker Stack (Python FastAPI, PyTorch/ONNX, MediaPipe, rembg, FashionCLIP/ResNet-50), AI Microservice Layer (Python FastAPI, Trimesh/SMPL, Photoroom BG-removal, OpenAI metadata), Epic 3: Style Intelligence (Stories 3.1-3.4), FR Module 6.2: Body Profile & Analysis (FR-06..FR-10), FR Module 6.5: Wardrobe Analysis & Style Intelligence (FR-23..FR-27)

### Community 186 - "auth-form.tsx"
Cohesion: 0.06
Nodes (17): dynamic, dynamic, dynamic, dynamic, dynamic, AuthForm(), AuthFormProps, CatalogDetail() (+9 more)

### Community 187 - "Séréndeva Platform — Pull Request Tracker"
Cohesion: 0.40
Nodes (4): Field definitions, Keeping this tracker current, PR history, Séréndeva Platform — Pull Request Tracker

### Community 190 - "System Admin role (Web Portal)"
Cohesion: 0.50
Nodes (4): System Admin role (Web Portal), Epic 7: System Administration (Stories 7.1-7.3), FR Module 6.9: System Administration (FR-46..FR-49), System Administrator — user class

### Community 191 - "16-Week Schedule (Phase 1: 12 dev + 4 test weeks)"
Cohesion: 0.50
Nodes (4): Dependency order rationale (auth + storage block everything else), Malan — Backend (calendar) + all mobile RN screens, 16-Week Schedule (Phase 1: 12 dev + 4 test weeks), Malan — per-person workload (calendar + mobile RN)

### Community 195 - "app/page.tsx"
Cohesion: 0.24
Nodes (5): AiStylingSection(), AvatarFeatureSection(), CtaFooterSection(), HeroSection(), LandingNav()

### Community 197 - "PrismaModule"
Cohesion: 0.67
Nodes (3): PrismaModule, Global, Module

### Community 266 - "routes.e2e.mjs"
Cohesion: 0.40
Nodes (3): nextBin, require, routes

### Community 289 - "QueueModule"
Cohesion: 0.67
Nodes (3): QueueModule, Global, Module

### Community 291 - "StorageModule"
Cohesion: 0.67
Nodes (3): StorageModule, Global, Module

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
- **752 isolated node(s):** `$schema`, `collection`, `sourceRoot`, `deleteOutDir`, `name` (+747 more)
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
- **Why does `QueueService` connect `avatar.service.ts` to `hasErrorCode`, `StorageService`, `.onModuleDestroy`?**
  _High betweenness centrality (0.017) - this node is a cross-community bridge._
- **Why does `QueueName` connect `.onModuleDestroy` to `contracts.ts`?**
  _High betweenness centrality (0.016) - this node is a cross-community bridge._
- **Why does `ApiResponse` connect `auth.controller.ts` to `src/api.ts`?**
  _High betweenness centrality (0.016) - this node is a cross-community bridge._