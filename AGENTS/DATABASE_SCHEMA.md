# Séréndeva — Database Schema

> Prisma schema design, entity relationships, and data modeling decisions.

---

## 1. Entity Relationship Diagram

```mermaid
erDiagram
    USER ||--o{ GARMENT : owns
    USER ||--o| AVATAR : has
    USER ||--o| BODY_METRICS : has
    USER ||--o{ OUTFIT : creates
    USER ||--o{ OUTFIT_SCHEDULE : schedules
    USER ||--o{ USER_PREFERENCE : configures
    USER ||--o{ OUTFIT_HISTORY : wears

    GARMENT ||--o| GARMENT_METADATA : has
    GARMENT ||--o| GARMENT_3D_ASSET : has
    GARMENT }o--o{ OUTFIT_ITEM : "part of"

    OUTFIT ||--|{ OUTFIT_ITEM : contains
    OUTFIT ||--o{ OUTFIT_SCHEDULE : "scheduled on"

    VENDOR ||--|{ VENDOR_MEMBER : employs
    VENDOR ||--o{ CATALOG_ITEM : lists
    VENDOR ||--o{ SIZE_CHART : defines

    CATALOG_ITEM ||--o| CATALOG_3D_ASSET : has
    CATALOG_ITEM }o--o{ OUTFIT_ITEM : "suggested in"

    OUTFIT_ITEM }o--o| SIZE_RECOMMENDATION : "has size for"

    USER }o--o{ CALENDAR_EVENT : "has events"
```

---

## 2. Prisma Schema

