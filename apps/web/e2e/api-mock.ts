import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/** Path (after /api/v1) → the `data` the API returns, or an error status and code. */
export type MockRoutes = Readonly<
  Record<string, { readonly data: unknown } | { readonly status: number; readonly code: string }>
>;

export interface MockOptions {
  /** When set, a non-auth call without `Bearer <requireToken>` gets 401, as the real API does. */
  readonly requireToken?: string;
}

/** One answered call, as `METHOD /path`, in order. */
export type ApiCalls = string[];

/**
 * Answers the portal's API calls with the standard envelope (API_DESIGN.md), so journeys run
 * without the API. Paths not listed fail the test, so a new call cannot slip by untested.
 */
export async function mockApi(
  page: Page,
  routes: MockRoutes,
  options: MockOptions = {},
): Promise<ApiCalls> {
  const calls: ApiCalls = [];
  await page.route(/\/api\/v1\//, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(/^.*\/api\/v1/, '');
    calls.push(`${request.method()} ${path}`);
    const isAuthRoute = path.startsWith('/auth/');
    const hasToken = request.headers().authorization === `Bearer ${options.requireToken}`;
    const mock =
      options.requireToken && !isAuthRoute && !hasToken
        ? { status: 401, code: 'UNAUTHORIZED' }
        : routes[path];
    if (!mock) {
      throw new Error(`Unmocked API call: ${request.method()} ${path}`);
    }
    if ('data' in mock) {
      await route.fulfill({ json: { success: true, data: mock.data } });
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

/** Fails on any WCAG 2.2 AA violation axe can detect. */
export async function expectNoAxeViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}
