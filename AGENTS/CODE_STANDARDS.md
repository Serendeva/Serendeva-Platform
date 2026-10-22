# Séréndeva — Code Standards

> Coding conventions, patterns, and quality standards for the entire platform.

---

## 1. Core Principles

| Principle | Application |
|---|---|
| **Clean Code** | Readable, self-documenting, minimal complexity |
| **SOLID** | Single responsibility, open/closed, Liskov substitution, interface segregation, dependency inversion |
| **DRY** | Don't Repeat Yourself — extract shared logic to `@serendeva/utils` |
| **KISS** | Keep It Simple, Stupid — no premature abstraction |
| **YAGNI** | You Aren't Gonna Need It — build what's required now |

---

## 2. TypeScript Standards

### 2.1 General Rules

```typescript
// ✅ GOOD: Explicit types for function signatures
function calculateFitScore(
  userMeasurements: BodyMetrics,
  garmentSizes: GarmentSize,
): FitResult {
  // ...
}

// ❌ BAD: Any types, implicit returns
function calculateFitScore(user: any, garment: any) {
  // ...
}
```

| Rule | Standard |
|---|---|
| **Strict mode** | `"strict": true` in `tsconfig.json` — always |
| **No `any`** | Use `unknown` if type is truly unknown; define proper types |
| **No `!` assertions** | Use proper null checks or optional chaining |
| **Enums** | Use `const` objects or union types instead of TS enums |
| **Interfaces vs Types** | Use `interface` for objects, `type` for unions/intersections |
| **Immutability** | Prefer `readonly` properties, `as const` assertions |
| **Async/Await** | Always use async/await, never raw `.then()` chains |

### 2.2 Naming Conventions

| Element | Convention | Example |
|---|---|---|
| **Files** | `kebab-case` | `wardrobe.service.ts` |
| **Classes** | `PascalCase` | `WardrobeService` |
| **Interfaces** | `PascalCase` (no `I` prefix) | `WardrobeItem` (not `IWardrobeItem`) |
| **Functions/Methods** | `camelCase` | `getOutfitSuggestions()` |
| **Constants** | `SCREAMING_SNAKE_CASE` | `MAX_UPLOAD_SIZE` |
| **Variables** | `camelCase` | `garmentCount` |
| **Booleans** | `is/has/can/should` prefix | `isActive`, `hasAvatar` |
| **Event handlers** | `handle` prefix | `handleUpload()` |
| **DTOs** | `PascalCase` + `Dto` suffix | `CreateGarmentDto` |
| **Zod schemas** | `camelCase` + `Schema` suffix | `createGarmentSchema` |

> **One source of validation truth:** derive NestJS DTO classes from the shared Zod schemas with `nestjs-zod` (`class CreateGarmentDto extends createZodDto(createGarmentSchema) {}`) instead of hand-writing parallel class-validator rules. Maintaining the same rules twice (Zod in `@serendeva/types` + decorators in DTOs) guarantees they drift apart; `nestjs-zod` keeps pipes and Swagger working while Zod remains the single definition. Queue/socket/cross-repo names (job types, event names, R2 keys, Redis namespaces) follow `CONTRACTS_AND_EVENTS.md` §1.

### 2.3 File Organization

```typescript
// Order of imports (enforced by ESLint)
// 1. Node built-ins
import { readFile } from 'node:fs/promises';

// 2. External packages
import { Injectable } from '@nestjs/common';
import { PrismaService } from '@serendeva/database';

// 3. Internal modules (absolute paths)
import { WardrobeRepository } from './wardrobe.repository';

// 4. Types/interfaces
import type { GarmentCreateInput } from './types';

// 5. Constants
import { MAX_GARMENT_COUNT } from './constants';
```

### 2.4 React Native (`apps/mobile`) and React (`apps/web`) conventions