```prisma
// packages/database/prisma/schema.prisma

generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  // Prisma 7: the connection URL is NOT declared here. Migrations/CLI read it from
  // `prisma.config.ts`; PrismaClient connects via the `@prisma/adapter-pg` driver
  // adapter at runtime (the "pure TS engine"). See packages/database/src/client.ts.
}

// ============================================
// ENUMS
// ============================================

enum Role {
  CONSUMER
  VENDOR_MEMBER
  VENDOR_ADMIN
  ADMIN
  SUPER_ADMIN
}

enum GarmentStatus {
  UPLOADING
  PROCESSING
  READY
  FAILED
}

enum AvatarStatus {
  PENDING
  GENERATING
  READY
  FAILED
}

enum GarmentCategory {
  TOP
  BOTTOM
  DRESS
  OUTERWEAR
  FOOTWEAR
  ACCESSORY
  INNERWEAR
  ACTIVEWEAR
}

enum GarmentStyle {
  CASUAL
  FORMAL
  SMART_CASUAL
  SPORTY
  TRADITIONAL
  STREETWEAR
  BOHEMIAN
  VINTAGE
}

enum Season {
  SPRING
  SUMMER
  AUTUMN
  WINTER
  ALL_SEASON
}

enum Occasion {
  DAILY
  WORK
  FORMAL_EVENT
  CASUAL_OUTING
  PARTY
  WEDDING
  INTERVIEW
  DATE
  SPORTS
  TRAVEL
}

enum OutfitSource {
  WARDROBE       // From user's closet
  VENDOR         // From vendor catalog
  MIXED          // Combination
}

enum JobStatus {
  QUEUED
  PROCESSING
  COMPLETED
  FAILED
}

enum CatalogEventType {
  IMPRESSION      // item shown inside a recommendation
  CLICK           // user clicked through to the vendor site
}

// ============================================
// USER & AUTH
// ============================================

model User {
  id            String    @id @default(cuid())
  email         String    @unique   // ALWAYS stored lowercased; case-insensitive unique index added via migration SQL (see DATA_LIFECYCLE.md §7)
  passwordHash  String?   // null for Google-only accounts — AuthService.login must guard this before PasswordService.verify
  firstName     String
  lastName      String
  role          Role      @default(CONSUMER)
  skinTone      String?   // Hex color code
  isActive      Boolean   @default(true)
  isVerified    Boolean   @default(false)
  lastLoginAt   DateTime?
  deletionRequestedAt DateTime?  // set by DELETE /users/me; purge after 30-day grace (DATA_LIFECYCLE.md §4)
  purgeStartedAt      DateTime?  // set when the nightly user:purge claims the account; sign-in can no longer reactivate it (DATA_LIFECYCLE.md §4)
  suspendedAt         DateTime?  // set by an operator (account suspension command, SECURITY.md §2.5); while set the account is inactive and sign-in is refused; never set by the owner; the purge erases the account 12 months after it (#315)
  bodyDataConsentAt   DateTime?  // null = no consent to collect body metrics/photos; set via PUT /users/me/consents/body-data
  createdAt     DateTime  @default(now())
  updatedAt     DateTime  @updatedAt

  // Relations
  bodyMetrics      BodyMetrics?
  avatar           Avatar?
  garments         Garment[]
  outfits          Outfit[]
  outfitSchedules  OutfitSchedule[]
  outfitHistory    OutfitHistory[]
  preferences      UserPreference[]
  calendarEvents   CalendarEvent[]
  calendarConnection CalendarConnection?
  refreshTokens    RefreshToken[]
  authEvents       AuthEvent[]
  operatorEvents   OperatorEvent[]  // what an operator did to the account (suspend, lift, erasure request, export), when, why and who (#315)
  oauthAccounts    OAuthAccount[]

  // B2B (if vendor member)
  vendorMembership VendorMember?

  @@map("users")
}

/// Minimal record that an account existed and was erased (DATA_LIFECYCLE.md §4 step f): a keyed hash of
/// the email (HMAC under TOMBSTONE_HMAC_SECRET) and the deletion time, nothing else.
model DeletedAccount {
  id        String   @id @default(cuid())
  emailHash String   @unique
  deletedAt DateTime @default(now())

  @@map("deleted_accounts")
}

/// One "download my data" request (DATA_LIFECYCLE.md §4). The row is the record and the state
/// (PENDING | READY | FAILED; "expired" is derived from expiresAt); the file is the R2 object `objectKey`
/// (a key, never a URL). A hand-written partial unique index allows one PENDING row per user.
model DataExport {
  id          String           @id @default(cuid())  // == BullMQ jobId of its user:export job
  userId      String
  status      DataExportStatus @default(PENDING)
  objectKey   String?          // tmp/exports/{userId}/{id}.json, set when READY
  sizeBytes   Int?
  errorCode   String?          // TIMED_OUT | ENQUEUE_FAILED | EXPORT_FAILED | ACCOUNT_INACTIVE
  requestedAt DateTime         @default(now())
  readyAt     DateTime?
  expiresAt   DateTime?        // readyAt + 7 days

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId, requestedAt(sort: Desc)])
  @@map("data_exports")
}

model PushToken {
  id         String       @id @default(cuid())
  token      String       @unique   // Expo push token; credential-like -- never logged or returned. One account at a time: registering it elsewhere MOVES the row
  userId     String
  platform   PushPlatform           // IOS | ANDROID
  createdAt  DateTime     @default(now())
  lastSeenAt DateTime     @default(now())

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@map("push_tokens")
}

model RefreshToken {
  id        String   @id @default(cuid())
  tokenHash String   @unique   // SHA-256 of the token — NEVER store the raw token (a DB leak must not yield usable sessions)
  familyId  String              // rotation family: all descendants of one login share a familyId; reuse of a rotated token revokes the whole family (SECURITY.md §2.1)
  userId    String
  expiresAt DateTime
  createdAt DateTime @default(now())
  revokedAt DateTime?

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@index([familyId])
  @@map("refresh_tokens")
}

enum AuthEventType {
  EMAIL_VERIFICATION
  PASSWORD_RESET
  PASSWORD_CHANGE
}

/// Append-only audit trail for verify-email / password-reset requests and
/// completed password changes. One row per REQUEST (not per token) —
/// consumedAt is set when that request's token is successfully used. A
/// PASSWORD_CHANGE row has no token: it records that the change happened
/// (requestedAt, ip, userAgent) and its consumedAt stays null. The live,
/// single-use token itself lives in Redis (auth:verify:{userId} / auth:pwreset:{userId}),
/// never here (SECURITY.md — never store the raw/hashed secret alongside
/// the audit trail; this table is metadata only). AuthEvent rows
/// cascade-delete with the user. See CONTRACTS_AND_EVENTS.md §7 for the
/// Redis key TTLs.
model AuthEvent {
  id          String        @id @default(cuid())
  userId      String
  type        AuthEventType
  requestedAt DateTime      @default(now())
  consumedAt  DateTime?
  ip          String?
  userAgent   String?

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId, type])
  @@map("auth_events")
}

/// What an operator did to an account through the `account` command (#315, SECURITY.md §2.5): suspend, lift,
/// request erasure, export. Written with the change; `actor` (`--by`) is staff data and stays out of the owner's export.
model OperatorEvent {
  id        String           @id @default(cuid())
  userId    String
  action    OperatorEventAction // SUSPENDED | LIFTED | ERASURE_REQUESTED | EXPORTED
  reason    String           @db.VarChar(500)
  actor     String           @db.VarChar(100)
  createdAt DateTime         @default(now())

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId, createdAt])
  @@map("operator_events")
}

/// Identity link for OAuth sign-in (Google now, Apple later per SECURITY.md §2.3).
/// Stores no tokens — the ID token is verified once and discarded. NOT the
/// same thing as CalendarConnection (calendar module), which stores
/// long-lived encrypted calendar-access tokens for a completely separate
/// OAuth client and purpose.
model OAuthAccount {
  id                String   @id @default(cuid())
  provider          String   // "google" (future: "apple")
  providerAccountId String   // Google's `sub` claim
  userId            String
  createdAt         DateTime @default(now())

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([provider, providerAccountId])
  @@unique([userId, provider])
  @@map("oauth_accounts")
}

// ============================================
// BODY METRICS (SENSITIVE — Isolated)
// ============================================

model BodyMetrics {
  id            String   @id @default(cuid())
  userId        String   @unique

  // Core measurements (in cm)
  height        Float?
  weight        Float?   // in kg
  chest         Float?
  waist         Float?
  hips          Float?
  shoulderWidth Float?
  armLength     Float?
  inseam        Float?
  neckCirc      Float?   // Neck circumference

  // Foot
  footLength    Float?   // in cm
  footWidth     Float?

  // Source
  source        String   @default("manual") // "manual" | "photo" | "scan"
  confidence    Float?   // 0-1, how confident we are in the measurements

  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@map("body_metrics")
}

// ============================================
// AVATAR
// ============================================

model Avatar {
  id          String       @id @default(cuid())
  userId      String       @unique
  status      AvatarStatus @default(PENDING)

  // 3D asset — R2 object KEYS, not URLs (signed URLs are minted at read time; see §3.6)
  meshKey      String?     // GLB object key in R2
  thumbnailKey String?     // Preview image object key

  // NOTE: source body photos are intentionally NOT stored here. Body photos are
  // transient (tmp/body-photos/…, destroyed after processing) per SRS FR-09.
  // See DATA_LIFECYCLE.md §1 — never add a body-photo column to this model.

  // Metadata
  polyCount   Int?         // Number of polygons
  fileSize    Int?         // In bytes

  // Processing
  jobId       String?
  errorMessage String?
  processedAt DateTime?

  createdAt   DateTime     @default(now())
  updatedAt   DateTime     @updatedAt

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@map("avatars")
}

// ============================================
// WARDROBE
// ============================================

model Garment {
  id          String         @id @default(cuid())
  userId      String
  status      GarmentStatus  @default(UPLOADING)

  // Basic info
  name        String?        // User-provided or AI-generated
  category    GarmentCategory?
  style       GarmentStyle?
  season      Season[]

  // Colors (detected by AI)
  primaryColor   String?     // Hex
  secondaryColor String?     // Hex
  colorPalette   String[]    // Array of hex codes

  // Images — R2 object KEYS, not URLs (see §3.6)
  originalImageKey  String   // Raw upload (EXIF-stripped at ingestion — DATA_LIFECYCLE.md §2)
  processedImageKey String?  // Background removed
  thumbnailKey      String?  // Compressed thumbnail

  // AI classification
  brand       String?
  fabric      String?        // "cotton", "polyester", etc.
  tags        String[]       // Free-form tags

  // Processing
  jobId       String?
  errorMessage String?
  processedAt DateTime?

  // Usage tracking
  wearCount   Int           @default(0)
  lastWornAt  DateTime?
  isFavorite  Boolean       @default(false)

  createdAt   DateTime      @default(now())
  updatedAt   DateTime      @updatedAt

  // Relations
  user        User          @relation(fields: [userId], references: [id], onDelete: Cascade)
  metadata    GarmentMetadata?
  asset3D     Garment3DAsset?
  outfitItems OutfitItem[]

  @@index([userId, status])
  @@index([userId, category])
  @@index([userId, lastWornAt])
  @@map("garments")
}

model GarmentMetadata {
  id          String   @id @default(cuid())
  garmentId   String   @unique

  // AI-detected measurements (from flat-lay photo)
  lengthCm    Float?
  widthCm     Float?
  sleeveLenCm Float?

  // Detected size label (if visible)
  sizeLabel   String?  // "M", "L", "XL", etc.

  // Fabric properties (for physics simulation)
  fabricWeight    Float?  // g/m²
  stretchFactor   Float?  // 0-1
  drapeFactor     Float?  // 0-1

  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  garment Garment @relation(fields: [garmentId], references: [id], onDelete: Cascade)

  @@map("garment_metadata")
}

model Garment3DAsset {
  id          String   @id @default(cuid())
  garmentId   String   @unique

  meshKey     String   // GLB object key in R2
  textureKey  String?  // Texture image object key
  thumbnailKey String? // 3D preview thumbnail object key

  polyCount   Int?
  fileSize    Int?     // In bytes

  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  garment Garment @relation(fields: [garmentId], references: [id], onDelete: Cascade)

  @@map("garment_3d_assets")
}

// ============================================
// OUTFITS
// ============================================

model Outfit {
  id          String       @id @default(cuid())
  userId      String
  name        String?
  source      OutfitSource @default(WARDROBE)
  occasion    Occasion?

  // AI-generated score
  matchScore  Float?       // 0-100, how well items match

  // Preview
  previewKey  String?      // Composite preview image object key (see §3.6)

  isGenerated Boolean      @default(false) // AI-generated vs user-created
  isSaved     Boolean      @default(false) // User saved this suggestion

  createdAt   DateTime     @default(now())
  updatedAt   DateTime     @updatedAt

  // Relations
  user        User         @relation(fields: [userId], references: [id], onDelete: Cascade)
  items       OutfitItem[]
  schedules   OutfitSchedule[]
  history     OutfitHistory[]
  tryOnRenders TryOnRender[]

  @@index([userId, createdAt])
  @@index([userId, occasion])
  @@map("outfits")
}

// Durable cache of the latest virtual try-on render per (user, outfit, output, pose) -- at most 6 rows
// per outfit, so alternating option sets do not evict each other. Reusable only while avatarId and
// contentHash still match the current avatar version / outfit content. R2 keys, never URLs.
model TryOnRender {
  id           String   @id @default(cuid())
  userId       String
  avatarId     String
  outfitId     String
  output       String   // PREVIEW | SCENE | BOTH -- the option set this render was made for
  pose         String   // FRONT_STANDING | THREE_QUARTER_STANDING
  contentHash  String   // sha256 of the canonical render input, computed when the job was requested
  previewKey   String
  sceneKey     String?
  thumbnailKey String?
  jobId        String   // ProcessingJob that produced this render
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt

  user   User   @relation(fields: [userId], references: [id], onDelete: Cascade)
  avatar Avatar @relation(fields: [avatarId], references: [id], onDelete: Cascade)
  outfit Outfit @relation(fields: [outfitId], references: [id], onDelete: Cascade)

  @@unique([userId, outfitId, output, pose])
  @@index([avatarId])
  @@map("try_on_renders")
}

model OutfitItem {
  id          String   @id @default(cuid())
  outfitId    String

  // Either from wardrobe OR vendor catalog — EXACTLY one must be set.
  // Enforced by a DB CHECK constraint added via migration SQL:
  //   CHECK ((garment_id IS NULL) <> (catalog_item_id IS NULL))
  // (see DATA_LIFECYCLE.md §7) plus service-layer validation.
  // NOTE: both relations cascade. SetNull would null the FK of a deleted garment/catalog item and
  // violate the XOR CHECK (a 500 on garment delete, and a failing account purge). An outfit left
  // with no items is kept; it just cannot be rendered (OUTFIT_NOT_READY).
  garmentId      String?
  catalogItemId  String?

  // Position in outfit
  category    GarmentCategory

  // Size recommendation (for vendor items)
  sizeRecommendation SizeRecommendation?

  createdAt   DateTime @default(now())

  outfit      Outfit       @relation(fields: [outfitId], references: [id], onDelete: Cascade)
  garment     Garment?     @relation(fields: [garmentId], references: [id], onDelete: Cascade)
  catalogItem CatalogItem? @relation(fields: [catalogItemId], references: [id], onDelete: Cascade)

  @@index([outfitId])
  @@map("outfit_items")
}

model OutfitSchedule {
  id        String   @id @default(cuid())
  userId    String
  outfitId  String
  date      DateTime @db.Date

  // Optional event link
  calendarEventId String?

  notes     String?

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  user    User    @relation(fields: [userId], references: [id], onDelete: Cascade)
  outfit  Outfit  @relation(fields: [outfitId], references: [id], onDelete: Cascade)
  event   CalendarEvent? @relation(fields: [calendarEventId], references: [id], onDelete: Cascade)

  // No plain unique(userId, date): users legitimately plan several outfits per day (gym in the
  // morning, wedding in the evening -- SRS UC-14 "events and daily activities"), one per SLOT: the
  // day's general slot (calendarEventId IS NULL) and each event's own slot. Two hand-written PARTIAL
  // unique indexes enforce that (migration 20261023120000_outfit_schedule_slots; Prisma cannot
  // express them): outfit_schedules_general_slot_key (userId, date) WHERE calendarEventId IS NULL and
  // outfit_schedules_event_slot_key (userId, calendarEventId) WHERE calendarEventId IS NOT NULL.
  // An event's plan is deleted with the event (Cascade): SetNull would turn it into a general entry
  // that could clash with the day's own. Dates are interpreted in the user's timezone.
  @@index([userId, date])
  @@map("outfit_schedules")
}

model OutfitHistory {
  id        String   @id @default(cuid())
  userId    String
  outfitId  String
  wornAt    DateTime @default(now())

  // Optional feedback
  rating    Int?     // 1-5
  notes     String?

  user   User   @relation(fields: [userId], references: [id], onDelete: Cascade)
  outfit Outfit @relation(fields: [outfitId], references: [id], onDelete: Cascade)

  @@index([userId, wornAt])
  @@map("outfit_history")
}

// ============================================
// CALENDAR
// ============================================

model CalendarEvent {
  id            String    @id @default(cuid())
  userId        String

  title         String
  description   String?

  // When
  startAt       DateTime
  endAt         DateTime?
  isAllDay      Boolean   @default(false)

  // Where
  location      String?
  latitude      Float?
  longitude     Float?
  isIndoor      Boolean?

  // Context for outfit suggestions
  occasion      Occasion?
  dressCode     String?

  // External sync
  googleEventId String?   // Google Calendar event ID
  timezone      String?   // IANA tz of the event (e.g. "Asia/Colombo") — required for correct outfit-day mapping

  createdAt     DateTime  @default(now())
  updatedAt     DateTime  @updatedAt

  user     User             @relation(fields: [userId], references: [id], onDelete: Cascade)
  schedules OutfitSchedule[]

  @@index([userId, startAt])
  @@unique([userId, googleEventId]) // idempotent Google sync — re-syncing must upsert, not duplicate
  @@map("calendar_events")
}

model CalendarConnection {
  id           String   @id @default(cuid())
  userId       String   @unique
  provider     String   @default("google")

  // OAuth tokens — encrypted at the application layer (AES-256-GCM, SECURITY.md §4.3)
  // before storage; these grant live access to the user's calendar.
  accessTokenEnc  String
  refreshTokenEnc String
  tokenExpiresAt  DateTime
  scope           String

  lastSyncedAt DateTime?
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@map("calendar_connections")
}

// ============================================
// USER PREFERENCES
// ============================================

model UserPreference {
  id        String   @id @default(cuid())
  userId    String

  key       String   // "preferred_styles", "disliked_colors", "favorite_brands"
  value     Json     // Flexible JSON storage

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([userId, key])
  @@map("user_preferences")
}

// ============================================
// VENDOR & CATALOG (Stage 2)
// ============================================

model Vendor {
  id            String   @id @default(cuid())
  name          String
  slug          String   @unique
  logoUrl       String?
  websiteUrl    String?

  // Contact
  contactEmail  String

  // Status
  isActive      Boolean  @default(true)
  isVerified    Boolean  @default(false)

  // API access
  apiKeyHash    String?  @unique

  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt

  // Relations
  members       VendorMember[]
  catalogItems  CatalogItem[]
  sizeCharts    SizeChart[]

  @@map("vendors")
}

model VendorMember {
  id        String   @id @default(cuid())
  userId    String   @unique
  vendorId  String
  role      Role     @default(VENDOR_MEMBER)

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  user   User   @relation(fields: [userId], references: [id], onDelete: Cascade)
  vendor Vendor @relation(fields: [vendorId], references: [id], onDelete: Cascade)

  @@index([vendorId])
  @@map("vendor_members")
}

model CatalogItem {
  id          String          @id @default(cuid())
  vendorId    String

  // Product info
  name        String
  description String?
  category    GarmentCategory
  style       GarmentStyle?

  // Pricing — NEVER Float for money (binary floats can't represent 19.99; sums drift)
  price       Decimal         @db.Decimal(10, 2)
  currency    String          @default("USD") // ISO 4217

  // URLs / keys
  productUrl  String          // Redirect URL to the vendor's own site (external, stays a URL)
  imageKey    String          // R2 object key of the processed catalog image (see §3.6)

  // Colors
  primaryColor String?

  // Availability
  availableSizes String[]     // ["XS", "S", "M", "L", "XL"]
  inStock     Boolean         @default(true)

  // Delivery
  estimatedDeliveryDays Int?  // Average delivery time

  // Tracking — denormalized convenience counter only; the analytics source of
  // truth is CatalogEvent (impressions AND clicks), aggregated nightly.
  clickCount  Int             @default(0)

  isActive    Boolean         @default(true)

  createdAt   DateTime        @default(now())
  updatedAt   DateTime        @updatedAt

  // Relations
  vendor      Vendor          @relation(fields: [vendorId], references: [id], onDelete: Cascade)
  asset3D     Catalog3DAsset?
  outfitItems OutfitItem[]
  catalogEvents CatalogEvent[]

  @@index([vendorId, category])
  @@index([vendorId, isActive])
  @@map("catalog_items")
}

model Catalog3DAsset {
  id            String   @id @default(cuid())
  catalogItemId String   @unique

  meshKey       String
  textureKey    String?
  thumbnailKey  String?

  polyCount     Int?
  fileSize      Int?

  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt

  catalogItem CatalogItem @relation(fields: [catalogItemId], references: [id], onDelete: Cascade)

  @@map("catalog_3d_assets")
}

// Raw analytics events — the source of truth behind the vendor dashboard
// (impressions, clicks, CTR). Without this table the analytics endpoint has
// nothing to report from. CONSUMER-PRIVATE: userId exists only for dedup and
// is NEVER exposed to vendor-facing queries; rows are aggregated nightly and
// pruned after 90 days (DATA_LIFECYCLE.md §3, §6 — k-anonymity floor k=20).
model CatalogEvent {
  id            String           @id @default(cuid())
  catalogItemId String
  vendorId      String           // denormalized for fast vendor-period aggregation
  type          CatalogEventType
  userId        String?          // nulled on account purge; never vendor-visible
  context       Json?            // coarse context only: { occasion, source } — no body data, ever
  occurredAt    DateTime         @default(now())

  catalogItem CatalogItem @relation(fields: [catalogItemId], references: [id], onDelete: Cascade)

  @@index([vendorId, occurredAt])
  @@index([catalogItemId, type, occurredAt])
  @@map("catalog_events")
}

// ============================================
// SIZE CHARTS & RECOMMENDATIONS
// ============================================

model SizeChart {
  id        String   @id @default(cuid())
  vendorId  String
  category  GarmentCategory

  // Size mappings (JSON for flexibility)
  // Example: { "S": { "chest": 88, "waist": 72 }, "M": { "chest": 96, "waist": 80 } }
  sizeMap   Json

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  vendor Vendor @relation(fields: [vendorId], references: [id], onDelete: Cascade)

  @@unique([vendorId, category])
  @@map("size_charts")
}

model SizeRecommendation {
  id            String   @id @default(cuid())
  outfitItemId  String   @unique

  recommendedSize String  // "M", "L", etc.
  confidence      Float   // 0-1
  fitDescription  String? // "Slightly loose", "Perfect fit", "Tight around chest"

  // Comparison
  alternativeSize String? // Next best size

  createdAt DateTime @default(now())

  outfitItem OutfitItem @relation(fields: [outfitItemId], references: [id], onDelete: Cascade)

  @@map("size_recommendations")
}

// ============================================
// PROCESSING JOBS (for tracking async work)
// ============================================

model ProcessingJob {
  id          String    @id @default(cuid())   // == BullMQ jobId (CONTRACTS_AND_EVENTS.md §2.2)
  type        String    // canonical job type from the registry: "garment:process", "body:measure", …
  status      JobStatus @default(QUEUED)      // terminal states are IMMUTABLE — transitions guarded (CONTRACTS_AND_EVENTS.md §4.3)

  // Contract & tracing
  contractVersion String              // contract semver the payload was written against
  traceId         String?             // requestId of the originating HTTP request

  // Input/output — rows pruned after 30 days (DATA_LIFECYCLE.md §3); payload may
  // reference sensitive context and must never outlive its usefulness
  payload     Json      // Job input data (asset references are R2 keys, never URLs)
  result      Json?     // Job output data

  // Error tracking
  errorCode    String?  // worker error code namespace (CONTRACTS_AND_EVENTS.md §4.2)
  errorMessage String?
  attempts     Int      @default(0)
  maxAttempts  Int      @default(3)

  // Timing
  queuedAt    DateTime  @default(now())
  startedAt   DateTime?
  completedAt DateTime?

  // Reference
  userId      String?
  entityId    String?   // garmentId, avatarId, etc.
  entityType  String?   // "garment", "avatar", "outfit"
  inputHash   String?   // sha256 of the job's canonical input; lets result handlers persist caches keyed to the *requested* content

  @@index([status])
  @@index([userId, type])
  @@index([entityType, entityId]) // "what jobs touched this garment?" lookups
  @@map("processing_jobs")
}
```

