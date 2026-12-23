import { expect, test, type Page } from '@playwright/test';
import { mockApi } from './api-mock';

// BL-085: every page ships the security headers, and the enforced Content-Security-Policy blocks
// nothing the portal itself needs.

declare global {
  interface Window {
    __cspViolations?: string[];
  }
}

/** Records every CSP violation from the first byte of every page in this test. */
async function watchForViolations(page: Page): Promise<() => Promise<readonly string[]>> {
  const fromConsole: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && /Content Security Policy/i.test(message.text())) {
      fromConsole.push(message.text());
    }
  });
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      window.__cspViolations?.push(`${event.violatedDirective} blocked ${event.blockedURI}`);
    });
  });
  return async () => [...fromConsole, ...(await page.evaluate(() => window.__cspViolations ?? []))];
}

test.describe('Security headers', () => {
  for (const pathname of ['/', '/login', '/register']) {
    test(`should send the security headers and a nonce policy on ${pathname}`, async ({ page }) => {
      const response = await page.goto(pathname);
      const headers = response?.headers() ?? {};
      const policy = headers['content-security-policy'] ?? '';

      expect(policy).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/]+=*' 'strict-dynamic'/);
      expect(policy).toContain("frame-ancestors 'none'");
      expect(policy).not.toMatch(/script-src[^;]*'unsafe-(inline|eval)'/);
      expect(headers['x-content-type-options']).toBe('nosniff');
      expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
      expect(headers['x-frame-options']).toBe('DENY');
      expect(headers['permissions-policy']).toContain('camera=()');
      expect(headers['x-powered-by']).toBeUndefined();
    });
  }

  test('should give each response its own nonce', async ({ request }) => {
    const nonceOf = async (): Promise<string | undefined> =>
      (await request.get('/login'))
        .headers()
        ['content-security-policy']?.match(/'nonce-([^']+)'/)?.[1];

    const [first, second] = [await nonceOf(), await nonceOf()];

    expect(first).toBeTruthy();
    expect(first).not.toBe(second);
  });

  test('should block nothing on the public pages', async ({ page }) => {
    const violations = await watchForViolations(page);

    for (const pathname of ['/', '/register', '/login']) {
      await page.goto(pathname);
      await expect(page.getByRole('main')).toBeVisible();
    }

    expect(await violations()).toEqual([]);
  });

  test('should block nothing while signing in and opening the dashboard', async ({ page }) => {
    const violations = await watchForViolations(page);
    await mockApi(page, {
      '/auth/login': {
        data: {
          accessToken: 'access-token',
          refreshToken: 'refresh-token',
          user: { id: 'u1', email: 'vendor@example.com' },
        },
      },
      '/wardrobe/stats': { data: { totalCount: 0, byCategory: {}, mostWorn: [] } },
      '/wardrobe/garments': { data: [] },
      '/avatar': { status: 404, code: 'AVATAR_NOT_FOUND' },
    });

    await page.goto('/login');
    await page.getByLabel('Email').fill('vendor@example.com');
    await page.getByLabel('Password').fill('SecureP@ss123');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();

    expect(await violations()).toEqual([]);
  });

  test('should refuse an inline event handler, so the policy is enforced and not report-only', async ({
    page,
  }) => {
    const violations = await watchForViolations(page);
    await page.goto('/login');

    const hasRun = await page.evaluate(async () => {
      const flag = { hasRun: false };
      Object.defineProperty(window, '__inlineHandlerRan', {
        configurable: true,
        set: () => {
          flag.hasRun = true;
        },
      });
      const holder = document.createElement('div');
      holder.innerHTML = '<img alt="" src="data:," onerror="window.__inlineHandlerRan = 1">';
      document.body.append(holder);
      await new Promise<void>((resolve) => {
        document.addEventListener('securitypolicyviolation', () => resolve(), { once: true });
      });
      holder.remove();
      return flag.hasRun;
    });

    expect(hasRun).toBe(false);
    expect(await violations()).toContainEqual(expect.stringContaining('script-src-attr'));
  });
});