| Topic | Standard |
|---|---|
| **File names (mobile)** | Components and screens `PascalCase.tsx` (`WardrobeScreen.tsx`, `GarmentCard.tsx`); hooks `useThing.ts`; domain/data classes `PascalCase.ts`; helpers `camelCase.ts` or `kebab-case.ts` already in the folder; tests `kebab-case.test.ts(x)`. Match the folder you are in. The kebab-case rule in §2.2 applies to `apps/api`, `apps/web` and packages. |
| **Components** | One component per file, named like the file; function components only; props as a `readonly` interface; explicit return type `ReactElement` (or `ReactElement \| null`) |
| **Styling** | `StyleSheet.create` with tokens from the design system; no raw colour, size, font or radius in `features/` or `core/` (ESLint blocks colour literals). A real exception needs `// design-exception: <reason>` and a line in the PR |
| **State and data** | Server data through TanStack Query hooks; local UI state with `useState`; no `.then()` chains; mutation callbacks may be used for navigation on success |
| **Layering** | Simple features: `screens/ components/ hooks/ api/`. Complex features (`outfits`, `try-on`, `body-scan`): `presentation / domain / data`. Features never import each other; `core/` never imports `features/` |
| **Icons** | Lucide, imported per icon (`lucide-react-native/icons/camera`) so the whole set is not bundled |
| **Accessibility** | Every control has a role and label; targets ≥ 44 pt; status is never colour alone; decorative views are hidden from the reader; `accessibilityLiveRegion="polite"` for async status |
| **Dependencies** | Expo-compatible only (runs in Expo Go); install with `npx expo install` |

---

## 3. NestJS Patterns

### 3.1 Module Structure

Every feature module follows this pattern:

```
feature/
├── feature.module.ts          # Module definition
├── feature.controller.ts      # HTTP layer (thin — delegates to service)
├── feature.service.ts         # Business logic
├── feature.repository.ts      # Data access (optional, for complex queries)
├── dto/
│   ├── create-feature.dto.ts
│   ├── update-feature.dto.ts
│   └── feature-response.dto.ts
├── entities/                   # Domain entities (if needed beyond Prisma types)
├── guards/                     # Feature-specific guards
├── processors/                 # BullMQ job processors
├── events/                     # Event emitters/handlers
└── __tests__/
    ├── feature.controller.spec.ts
    ├── feature.service.spec.ts
    └── feature.e2e-spec.ts
```

### 3.2 Controller Pattern (Thin Controller)

```typescript
@Controller('wardrobe')
@ApiTags('Wardrobe')
@UseGuards(JwtAuthGuard)
export class WardrobeController {
  constructor(private readonly wardrobeService: WardrobeService) {}

  @Post('garments')
  @ApiOperation({ summary: 'Upload a new garment' })
  @ApiResponse({ status: 201, type: GarmentResponseDto })
  @UseInterceptors(FileInterceptor('image'))
  async createGarment(
    @CurrentUser() user: UserPayload,
    @Body() dto: CreateGarmentDto,
    @UploadedFile() image: Express.Multer.File,
  ): Promise<GarmentResponseDto> {
    // Controller is THIN — only handles HTTP concerns
    return this.wardrobeService.createGarment(user.id, dto, image);
  }
}
```

### 3.3 Service Pattern (Business Logic)

```typescript
@Injectable()
export class WardrobeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly queue: QueueService,
  ) {}

  async createGarment(
    userId: string,
    dto: CreateGarmentDto,
    image: Express.Multer.File,
  ): Promise<GarmentResponseDto> {
    // 1. Validate business rules (garment quota, active-job quota)
    await this.validateGarmentLimit(userId);

    // 2. Create the DB record FIRST — every R2 object must have an owning row
    //    from birth (DATA_LIFECYCLE.md §2, §5)
    const garment = await this.prisma.garment.create({
      data: { userId, status: GarmentStatus.UPLOADING, ...dto },
    });

    // 3. Sanitize (magic bytes, sharp re-encode/EXIF-strip) and stream to R2;
    //    store the object KEY, never a URL (DATABASE_SCHEMA.md §3.6)
    const originalImageKey = await this.storage.uploadSanitized(
      image,
      `users/${userId}/garments/${garment.id}/original`,
    );

    // 4. Mark processing + enqueue, payload per CONTRACTS_AND_EVENTS.md §3.2
    await this.prisma.garment.update({
      where: { id: garment.id },
      data: { originalImageKey, status: GarmentStatus.PROCESSING },
    });
    await this.queue.enqueue('garment', 'garment:process', {
      userId,
      data: { garmentId: garment.id, originalImageKey, options: { generate3d: false } },
    }); // QueueService adds the envelope: contractVersion, jobId (== ProcessingJob.id), traceId

    return GarmentResponseDto.from(garment);
  }
}
```

### 3.4 Repository Pattern (Complex Queries)

Use repositories only when queries become complex. For simple CRUD, use Prisma directly in the service.