---

## 3. Key Design Decisions

### 3.1 Why CUID for IDs?

- **URL-safe:** No special characters
- **Sortable:** Time-based ordering (unlike UUID v4)
- **Collision-resistant:** Safe for distributed generation
- **Not sequential:** Doesn't expose record count (security)

### 3.2 Why JSON for Size Charts?

Size charts vary dramatically between vendors. Some have 5 sizes (XS–XL), others have numbered sizes (36–48), and some have unique dimensions. JSON provides the flexibility to accommodate all formats without schema changes.

### 3.3 Why Separate 3D Asset Tables?

Not every garment or catalog item will have a 3D asset (especially in Stage 1). Separating them:

- Avoids nullable columns on the main table
- Allows independent processing status
- Makes it easy to add/replace 3D assets without touching the garment record

### 3.4 Why `OutfitHistory` Separate from `OutfitSchedule`?

- **Schedule** = planned (future)
- **History** = actually worn (past, with optional rating)
- Users may not follow their schedule, so we track actual usage separately
- History drives the "don't repeat" algorithm

### 3.5 Why `UserPreference` as Key-Value?

Preferences evolve rapidly during development. Using a flexible JSON key-value structure allows us to add new preference types without database migrations. Once stable, we can normalize specific preferences into their own columns.

