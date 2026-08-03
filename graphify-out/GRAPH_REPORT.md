# Graph Report - .  (2026-08-03)

## Corpus Check
- 369 files · ~115,991 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 1876 nodes · 2403 edges · 287 communities (181 shown, 106 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 76 edges (avg confidence: 0.9)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Auth Guards & Decorators
- Job Result Handling (BullMQ)
- apps/api package.json Deps
- Root Tooling (commitlint/husky)
- apps/web package.json Deps
- packages/database Deps
- Prisma Service + Auth Exceptions/Tests
- turbo.json Pipeline & Env Vars
- packages/api-client Deps
- packages/config Deps
- Auth Services + Cache Service
- Contracts.ts (Cross-Repo Job Schemas)
- Auth Module Design Plan (docs)
- Mobile Design System Components
- packages/types Deps
- Auth DTOs & Controller
- AuthController Endpoints
- TS Config: base
- Auth/User Zod Schemas
- packages/ui Deps
- packages/utils Deps
- Exception Classes (storage/wardrobe/common)
- apps/mobile Deps
- Team Workload & Module Ownership (docs)
- Health Check Controller
- Token/Verification Services
- Shared Enums (packages/types)
- TS Config: nestjs
- AGENTS.md Docs Index
- Repo/System Architecture Overview (docs)
- NestJS App Bootstrap + Admin Module
- API Config Modules
- apps/api tsconfig
- apps/mobile Deps (test/lint)
- Mobile Outfits Feature (data/domain)
- apps/mobile tsconfig
- Wardrobe Module Design Plan (docs)
- TS Config: react
- Storage Service & Module
- Mobile Body-Scan Feature (data/domain)
- Mobile Try-On Feature (data/domain)
- apps/web tsconfig
- ESLint Config Presets
- Repository Management / Branching (docs)
- Deployment & Infra Cost (docs)
- BullMQ Queue Service/Module
- Mobile Auth Navigation & Hooks
- Mobile Migration Log (Expo Prebuild)
- packages/api-client tsconfig
- Garment Zod Schemas
- Project Vision & Problem Statement (docs)
- Mobile App Root & Navigation
- Mobile Native Bridges
- Job/Contract Registry (AGENTS docs)
- Exception Filter & Error Codes
- Image Sanitizer (Storage)
- TokenService (Auth)
- Mobile Outfits Navigation/Screens
- TS Config: next
- Root tsconfig
- Team Roles & Challenges (docs)
- SRS Epics 2-4 (Wardrobe/Style/Outfit)
- AI Worker & Cross-Host Security (docs)
- Security: Auth Tokens & Validation (docs)
- AuthService (register/login)
- packages/database tsconfig
- packages/types tsconfig
- packages/ui tsconfig
- packages/utils tsconfig
- Folder Structure & CI Workflows (docs)
- SRS RBAC & Epics 1/5 (docs)
- apps/api Deps (class-transformer etc)
- GoogleAuthService
- InternalCallbackGuard + Tests
- apps/api tsconfig.build
- apps/mobile npm Scripts
- Mobile Body-Scan Screens/Hooks
- Mobile Wardrobe Feature (screens/api)
- packages/api-client Client Core
- packages/database Seed/Client
- Mobile App Root + Env/Cache Infra
- Mobile Profile Feature + Core API Client
- Shared API Response Types
- apps/mobile package.json Meta
- Mobile Calendar Feature
- AGENTS Auth Endpoints & Prisma Models
- Data Classification & Privacy (docs)
- apps/api nest-cli.json
- Mobile Architecture Layer Rules (docs)
- TimeoutInterceptor
- Metro Config (mobile)
- Mobile Try-On Screens/Hooks
- apps/web Root Layout
- Agents Cluster
- Serendeva Platform Cluster
- Agents Cluster
- Agents Cluster
- Agents Cluster
- Interceptors Cluster
- Interceptors Cluster
- Cache Cluster
- Tests Cluster
- Mobile Cluster
- Docs Cluster
- Agents Cluster
- Agents Cluster
- Misc Cluster
- Misc Cluster
- Calendar Cluster
- Notification Cluster
- Outfit Cluster
- Size Cluster
- User Cluster
- Vendor Cluster
- Mobile Cluster
- Components Cluster
- Native Cluster
- Components Cluster
- Components Cluster
- Components Cluster
- Serendeva Platform Cluster
- Agents Cluster
- Agents Cluster
- Agents Cluster
- Agents Cluster
- Agents Cluster
- Agents Cluster
- Agents Cluster
- Agents Cluster
- Agents Cluster
- Agents Cluster
- Api Cluster
- Api Cluster
- Api Cluster
- Api Cluster
- Api Cluster
- Api Cluster
- Api Cluster
- Api Cluster
- Api Cluster
- Api Cluster
- Api Cluster
- Api Cluster
- Api Cluster
- Api Cluster
- Api Cluster
- Api Cluster
- Api Cluster
- Api Cluster
- Api Cluster
- Api Cluster
- Api Cluster
- Api Cluster
- Api Cluster
- Api Cluster
- Api Cluster
- Api Cluster
- Api Cluster
- Api Cluster
- Api Cluster
- Auth Cluster
- Misc Cluster
- Mobile Cluster
- Mobile Cluster
- Mobile Cluster
- Mobile Cluster
- Mobile Cluster
- Mobile Cluster
- Mobile Cluster
- Mobile Cluster
- Mobile Cluster
- Entities Cluster
- Tokens Cluster
- Datasources Cluster
- Datasources Cluster
- Datasources Cluster
- Datasources Cluster
- Web Cluster
- Lib Cluster
- Serendeva Platform Cluster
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
- Scalability Considerations (Stage 1 vs S
- Bug Report Issue Template
- Chore Issue Template
- Feature Request Issue Template
- pnpm workspace packages glob (apps/*, pa
- API Consumer — external integration user
- DevOps / Technical Operations User
- NFR 7.3: Availability & Reliability (NFR
- NFR 7.10: Business Constraints (NFR-29, 
- NFR 7.7: Interoperability (NFR-21, NFR-2
- NFR 7.6: Maintainability & Modularity (N
- NFR 7.1: Performance Requirements (NFR-0
- NFR 7.2: Scalability Requirements (NFR-0
- NFR 7.5: Usability Requirements (NFR-15.

## God Nodes (most connected - your core abstractions)
1. `PrismaService` - 28 edges
2. `TokenService` - 23 edges
3. `hasErrorCode` - 18 edges
4. `AuthController` - 18 edges
5. `scripts` - 18 edges
6. `compilerOptions` - 15 edges
7. `AuthUser` - 14 edges
8. `JobResultService` - 14 edges
9. `VerificationService` - 14 edges
10. `StorageService` - 13 edges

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

## Communities (287 total, 106 thin omitted)

### Community 0 - "Auth Guards & Decorators"
Cohesion: 0.06
Nodes (36): AuthUser, CurrentUser, ROLES_KEY, JwtAuthGuard, Injectable, RolesGuard, Injectable, failure() (+28 more)

### Community 1 - "Job Result Handling (BullMQ)"
Cohesion: 0.06
Nodes (22): ApiParam, JobResultHandler, DOMAIN_EVENT_BY_JOB_TYPE, JobResultService, Injectable, JobsController, ResultEnvelopeDto, ApiOperation (+14 more)

### Community 2 - "apps/api package.json Deps"
Cohesion: 0.04
Nodes (48): description, devDependencies, eslint, @nestjs/cli, @nestjs/testing, pino-pretty, prettier, @serendeva/config (+40 more)

### Community 3 - "Root Tooling (commitlint/husky)"
Cohesion: 0.05
Nodes (44): @commitlint/cli, @commitlint/config-conventional, husky, lint-staged, description, devDependencies, @commitlint/cli, @commitlint/config-conventional (+36 more)

### Community 4 - "apps/web package.json Deps"
Cohesion: 0.05
Nodes (41): dependencies, next, react, react-dom, @serendeva/api-client, @serendeva/types, @serendeva/utils, @tanstack/react-query (+33 more)

### Community 5 - "packages/database Deps"
Cohesion: 0.05
Nodes (41): dotenv, dependencies, pg, @prisma/adapter-pg, @prisma/client, description, devDependencies, dotenv (+33 more)

### Community 6 - "Prisma Service + Auth Exceptions/Tests"
Cohesion: 0.07
Nodes (15): PrismaService, Injectable, EmailAlreadyRegisteredException, InvalidCredentialsException, InvalidGoogleTokenException, InvalidPasswordResetTokenException, InvalidRefreshTokenException, InvalidVerificationTokenException (+7 more)

### Community 7 - "turbo.json Pipeline & Env Vars"
Cohesion: 0.06
Nodes (35): ^build, DATABASE_URL, **/.env.*local, INTERNAL_SERVICE_SECRET, !.next/cache/**, R2_ACCESS_KEY_ID, R2_BUCKET_NAME, R2_ENDPOINT (+27 more)

### Community 8 - "packages/api-client Deps"
Cohesion: 0.07
Nodes (31): dependencies, @serendeva/types, description, devDependencies, eslint, prettier, react, @serendeva/config (+23 more)

### Community 9 - "packages/config Deps"
Cohesion: 0.07
Nodes (28): eslint-config-prettier, @eslint/js, eslint-plugin-react-hooks, globals, @next/eslint-plugin-next, dependencies, eslint-config-prettier, @eslint/js (+20 more)

### Community 10 - "Auth Services + Cache Service"
Cohesion: 0.13
Nodes (9): CacheService, Injectable, EMAIL_SERVICE, EmailService, LoggerEmailService, Injectable, PasswordService, Injectable (+1 more)

### Community 11 - "Contracts.ts (Cross-Repo Job Schemas)"
Cohesion: 0.07
Nodes (27): AvatarGenerateData, avatarGenerateDataSchema, BodyMeasureData, bodyMeasureDataSchema, CONTRACT_VERSION, DEFAULT_JOB_OPTIONS, GarmentProcessData, garmentProcessDataSchema (+19 more)

### Community 12 - "Auth Module Design Plan (docs)"
Cohesion: 0.12
Nodes (27): AuthController, AuthEvent Prisma model (audit trail), AuthModule (NestJS), AuthService (register/login orchestration), EmailService port / LoggerEmailService, JwtStrategy (passport-jwt), Adopt nestjs-zod globally, drop hand-rolled ZodValidationPipe, PasswordService (Argon2id) (+19 more)

### Community 13 - "Mobile Design System Components"
Cohesion: 0.19
Nodes (16): Badge(), BadgeProps, styles, Button(), ButtonProps, styles, Card(), CardProps (+8 more)

### Community 14 - "packages/types Deps"
Cohesion: 0.08
Nodes (24): dependencies, zod, description, devDependencies, eslint, prettier, @serendeva/config, typescript (+16 more)

### Community 15 - "Auth DTOs & Controller"
Cohesion: 0.13
Nodes (11): GoogleAuthDto, LoginDto, RefreshDto, RegisterDto, ResetPasswordDto, ResetPasswordRequestDto, VerifyEmailDto, RefreshCsrfGuard (+3 more)

### Community 16 - "AuthController Endpoints"
Cohesion: 0.30
Nodes (14): AuthController, ApiOperation, ApiTags, Body, Controller, HttpCode, Post, Req (+6 more)

### Community 17 - "TS Config: base"
Cohesion: 0.09
Nodes (21): compilerOptions, declaration, esModuleInterop, forceConsistentCasingInFileNames, incremental, isolatedModules, lib, module (+13 more)

### Community 18 - "Auth/User Zod Schemas"
Cohesion: 0.09
Nodes (21): AuthResponse, authResponseSchema, GoogleAuthInput, googleAuthSchema, hexColor, LoginInput, loginSchema, PublicUser (+13 more)

### Community 19 - "packages/ui Deps"
Cohesion: 0.09
Nodes (21): description, devDependencies, eslint, prettier, @serendeva/config, typescript, eslint, prettier (+13 more)

### Community 20 - "packages/utils Deps"
Cohesion: 0.09
Nodes (21): description, devDependencies, eslint, prettier, @serendeva/config, typescript, eslint, prettier (+13 more)

### Community 21 - "Exception Classes (storage/wardrobe/common)"
Cohesion: 0.19
Nodes (6): hasErrorCode, JobQueueLimitException, FileTooLargeException, InvalidFileTypeException, GarmentLimitExceededException, GarmentNotFoundException

### Community 22 - "apps/mobile Deps"
Cohesion: 0.11
Nodes (19): dependencies, expo, expo-constants, react-native, react-native-gesture-handler, react-native-safe-area-context, @react-navigation/native, @serendeva/api-client (+11 more)

### Community 23 - "Team Workload & Module Ownership (docs)"
Cohesion: 0.12
Nodes (19): admin module (ownership), auth module (ownership), auth + storage block almost everything else (dependency order), avatar module (ownership), Chamath (serendeva-ai Lead + iOS AR), Dilma (Frontend Design Lead + Some Backend), Dimath (Repo Lead), Native Android/iOS AR (ARCore/ARKit) (+11 more)

### Community 24 - "Health Check Controller"
Cohesion: 0.18
Nodes (9): ApiExcludeController, HealthController, Controller, Get, HealthModule, Module, HealthService, ReadinessReport (+1 more)

### Community 25 - "Token/Verification Services"
Cohesion: 0.16
Nodes (7): RequestWithCookies, generateToken(), hashToken(), resetKey(), Injectable, VerificationService, verifyKey()

### Community 26 - "Shared Enums (packages/types)"
Cohesion: 0.11
Nodes (17): AUTH_EVENT_TYPE, AuthEventType, AVATAR_STATUS, AvatarStatus, CATALOG_EVENT_TYPE, CatalogEventType, GARMENT_STATUS, GarmentCategory (+9 more)

### Community 27 - "TS Config: nestjs"
Cohesion: 0.12
Nodes (16): compilerOptions, baseUrl, declaration, emitDecoratorMetadata, experimentalDecorators, lib, module, moduleResolution (+8 more)

### Community 28 - "AGENTS.md Docs Index"
Cohesion: 0.22
Nodes (16): Séréndeva Agent Guidelines, Two-Repo Boundary Rule, Séréndeva API Design, Internal Job Callback Endpoint (§10a), Séréndeva Code Standards, nestjs-zod Single Source of Validation Truth, Séréndeva Contracts, Events & Naming Registry, Séréndeva Data Lifecycle & Privacy Pipeline (+8 more)

### Community 29 - "Repo/System Architecture Overview (docs)"
Cohesion: 0.13
Nodes (16): Shared Packages (@serendeva/types, utils, config, database, api-client, ui), apps/mobile README — React Native CLI bootstrap guide (stale, pre-Expo-prebuild), Web components planned layout (ui/, layout/, catalog/, analytics/), apps/api — NestJS Backend (boot sequence, module tree), The Mobile App — Expo SDK 53 (placeholder screens), The Web App — Next.js 15 (B2B Portal, placeholder routes), Data Flow Patterns (sync request, async job, orchestration), Database Schema (23 tables) (+8 more)

### Community 30 - "NestJS App Bootstrap + Admin Module"
Cohesion: 0.17
Nodes (8): AppModule, Module, AdminModule, Module, AnalyticsModule, Module, AvatarModule, Module

### Community 31 - "API Config Modules"
Cohesion: 0.19
Nodes (8): appConfig, ConfigModule, Module, databaseConfig, googleConfig, jwtConfig, redisConfig, storageConfig

### Community 32 - "apps/api tsconfig"
Cohesion: 0.13
Nodes (14): compilerOptions, baseUrl, outDir, types, exclude, extends, include, dist (+6 more)

### Community 33 - "apps/mobile Deps (test/lint)"
Cohesion: 0.13
Nodes (15): devDependencies, eslint, eslint-config-expo, jest, jest-expo, @types/jest, @types/react, typescript (+7 more)

### Community 34 - "Mobile Outfits Feature (data/domain)"
Cohesion: 0.28
Nodes (5): OutfitRepositoryImpl, OutfitCombination, OutfitItem, OutfitRepository, ScoreOutfitUseCase

### Community 35 - "apps/mobile tsconfig"
Cohesion: 0.13
Nodes (14): compilerOptions, strict, types, exclude, extends, include, expo, **/node_modules (+6 more)

### Community 36 - "Wardrobe Module Design Plan (docs)"
Cohesion: 0.15
Nodes (15): Fail loud on missing R2 config at boot, image-sanitizer.ts (validateUpload/sanitizeImage), S3_CLIENT DI token, FileTooLargeException / InvalidFileTypeException, StorageService (R2 upload pipeline), Garment/job quota limits (500 garments, 5 active jobs, OPERATIONS_AND_RELIABILITY.md §5), GarmentResultHandler (implements garment:process results), InternalCallbackGuard (HMAC signature verify) (+7 more)

### Community 37 - "TS Config: react"
Cohesion: 0.13
Nodes (14): compilerOptions, declaration, jsx, lib, module, moduleResolution, noEmit, display (+6 more)

### Community 38 - "Storage Service & Module"
Cohesion: 0.23
Nodes (5): requireConfig(), S3_CLIENT, StorageService, Inject, Injectable

### Community 39 - "Mobile Body-Scan Feature (data/domain)"
Cohesion: 0.31
Nodes (4): BodyScanRepositoryImpl, BodyMeasurements, BodyScanRepository, ProcessBodyScanUseCase

### Community 40 - "Mobile Try-On Feature (data/domain)"
Cohesion: 0.31
Nodes (4): TryOnRepositoryImpl, TryOnResult, TryOnRepository, GenerateTryOnUseCase

### Community 41 - "apps/web tsconfig"
Cohesion: 0.14
Nodes (13): compilerOptions, baseUrl, paths, plugins, exclude, extends, include, node_modules (+5 more)

### Community 42 - "ESLint Config Presets"
Cohesion: 0.15
Nodes (10): globals, prettier, tseslint, base, globals, nextPlugin, react, base (+2 more)

### Community 43 - "Repository Management / Branching (docs)"
Cohesion: 0.17
Nodes (13): Branch Protection Rules, Branching Strategy (trunk-friendly GitFlow-lite), CI/CD Workflows (per repo), CODEOWNERS auto-request reviewers, Contract Versioning (SemVer: additive-only preferred, contractVersion field), Cross-Repo Contract Management (the one boundary that matters), Issues & Project Management (SEV-NNN key), Rollout Order for Breaking Contract Change (5-step dance) (+5 more)

### Community 44 - "Deployment & Infra Cost (docs)"
Cohesion: 0.17
Nodes (13): Deployment Architecture (Droplet A App / Droplet B AI), PostgreSQL (self-hosted, via Prisma), Why self-hosted PostgreSQL (Neon cold-starts dropped), Infrastructure & Cost Projection (Stage 1 ~$48/mo dev, Stage 2 ~$479-719/mo), Changelog: DB switched from Neon to self-hosted PostgreSQL, Root Commands (pnpm dev/build/lint/test/db:*), docker-compose.prod.yml: api service (docker/api.Dockerfile), docker-compose.prod.yml: nginx service (reverse proxy, ports 80/443) (+5 more)

### Community 45 - "BullMQ Queue Service/Module"
Cohesion: 0.18
Nodes (6): QueueModule, Global, Module, QueueService, Injectable, QueueName

### Community 46 - "Mobile Auth Navigation & Hooks"
Cohesion: 0.24
Nodes (7): AuthNavigator(), AuthStackParamList, Stack, authApi, useAuth(), LoginScreen(), RegisterScreen()

### Community 47 - "Mobile Migration Log (Expo Prebuild)"
Cohesion: 0.18
Nodes (13): Migration Checklist (Docs/Config/Verify), Expo SDK 57 / RN 0.86.0 (verified ground-truth versions), Locked Decisions: Expo prebuild foundation, New Arch, Expo Modules API, React Navigation, in-app design-system, jest, app.config.ts env, Mobile Migration Work Log: Bare RN CLI to Expo Prebuild, Bare React Native CLI, Decision: Adopt Expo Prebuild over Bare RN CLI, Expo Modules API (Swift/Kotlin, New Arch), Expo Prebuild (Continuous Native Generation) (+5 more)

### Community 48 - "packages/api-client tsconfig"
Cohesion: 0.15
Nodes (12): compilerOptions, lib, module, moduleResolution, outDir, rootDir, extends, include (+4 more)

### Community 49 - "Garment Zod Schemas"
Cohesion: 0.15
Nodes (12): GARMENT_CATEGORY, GARMENT_STYLE, Season, booleanish, CreateGarmentInput, createGarmentSchema, GarmentFilter, garmentFilterSchema (+4 more)

### Community 50 - "Project Vision & Problem Statement (docs)"
Cohesion: 0.18
Nodes (12): Brand Partner role (Web Portal), Fashion AI Model (hybrid CF + content-based + context-aware), Occasion Paralysis problem, Revenue Model (commissions, FIM API licensing, subscriptions), Séréndeva — AI-Powered Digital Wardrobe & Fashion Intelligence Platform, Size Uncertainty problem (30-40% return rate), Stage 2 — B2B Fashion Intelligence Platform, Vendor Disconnect problem (+4 more)

### Community 51 - "Mobile App Root & Navigation"
Cohesion: 0.24
Nodes (7): App(), styles, RootNavigator(), RootStackParamList, Stack, AuthState, useAuthStore

### Community 52 - "Mobile Native Bridges"
Cohesion: 0.36
Nodes (6): CameraBridge, GlassBridge, HapticsBridge, PaymentsBridge, NativeBridgeResult, NativeModule

### Community 53 - "Job/Contract Registry (AGENTS docs)"
Cohesion: 0.24
Nodes (11): Job Payload Contract Envelope (§3), BullMQ Queue & Job Registry (§2), R2 Object Key Scheme (§6), The Photo Rule (§1), Upload Ingestion Pipeline (§2), Avatar Model, Where Are the Body Photos? Nowhere (§3.8), Garment Model (+3 more)

### Community 54 - "Exception Filter & Error Codes"
Cohesion: 0.25
Nodes (4): ERROR_CODES, ErrorCode, AllExceptionsFilter, Catch

### Community 55 - "Image Sanitizer (Storage)"
Cohesion: 0.25
Nodes (5): ALLOWED_FORMATS, isAllowedFormat(), SanitizedFormat, sanitizeImage(), validateUpload()

### Community 57 - "Mobile Outfits Navigation/Screens"
Cohesion: 0.25
Nodes (6): Tab, TabNavigator(), TabParamList, useOutfitSuggestions(), OutfitsScreen(), ProfileScreen()

### Community 58 - "TS Config: next"
Cohesion: 0.18
Nodes (10): compilerOptions, allowJs, jsx, module, moduleResolution, plugins, display, extends (+2 more)

### Community 59 - "Root tsconfig"
Cohesion: 0.18
Nodes (10): ./packages/config/typescript/base.json, .turbo, compilerOptions, noEmit, exclude, extends, dist, .expo (+2 more)

### Community 60 - "Team Roles & Challenges (docs)"
Cohesion: 0.22
Nodes (10): 3D Generation from 2D Photos challenge, Real-Time AR Performance challenge (60 FPS, JSI native modules), Size Accuracy Problem (measurement + garment-fit simulation), Stage 1 — Personal Closet Digitization (MVP), Module Architecture (NestJS, Domain-Driven Design), Chamath — Leads serendeva-ai + iOS AR, Dimath — Repo lead, core backend, cross-repo contract, Android AR, Chamath — per-person workload (serendeva-ai + iOS AR) (+2 more)

### Community 61 - "SRS Epics 2-4 (Wardrobe/Style/Outfit)"
Cohesion: 0.20
Nodes (10): Consumer role (Mobile App), Epic 2: Digital Wardrobe Management (Stories 2.1-2.4), Epic 3: Style Intelligence (Stories 3.1-3.4), Epic 4: Outfit Recommendation & Planning (Stories 4.1-4.3), FR Module 6.4: Digital Wardrobe Management (FR-15..FR-22), FR Module 6.6: Outfit Recommendation & Planning (FR-28..FR-34), FR Module 6.5: Wardrobe Analysis & Style Intelligence (FR-23..FR-27), Guest User (Unauthenticated) — secondary user class (+2 more)

### Community 62 - "AI Worker & Cross-Host Security (docs)"
Cohesion: 0.22
Nodes (10): Fashion Intelligence Model (FIM), Cross-Host Worker Communication (two droplets, HMAC callback signature), Infrastructure Security (network, firewall, SSH), AI Worker Service — Python FastAPI (serendeva-ai, separate droplet), How the worker reports back (QueueEvents primary, signed webhook fallback), Modular Monolith + one detached AI worker topology, AI Worker Stack (Python FastAPI, PyTorch/ONNX, MediaPipe, rembg, FashionCLIP/ResNet-50), AI Microservice Layer (Python FastAPI, Trimesh/SMPL, Photoroom BG-removal, OpenAI metadata) (+2 more)

### Community 63 - "Security: Auth Tokens & Validation (docs)"
Cohesion: 0.20
Nodes (10): Account-Flow Tokens & Brute-Force Defense (reset/verify tokens, throttling), API Security Middleware Pipeline (helmet, CORS, ValidationPipe), Input Validation (Zod + class-validator, magic-byte sniffing, sharp re-encode), JWT Token Strategy (access 15m / refresh 7d, rotation + family reuse detection), OAuth 2.0 Google Sign-In (server-side verifyIdToken, OAuthAccount link), Rate Limiting (auth 5/min, upload 10/min, read 100/min, AI 20/min, B2B 1000/min), Auth module status (register/login/refresh/verify/reset — done, e2e-verified), Phase 1 — Core consumer backend (in progress) (+2 more)

### Community 64 - "AuthService (register/login)"
Cohesion: 0.36
Nodes (3): AuthService, LOGIN_FAIL_KEY(), Injectable

### Community 65 - "packages/database tsconfig"
Cohesion: 0.20
Nodes (9): compilerOptions, module, moduleResolution, outDir, rootDir, extends, include, @serendeva/config/typescript/base.json (+1 more)

### Community 66 - "packages/types tsconfig"
Cohesion: 0.20
Nodes (9): compilerOptions, module, moduleResolution, outDir, rootDir, extends, include, @serendeva/config/typescript/base.json (+1 more)

### Community 67 - "packages/ui tsconfig"
Cohesion: 0.20
Nodes (9): compilerOptions, module, moduleResolution, outDir, rootDir, extends, include, @serendeva/config/typescript/base.json (+1 more)

### Community 68 - "packages/utils tsconfig"
Cohesion: 0.20
Nodes (9): compilerOptions, module, moduleResolution, outDir, rootDir, extends, include, @serendeva/config/typescript/base.json (+1 more)

### Community 69 - "Folder Structure & CI Workflows (docs)"
Cohesion: 0.25
Nodes (9): Séréndeva Monorepo Folder Structure, packages/types Shared Package Layout, Séréndeva Mobile Architecture Document, Contract Change Issue Template, Pull Request Template, CI Workflow, Deploy API Workflow, Deploy Web Workflow (+1 more)

### Community 70 - "SRS RBAC & Epics 1/5 (docs)"
Cohesion: 0.22
Nodes (9): Permission Matrix (body metrics never readable by any role), RBAC Role Hierarchy (SUPER_ADMIN > ADMIN > VENDOR_ADMIN/VENDOR_MEMBER, CONSUMER), Epic 1: User Profile & Body Analysis (Stories 1.1-1.4), Epic 5: AR/VR Visualization (Stories 5.1-5.3), FR Module 6.7: AR/VR Visualization (FR-35..FR-38), FR Module 6.2: Body Profile & Analysis (FR-06..FR-10), FR Module 6.3: Digital Avatar (FR-11..FR-14), FR Module 6.1: User Management & Security (FR-01..FR-05) (+1 more)

### Community 71 - "apps/api Deps (class-transformer etc)"
Cohesion: 0.22
Nodes (9): dependencies, class-transformer, @nestjs/platform-express, reflect-metadata, @serendeva/types, @serendeva/types, class-transformer, @nestjs/platform-express (+1 more)

### Community 72 - "GoogleAuthService"
Cohesion: 0.36
Nodes (3): GoogleAuthService, isUniqueConstraintViolation(), Injectable

### Community 74 - "apps/api tsconfig.build"
Cohesion: 0.22
Nodes (8): exclude, extends, dist, node_modules, test, ./tsconfig.json, **/*.spec.ts, vitest.config.ts

### Community 75 - "apps/mobile npm Scripts"
Cohesion: 0.22
Nodes (9): scripts, android, dev, ios, lint, prebuild, start, test (+1 more)

### Community 76 - "Mobile Body-Scan Screens/Hooks"
Cohesion: 0.33
Nodes (4): useBodyScan(), BodyScanCameraScreen(), BodyScanIntroScreen(), BodyScanResultScreen()

### Community 77 - "Mobile Wardrobe Feature (screens/api)"
Cohesion: 0.33
Nodes (4): wardrobeApi, useWardrobe(), AddClothingScreen(), WardrobeScreen()

### Community 78 - "packages/api-client Client Core"
Cohesion: 0.22
Nodes (4): ApiClient, ApiClientError, ApiClientOptions, queryKeys

### Community 79 - "packages/database Seed/Client"
Cohesion: 0.33
Nodes (5): prisma, createPrismaAdapter(), getPrismaSingleton(), globalForPrisma, prisma

### Community 81 - "Mobile Profile Feature + Core API Client"
Cohesion: 0.39
Nodes (3): api, profileApi, useProfile()

### Community 82 - "Shared API Response Types"
Cohesion: 0.25
Nodes (6): ApiError, ErrorResponse, PaginationMeta, PaginationQuery, paginationQuerySchema, SuccessResponse

### Community 83 - "apps/mobile package.json Meta"
Cohesion: 0.29
Nodes (6): engines, node, main, name, private, version

### Community 84 - "Mobile Calendar Feature"
Cohesion: 0.43
Nodes (3): eventsApi, useEvents(), CalendarScreen()

### Community 85 - "AGENTS Auth Endpoints & Prisma Models"
Cohesion: 0.33
Nodes (6): Authentication Endpoints (§2), Account Deletion Flow (§4), AuthEvent Model, OAuthAccount Model, RefreshToken Model, User Model

### Community 86 - "Data Classification & Privacy (docs)"
Cohesion: 0.33
Nodes (6): Biometric Data Isolation (SRS NFR-14, k-anonymity floor k=20), Compliance Considerations (GDPR, CCPA, PDPA), Data Classification (Critical/Sensitive/Internal/Public), Encryption (TLS 1.3, disk-level DB, R2, AES-256-GCM field encryption), Non-Obvious Rules (frequently violated), NFR 7.9: Privacy & Ethics Requirements (NFR-26..NFR-28, AI explainability)

### Community 87 - "apps/api nest-cli.json"
Cohesion: 0.33
Nodes (5): collection, compilerOptions, deleteOutDir, $schema, sourceRoot

### Community 89 - "Mobile Architecture Layer Rules (docs)"
Cohesion: 0.40
Nodes (5): Feature Ownership / CODEOWNERS Mapping, The Dependency Rule, Simple/Complex/Native-Boundary Feature Classification, Native Boundary Port/Adapter Pattern, Three-Layer Modular Mobile Architecture

### Community 91 - "Metro Config (mobile)"
Cohesion: 0.40
Nodes (4): config, { getDefaultConfig }, path, workspaceRoot

### Community 95 - "Agents Cluster"
Cohesion: 0.50
Nodes (4): Idempotent Result Delivery State Machine (§4), Retention Table (§3), ProcessingJob Model, Job Lifecycle, Failures & DLQ Runbook (§4)

### Community 96 - "Serendeva Platform Cluster"
Cohesion: 0.50
Nodes (4): System Admin role (Web Portal), Epic 7: System Administration (Stories 7.1-7.3), FR Module 6.9: System Administration (FR-46..FR-49), System Administrator — user class

### Community 97 - "Agents Cluster"
Cohesion: 0.50
Nodes (4): API Gateway — NestJS (TypeScript), Garment Upload Flow (data flow diagram), NestJS (Core API Framework), Wardrobe module status (garment CRUD + garment:process — done)

### Community 98 - "Agents Cluster"
Cohesion: 0.50
Nodes (4): Dependency order rationale (auth + storage block everything else), Malan — Backend (calendar) + all mobile RN screens, 16-Week Schedule (Phase 1: 12 dev + 4 test weeks), Malan — per-person workload (calendar + mobile RN)

### Community 99 - "Agents Cluster"
Cohesion: 0.50
Nodes (4): Dilma — Frontend design lead + admin module (backend), Umaya — Backend (user/notification/outfit) + web auth + mockups, Dilma — per-person workload (design system + admin module), Umaya — per-person workload (user/notification/outfit)

### Community 102 - "Cache Cluster"
Cohesion: 0.50
Nodes (3): CacheModule, Global, Module

### Community 105 - "Mobile Cluster"
Cohesion: 0.50
Nodes (3): AppEnv, config, envConfig

### Community 106 - "Docs Cluster"
Cohesion: 0.50
Nodes (4): calendar module (ownership), Malan (Backend + Mobile RN), Malan — per-person view, Malan is the single heaviest lane (load risk)

### Community 107 - "Agents Cluster"
Cohesion: 1.00
Nodes (3): Standardized Response Format (§6), Standard Response Envelope (§12a), Standardized API Response (§5.3)

### Community 108 - "Agents Cluster"
Cohesion: 0.67
Nodes (3): Mobile Stack (React Native New Arch, Expo SDK 57 prebuild, Tamagui, Zustand, TanStack Query), B2B Web Stack (Next.js 15 App Router, CSS Modules, TanStack Query/Table), Why TanStack Query/Table (server-state standard, headless tables)

### Community 109 - "Misc Cluster"
Cohesion: 0.67
Nodes (3): PrismaModule, Global, Module

### Community 110 - "Misc Cluster"
Cohesion: 0.67
Nodes (3): StorageModule, Global, Module

### Community 123 - "Serendeva Platform Cluster"
Cohesion: 0.67
Nodes (3): Dev-only local stack vs production Upstash Redis + Droplet A Postgres, Postgres Service (docker-compose), Redis Service (docker-compose)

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
- **682 isolated node(s):** `$schema`, `collection`, `sourceRoot`, `deleteOutDir`, `name` (+677 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **106 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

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
- **Why does `PrismaService` connect `Prisma Service + Auth Exceptions/Tests` to `Job Result Handling (BullMQ)`, `GoogleAuthService`, `Test Cluster`, `Auth Services + Cache Service`, `BullMQ Queue Service/Module`, `Exception Classes (storage/wardrobe/common)`, `TokenService (Auth)`, `Health Check Controller`, `NestJS App Bootstrap + Admin Module`?**
  _High betweenness centrality (0.017) - this node is a cross-community bridge._
- **Why does `QueueService` connect `BullMQ Queue Service/Module` to `Exception Classes (storage/wardrobe/common)`?**
  _High betweenness centrality (0.017) - this node is a cross-community bridge._
- **Why does `QueueName` connect `BullMQ Queue Service/Module` to `Contracts.ts (Cross-Repo Job Schemas)`?**
  _High betweenness centrality (0.016) - this node is a cross-community bridge._