```typescript
@Injectable()
export class WardrobeRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findUserGarmentsWithFilters(
    userId: string,
    filters: GarmentFilters,
  ): Promise<GarmentWithMetadata[]> {
    return this.prisma.garment.findMany({
      where: {
        userId,
        category: filters.category ?? undefined,
        color: filters.color ? { hasSome: filters.color } : undefined,
        status: GarmentStatus.READY,
      },
      include: {
        metadata: true,
        _count: { select: { outfits: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: filters.limit ?? 50,
      skip: filters.offset ?? 0,
    });
  }
}
```

---

## 4. Design Patterns

### 4.1 Strategy Pattern — Outfit Recommendation

```typescript
// Strategy interface
interface RecommendationStrategy {
  generate(context: RecommendationContext): Promise<OutfitSuggestion[]>;
}

// Concrete strategies
class DailyRecommendation implements RecommendationStrategy { /* ... */ }
class EventRecommendation implements RecommendationStrategy { /* ... */ }
class WeatherBasedRecommendation implements RecommendationStrategy { /* ... */ }

// Context
@Injectable()
class OutfitRecommender {
  constructor(
    @Inject('STRATEGIES') 
    private readonly strategies: Map<string, RecommendationStrategy>,
  ) {}

  async recommend(type: string, context: RecommendationContext) {
    const strategy = this.strategies.get(type);
    if (!strategy) throw new NotFoundException(`Strategy ${type} not found`);
    return strategy.generate(context);
  }
}
```

### 4.2 Factory Pattern — 3D Asset Generation

```typescript
interface AssetGenerator {
  generate(input: AssetInput): Promise<Asset3D>;
}

class GarmentGenerator implements AssetGenerator { /* ... */ }
class AvatarGenerator implements AssetGenerator { /* ... */ }

@Injectable()
class AssetGeneratorFactory {
  create(type: AssetType): AssetGenerator {
    switch (type) {
      case AssetType.GARMENT: return new GarmentGenerator();
      case AssetType.AVATAR: return new AvatarGenerator();
      default: throw new Error(`Unknown asset type: ${type}`);
    }
  }
}
```

### 4.3 Observer Pattern — Event-Driven Processing

```typescript
// Event
class GarmentProcessedEvent {
  constructor(
    public readonly garmentId: string,
    public readonly userId: string,
    public readonly metadata: GarmentMetadata,
  ) {}
}

// Handler
@EventsHandler(GarmentProcessedEvent)
class UpdateOutfitSuggestionsHandler 
  implements IEventHandler<GarmentProcessedEvent> 
{
  async handle(event: GarmentProcessedEvent) {
    // Recalculate outfit suggestions when wardrobe changes
    await this.outfitService.refreshSuggestions(event.userId);
  }
}
```

### 4.4 Builder Pattern — Complex Query Construction

```typescript
class OutfitQueryBuilder {
  private filters: OutfitFilters = {};

  forUser(userId: string) { this.filters.userId = userId; return this; }
  withCategory(cat: string) { this.filters.category = cat; return this; }
  forWeather(weather: Weather) { this.filters.weather = weather; return this; }
  forOccasion(occasion: string) { this.filters.occasion = occasion; return this; }
  excludeRecentlyWorn(days: number) { this.filters.excludeDays = days; return this; }
  
  build(): OutfitFilters { return { ...this.filters }; }
}
```

---

## 5. Error Handling

### 5.1 Custom Exception Classes

```typescript
// Domain-specific exceptions
export class GarmentLimitExceededException extends BadRequestException {
  constructor(limit: number) {
    super(`Maximum garment limit of ${limit} reached`);
  }
}

export class AvatarNotReadyException extends ConflictException {
  constructor() {
    super('Avatar is still being processed. Please try again later.');
  }
}

export class VendorCatalogSyncFailedException extends ServiceUnavailableException {
  constructor(vendorId: string) {
    super(`Failed to sync catalog for vendor ${vendorId}`);
  }
}
```

### 5.2 Global Exception Filter

```typescript
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse();
    
    const { status, message, code } = this.normalizeException(exception);

    response.status(status).json({
      success: false,
      error: {
        code,
        message,
        timestamp: new Date().toISOString(),
        path: ctx.getRequest().url,
      },
    });
  }
}
```

### 5.3 Standardized API Response

