import { expect, test } from '@playwright/test';
import { expectNoAxeViolations, mockApi, type ApiCall, type MockRoutes } from './api-mock';

// A made-up key in the real shape; the mocked API never sees a real one.
const NEW_KEY = 'srd_E2eOnlyKeyValue0123456789abcdefghijklmnop';
const CREATED_AT = '2026-12-22T10:00:00.000Z';
const RENEWS = { data: { accessToken: 'renewed', refreshToken: 'rt' } } as const;

const vendor = (apiKeyCreatedAt: string | null): { readonly data: unknown } => ({
  data: {
    id: 'v1',
    name: 'Atelier Nine',
    slug: 'atelier-nine',
    logoUrl: null,
    websiteUrl: null,
    contactEmail: 'hello@atelier.test',
    isVerified: false,
    isActive: true,
    apiKeyCreatedAt,
  },
});
const account = (role: string): { readonly data: unknown } => ({
  data: { id: 'u1', email: 'admin@atelier.test', firstName: 'A', lastName: 'B', role },
});

const calls = (all: readonly ApiCall[], call: string): number =>
  all.filter((entry) => entry.call === call).length;

test.describe('API keys', () => {
  test('should let a vendor admin generate a key and see it once, never again after a reload', async ({
    page,
  }) => {
    const routes: Record<string, MockRoutes[string]> = {
      '/auth/refresh': RENEWS,
      '/users/me': account('VENDOR_ADMIN'),
      '/vendors/me': vendor(null),
      'POST /vendors/me/api-keys': { data: { apiKey: NEW_KEY, createdAt: CREATED_AT } },
    };
    const apiCalls = await mockApi(page, routes);
    await page.goto('/api-keys');

    await expect(page.getByRole('heading', { name: 'API keys', level: 1 })).toBeVisible();
    await expect(page.getByText(/No key yet/)).toBeVisible();
    await expectNoAxeViolations(page);

    // By keyboard: open the confirm, generate, and (below) close with Escape.
    await page.getByRole('button', { name: 'Generate a key' }).focus();
    await page.keyboard.press('Enter');
    const confirm = page.getByRole('dialog', { name: 'Generate an API key?' });
    await expect(confirm).toBeVisible();
    routes['/vendors/me'] = vendor(CREATED_AT);
    await confirm.getByRole('button', { name: 'Generate key' }).focus();
    await page.keyboard.press('Enter');

    const reveal = page.getByRole('dialog', { name: 'Your new API key' });
    await expect(reveal.getByLabel('API key')).toHaveValue(NEW_KEY);
    await expectNoAxeViolations(page);
    await page.keyboard.press('Escape');
    await expect(reveal).toBeHidden();
    await expect(page.getByText(/Created 22 December 2026/)).toBeVisible();
    expect(await page.content()).not.toContain(NEW_KEY);
    expect(calls(apiCalls, 'POST /vendors/me/api-keys')).toBe(1);

    // Nothing the browser keeps holds the key.
    const stored = await page.evaluate(() =>
      JSON.stringify([{ ...window.localStorage }, { ...window.sessionStorage }, document.cookie]),
    );
    expect(stored).not.toContain(NEW_KEY);

    await page.reload();
    await expect(page.getByText(/Created 22 December 2026/)).toBeVisible();
    expect(await page.content()).not.toContain(NEW_KEY);
    expect(calls(apiCalls, 'POST /vendors/me/api-keys')).toBe(1);
  });

  test('should have no accessibility violations in dark, with the key on screen', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await mockApi(page, {
      '/auth/refresh': RENEWS,
      '/users/me': account('VENDOR_ADMIN'),
      '/vendors/me': vendor(CREATED_AT),
      'POST /vendors/me/api-keys': { data: { apiKey: NEW_KEY, createdAt: CREATED_AT } },
    });
    await page.goto('/api-keys');

    await expect(page.getByText(/Created 22 December 2026/)).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Generate a new key' }).click();
    await page.getByRole('button', { name: 'Replace key' }).click();
    await expect(page.getByLabel('API key', { exact: true })).toHaveValue(NEW_KEY);
    await expectNoAxeViolations(page);
  });

  test('should revoke the key after a confirm', async ({ page }) => {
    const routes: Record<string, MockRoutes[string]> = {
      '/auth/refresh': RENEWS,
      '/users/me': account('VENDOR_ADMIN'),
      '/vendors/me': vendor(CREATED_AT),
      'DELETE /vendors/me/api-keys': { status: 204 },
    };
    const apiCalls = await mockApi(page, routes);
    await page.goto('/api-keys');

    await page.getByRole('button', { name: 'Revoke key' }).click();
    const dialog = page.getByRole('dialog', { name: 'Revoke the API key?' });
    routes['/vendors/me'] = vendor(null);
    await dialog.getByRole('button', { name: 'Revoke key' }).click();

    await expect(
      page.getByRole('region', { name: /Notifications/ }).getByText('API key revoked'),
    ).toBeVisible();
    await expect(page.getByText(/No key yet/)).toBeVisible();
    expect(calls(apiCalls, 'DELETE /vendors/me/api-keys')).toBe(1);
  });

  test('should explain the hourly limit when the API refuses with 429', async ({ page }) => {
    await mockApi(page, {
      '/auth/refresh': RENEWS,
      '/users/me': account('VENDOR_ADMIN'),
      '/vendors/me': vendor(null),
      'POST /vendors/me/api-keys': { status: 429, code: 'RATE_LIMITED' },
    });
    await page.goto('/api-keys');

    await page.getByRole('button', { name: 'Generate a key' }).click();
    await page.getByRole('button', { name: 'Generate key' }).click();

    await expect(page.getByRole('dialog').getByRole('alert')).toHaveText(/Too many attempts/);
  });

  test('should show a vendor member the key status but no way to change it', async ({ page }) => {
    const apiCalls = await mockApi(page, {
      '/auth/refresh': RENEWS,
      '/users/me': account('VENDOR_MEMBER'),
      '/vendors/me': vendor(CREATED_AT),
    });
    await page.goto('/api-keys');

    await expect(page.getByText(/Only a vendor admin can create or revoke/)).toBeVisible();
    await expect(page.getByRole('button', { name: /Generate/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Revoke key' })).toHaveCount(0);
    expect(apiCalls.some((entry) => entry.call.includes('/api-keys'))).toBe(false);
    await expectNoAxeViolations(page);
  });
});
