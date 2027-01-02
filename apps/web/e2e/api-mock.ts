import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/**
 * Path (after /api/v1) → the `data` the API returns, or an error status and code. A key may also be
 * `METHOD /path` (e.g. `DELETE /vendors/me/api-keys`), which wins over the bare path for that method.
 */
export type MockRoutes = Readonly<
  Record<
    string,
    // `meta` carries a list's pagination, as the real envelope does.
    | { readonly data: unknown; readonly meta?: unknown }
    | { readonly status: number; readonly code: string }
    // An answer with no body, such as a DELETE's 204.
    | { readonly status: 204 }
  >
>;

export interface MockOptions {
  /** When set, a non-auth call without `Bearer <requireToken>` gets 401, as the real API does. */
  readonly requireToken?: string;
}

/** One answered call, in order. `call` is `METHOD /path`. */
export interface ApiCall {
  readonly call: string;
  readonly authorization: string | undefined;
  /** The raw request body (multipart included), or null when there is none. */
  readonly body: string | null;
}

/**
 * Answers the portal's API calls with the standard envelope (API_DESIGN.md), so journeys run
 * without the API. Paths not listed fail the test, so a new call cannot slip by untested. `routes`
 * is read on every call, so a test may change an answer half-way through.
 */
export async function mockApi(
  page: Page,
  routes: MockRoutes,
  options: MockOptions = {},
): Promise<readonly ApiCall[]> {
  const calls: ApiCall[] = [];
  await page.route(/\/api\/v1\//, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(/^.*\/api\/v1/, '');
    calls.push({
      call: `${request.method()} ${path}`,
      authorization: request.headers().authorization,
      body: request.postData(),
    });
    const isAuthRoute = path.startsWith('/auth/');
    const hasToken = request.headers().authorization === `Bearer ${options.requireToken}`;
    const mock =
      options.requireToken && !isAuthRoute && !hasToken
        ? { status: 401, code: 'UNAUTHORIZED' }
        : (routes[`${request.method()} ${path}`] ?? routes[path]);
    if (!mock) {
      throw new Error(`Unmocked API call: ${request.method()} ${path}`);
    }
    if (!('code' in mock) && 'status' in mock) {
      await route.fulfill({ status: mock.status });
      return;
    }
    if ('data' in mock) {
      const meta = 'meta' in mock ? { meta: mock.meta } : {};
      await route.fulfill({ json: { success: true, data: mock.data, ...meta } });
      return;
    }
    await route.fulfill({
      status: mock.status,
      json: {
        success: false,
        error: {
          code: mock.code,
          message: mock.code,
          timestamp: new Date(0).toISOString(),
          path: `/api/v1${path}`,
        },
      },
    });
  });
  return calls;
}

/**
 * Fails on any WCAG 2.2 AA violation axe can detect. Waits first for the animations that end (a
 * dialog fading in) to finish: mid-fade, text and its background are blended and measure too low.
 * Endless ones, such as a skeleton's pulse, are not waited for.
 */
export async function expectNoAxeViolations(page: Page): Promise<void> {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity)
        .map(async (animation) => {
          try {
            await animation.finished;
          } catch {
            // Cancelled because the element left the page: nothing to wait for.
          }
        }),
    ),
  );
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}