```typescript
// Success response
{
  "success": true,
  "data": { /* ... */ },
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 150
  }
}

// Error response
{
  "success": false,
  "error": {
    "code": "GARMENT_LIMIT_EXCEEDED",
    "message": "Maximum garment limit of 500 reached",
    "timestamp": "2026-07-07T08:00:00.000Z",
    "path": "/api/v1/wardrobe/garments"
  }
}
```

---

## 6. Testing Standards

### 6.1 Test Structure

```
__tests__/
├── unit/                    # Pure logic tests (no DB, no network)
│   ├── wardrobe.service.spec.ts
│   └── outfit.recommender.spec.ts
├── integration/             # Tests with real DB (test containers)
│   ├── wardrobe.repository.spec.ts
│   └── auth.flow.spec.ts
└── e2e/                     # Full API tests
    ├── wardrobe.e2e-spec.ts
    └── auth.e2e-spec.ts
```

### 6.2 Testing Rules

| Rule | Standard |
|---|---|
| **Coverage Target** | ≥ 80% for services, ≥ 60% overall |
| **Unit Tests** | Test business logic in isolation, mock dependencies |
| **Integration Tests** | Use a disposable test database (a local/CI Postgres container), test real DB operations |
| **E2E Tests** | Test full API flows with SuperTest |
| **Naming** | `should [expected behavior] when [condition]` |
| **AAA Pattern** | Arrange → Act → Assert |
| **No Sleep** | Never use `setTimeout` in tests; use proper async handling |
| **Deterministic waits** | Wait for the condition you need (an `until` helper with a timeout, fake timers, an awaited event), never for elapsed time. Asserting that something does *not* happen is allowed only after the point where it would have happened |
| **Flaky tests** | A test that fails sometimes is a defect with a cause. Never re-run to green, add retries, or raise a sleep; find the unstated ordering assumption and make it explicit |
| **Seen failing** | A new or changed test must be shown to fail without the change it covers (revert or break it, then restore) |
| **Naming** | `should [expected behaviour] when [condition]`, or a plain sentence stating the behaviour (`'keeps the form as it was when the picker is cancelled'`). Keep one style per file |
| **Mobile tests** | Jest + React Native Testing Library through the real `App` and the fake backend in `__tests__/helpers/`; query by role, label and text a person would use; pure logic in `__tests__/unit/` |

### 6.3 Example Test

```typescript
describe('WardrobeService', () => {
  describe('createGarment', () => {
    it('should create garment and enqueue processing job', async () => {
      // Arrange
      const userId = 'user-123';
      const dto = { name: 'Blue Oxford Shirt' };
      const mockImage = createMockFile('shirt.jpg');

      // Act
      const result = await service.createGarment(userId, dto, mockImage);

      // Assert
      expect(result.status).toBe(GarmentStatus.PROCESSING);
      expect(storageService.upload).toHaveBeenCalledWith(
        mockImage,
        expect.stringContaining(userId),
      );
      expect(queueService.add).toHaveBeenCalledWith(
        'garment:process',
        expect.objectContaining({ garmentId: result.id }),
      );
    });

    it('should throw GarmentLimitExceededException when limit reached', async () => {
      // Arrange
      prismaService.garment.count.mockResolvedValue(500);

      // Act & Assert
      await expect(
        service.createGarment('user-123', dto, mockImage),
      ).rejects.toThrow(GarmentLimitExceededException);
    });
  });
});
```

---

## 7. Git Standards

### 7.1 Branch Strategy

```
main                    # Production-ready code
├── develop             # Integration branch
│   ├── feature/SEV-123-wardrobe-upload
│   ├── feature/SEV-456-outfit-recommendations
│   ├── fix/SEV-789-avatar-generation-crash
│   └── chore/SEV-012-update-dependencies
└── release/v1.0.0      # Release candidates
```

### 7.2 Commit Messages (Conventional Commits)

```
<type>(<scope>): <description>

[optional body]

[optional footer]
```

| Type | Usage |
|---|---|
| `feat` | New feature |
| `fix` | Bug fix |
| `refactor` | Code change that neither fixes a bug nor adds a feature |
| `docs` | Documentation only |
| `style` | Formatting, missing semicolons, etc. |
| `test` | Adding or fixing tests |
| `chore` | Build process, dependency updates |
| `perf` | Performance improvement |
| `ci` | CI/CD changes |

**Examples:**
```
feat(wardrobe): add garment background removal pipeline
fix(avatar): correct body landmark detection for side-view photos
refactor(outfit): extract recommendation strategies
docs(api): add Swagger annotations for vendor endpoints
```