**Known keys (written by `PUT /users/me/preferences`, read by the recommender snapshot, one shared parser in `@serendeva/types`):**

| `key` | `value` (JSON) | Snapshot name (`CONTRACTS_AND_EVENTS.md` §3.7) |
|---|---|---|
| `preferred_styles` | array of 1–8 distinct `GarmentStyle` values, ranked order kept | `preferences.preferredStyles` |
| `disliked_colors` | array of 1–12 distinct upper-case `#RRGGBB` strings | `preferences.dislikedColors` |

"No preference" is *no row*: an empty list is never stored (the API deletes the row). A value that is not in the shape above is ignored by the reader (left out of the snapshot), never forwarded. `favorite_brands` is reserved and unused. Rows cascade with the user (`onDelete: Cascade`), so account purge removes them.

### 3.6 Asset Columns Store R2 **Keys**, Never URLs

Every `*Key` column (`meshKey`, `originalImageKey`, …) holds an R2 **object key** (e.g. `users/usr_1/garments/gar_1/processed.png`), not a URL. Reasons:

- Private assets are served via **signed URLs with 1-hour expiry** (`SECURITY.md` §4.3). A URL stored in the DB is either already expired (useless) or permanent (defeats the signing policy).
- Keys survive domain/CDN changes; URLs rot.
- Job payloads carry keys too — a signed URL would expire while a job waits in a backlog (`CONTRACTS_AND_EVENTS.md` §3.1).