### 7.3 PR Standards

- **Title:** Follows commit convention
- **Description:** What, Why, How + screenshots/videos for UI changes
- **Size:** Max 2000 lines changed, excluding lockfiles and generated files (split larger PRs)
- **Reviews:** Minimum 1 approval required
- **Checks:** All CI checks must pass (lint, test, build, type-check)

---

## 8. API Design Standards

### 8.1 REST Conventions

| Convention | Standard |
|---|---|
| **Base URL** | `/api/v1/` |
| **Resources** | Plural nouns: `/garments`, `/outfits`, `/vendors` |
| **HTTP Methods** | GET (read), POST (create), PATCH (partial update), DELETE (remove) |
| **Status Codes** | 200 (OK), 201 (Created), 204 (No Content), 400, 401, 403, 404, 409, 429, 500 |
| **Pagination** | `?page=1&limit=20` with `meta` in response |
| **Filtering** | `?category=tops&color=blue` |
| **Sorting** | `?sort=createdAt&order=desc` |
| **Versioning** | URL-based: `/api/v1/`, `/api/v2/` |

### 8.2 API Versioning Strategy

```
/api/v1/garments     ← Current stable version
/api/v2/garments     ← Next version (when breaking changes needed)
```

- v1 and v2 can coexist during migration period
- Deprecation notice 3 months before v1 sunset
- B2B partners get extended migration window

---

## 9. Logging Standards

```typescript
// Use structured logging with NestJS Logger
this.logger.log('Garment created', {
  garmentId: garment.id,
  userId: user.id,
  category: garment.category,
  processingTime: `${Date.now() - start}ms`,
});

this.logger.warn('Rate limit approaching', {
  userId: user.id,
  endpoint: '/wardrobe/garments',
  currentCount: 8,
  limit: 10,
});

this.logger.error('3D generation failed', {
  garmentId,
  error: error.message,
  stack: error.stack,
  jobId: job.id,
});
```

| Level | Usage |
|---|---|
| `error` | Application errors, failed operations, unhandled exceptions |
| `warn` | Recoverable issues, approaching limits, deprecated usage |
| `log` | Important business events (user actions, job completions) |
| `debug` | Detailed diagnostic information (disabled in production) |
| `verbose` | Extremely detailed trace (disabled in production) |

---

## 10. Documentation Standards

| What | Where | Format |
|---|---|---|
| **API Endpoints** | Swagger UI (auto-generated) | OpenAPI 3.0 decorators |
| **Architecture** | `AGENTS/` directory | Markdown documents |
| **Code Comments** | In-code | JSDoc for public APIs, inline for complex logic |
| **README** | Each `apps/` and `packages/` folder | Setup, usage, environment variables |
| **ADRs** | `docs/adr/` | Architecture Decision Records |
| **Changelog** | Root `CHANGELOG.md` | Auto-generated from conventional commits |

---

## 11. Enforcement: what is checked by a machine and what by review

Standards that are only written down drift. These are enforced; the rest rely on review and on the self-check in `AGENT_GUIDELINES.md` §2.5.

| Standard | Enforced by |
|---|---|
| No `any`, no non-null `!` (mobile, tests included) | ESLint errors in `apps/mobile/eslint.config.js` |
| No colour literals in `apps/mobile/src/features` and `src/core` | ESLint `no-restricted-syntax` error |
| Explicit return types on public functions (mobile) | ESLint `explicit-module-boundary-types` as a **warning with a ratchet**: `pnpm lint` runs with `--max-warnings=N` in `apps/mobile/package.json`, so the count can only go down. When you fix some, lower `N` in the same PR |
| PR ≤ 2000 changed lines | `.github/workflows/pr-size.yml` (label `large-pr-approved` for a justified exception) |
| App bundles for iOS and Android with no known startup crash | `pnpm --filter @serendeva/mobile bundle:check`, a CI step. Add a `{ text, why }` entry to `scripts/check-bundle.mjs` whenever a startup crash is traced to a library |
| Lint, typecheck, build, tests, contract schema, Docker images | `.github/workflows/ci.yml` |
| `PROGRESS.md`, docs, "Verified / Not verified", naming of booleans and handlers, accessibility, states shipped | Review, against the PR template checklist |

When a review keeps finding the same mistake, turn it into a lint rule or a CI check and add a row here.