Response DTOs mint signed URLs from keys at read time. The key scheme is defined in `CONTRACTS_AND_EVENTS.md` §6.

### 3.7 Money Is `Decimal`, Never `Float`

`Float` cannot represent most decimal prices exactly (`19.99` isn't a binary float) and accumulates drift under aggregation. All monetary columns use `Decimal @db.Decimal(10, 2)` + an ISO-4217 `currency` column. `Float` remains fine for measurements and scores.

### 3.8 Where Are the Body Photos?

Nowhere — deliberately. Body photos are transient inputs (`tmp/body-photos/…`, destroyed after processing) per SRS FR-09. Only derived data (`BodyMetrics`, avatar mesh) is persisted. See `DATA_LIFECYCLE.md` §1; never add a body-photo column.

---

## 4. Indexes Strategy

| Table              | Index                    | Purpose                                     |
| ------------------ | ------------------------ | ------------------------------------------- |
| `garments`         | `(userId, status)`       | Filter user's garments by processing status |
| `garments`         | `(userId, category)`     | Filter by clothing type                     |
| `garments`         | `(userId, lastWornAt)`   | Sort by recency for recommendation algo     |
| `outfits`          | `(userId, createdAt)`    | Paginated outfit history                    |
| `outfits`          | `(userId, occasion)`     | Filter by occasion type                     |
| `outfit_schedules` | `(userId, date)`         | Calendar view lookup                        |
| `outfit_history`   | `(userId, wornAt)`       | Track wearing patterns                      |
| `calendar_events`  | `(userId, startAt)`      | Upcoming events query                       |
| `catalog_items`    | `(vendorId, category)`   | Vendor catalog browsing                     |
| `catalog_events`   | `(vendorId, occurredAt)` | Nightly analytics aggregation               |
| `processing_jobs`  | `(status)`               | Worker queue processing                     |
| `processing_jobs`  | `(entityType, entityId)` | Entity → job history lookups                |
| `processing_jobs`  | `(userId, queuedAt DESC, id DESC)`, `(userId, status)` | `GET /jobs`: caller's jobs newest first; `?status=active` on every WebSocket reconnect |
| `processing_jobs`  | `UNIQUE (userId, entityId) WHERE type='avatar:render-try-on' AND status IN ('QUEUED','PROCESSING')` | At most one in-flight try-on render per user+outfit (hand-written partial index in the `add_try_on_render` migration) |
| `outfit_schedules` | `UNIQUE (userId, date) WHERE calendarEventId IS NULL`, `UNIQUE (userId, calendarEventId) WHERE calendarEventId IS NOT NULL` | One outfit per slot: the day's general slot and each event's slot (hand-written partial indexes in the `outfit_schedule_slots` migration). The API reads the clashing row back to tell a repeat (200) from a different outfit (409 `SCHEDULE_SLOT_TAKEN`). The event FK is `ON DELETE CASCADE`: a plan goes with its event, since `SET NULL` could clash with the day's own entry |
| `try_on_renders`   | `UNIQUE (userId, outfitId, output, pose)`, `(avatarId)` | One cached render per user+outfit+option set; cascade cleanup by avatar |

---

## 5. Data Migration Strategy

1. **Always use Prisma Migrate** — application code never issues raw SQL. **One carve-out:** hand-written SQL is allowed _inside generated migration files_ for things Prisma's DSL can't express — the `OutfitItem` XOR CHECK constraint and the case-insensitive email index (see `DATA_LIFECYCLE.md` §7). Use `prisma migrate dev --create-only`, edit, and comment the migration with a link to that section.
2. **Name migrations descriptively** — `add-garment-3d-assets`, not `migration-001`
3. **Test migrations against a throwaway Postgres** (a CI `services: postgres` container or staging) before applying to production
4. **Rollback plan** — destructive changes (drop/rename) ship in two releases: additive + backfill first, removal after (`OPERATIONS_AND_RELIABILITY.md` §10). Never `migrate down` against production data.
5. **Data backfill** — write idempotent scripts for data transformations
6. **Connection strings (Prisma 7)** — migrations/CLI read `DATABASE_URL` from `prisma.config.ts`; the app connects through the `@prisma/adapter-pg` driver adapter built from `DATABASE_URL` (`packages/database/src/client.ts`). One `DATABASE_URL` covers both; add a pooler / separate direct URL only if PgBouncer is introduced later (`OPERATIONS_AND_RELIABILITY.md` §8.1)
