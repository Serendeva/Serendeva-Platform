import { expect, test, type Page } from '@playwright/test';
import { expectNoAxeViolations, mockApi, type MockRoutes } from './api-mock';

// BL-142: the vendor's catalog on the real vendor routes, never the shopper's wardrobe.

const RENEWS = { data: { accessToken: 'renewed', refreshToken: 'rt' } } as const;
// Served by this page's origin (below), so the CSP's img-src 'self' allows it like the storage host.
const PHOTO_URL = '/e2e-photos/linen.png';
// The smallest valid PNG: one transparent pixel.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

const item = (price: string): Record<string, unknown> => ({
  id: 'cat_1',
  name: 'Linen shirt',
  description: null,
  category: 'TOP',
  style: null,
  price,
  currency: 'USD',
  productUrl: 'https://shop.example/linen',
  imageUrl: PHOTO_URL,
  thumbnailUrl: null,
  primaryColor: null,
  availableSizes: ['S', 'M'],
  inStock: true,
  estimatedDeliveryDays: null,
  isActive: true,
  has3dAsset: false,
});

const list = (items: readonly unknown[]): MockRoutes[string] => ({
  data: items,
  meta: { pagination: { page: 1, pageSize: 20, total: items.length, totalPages: 1 } },
});

async function servePhotos(page: Page): Promise<void> {
  await page.route('**/e2e-photos/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: PNG }),
  );
}

test.describe('Catalog', () => {
  test('should add an item with a photo, list it, edit its price and delete it', async ({
    page,
  }) => {
    await servePhotos(page);
    const routes: Record<string, MockRoutes[string]> = {
      '/auth/refresh': RENEWS,
      '/vendors/me/catalog': list([]),
    };
    const calls = await mockApi(page, routes);
    await page.goto('/catalog');

    await expect(page.getByRole('heading', { name: 'Catalog', level: 1 })).toBeVisible();
    await expect(page.getByText('No items yet')).toBeVisible();
    await expectNoAxeViolations(page);

    // Add.
    await page.getByRole('link', { name: 'Add item' }).click();
    await expect(page.getByRole('heading', { name: 'Add an item', level: 1 })).toBeVisible();
    await page
      .getByLabel('Photo')
      .setInputFiles({ name: 'linen.png', mimeType: 'image/png', buffer: PNG });
    await page.getByLabel('Name').fill('Linen shirt');
    await page.getByLabel('Category').selectOption('TOP');
    await page.getByLabel('Price').fill('49.90');
    await page.getByLabel('Shop link').fill('https://shop.example/linen');
    await page.getByLabel('Sizes (optional)').fill('S, M');
    await expectNoAxeViolations(page);
    routes['POST /vendors/me/catalog'] = { data: item('49.90') };
    routes['GET /vendors/me/catalog'] = list([item('49.90')]);
    await page.getByRole('button', { name: 'Add item' }).click();

    await expect(page).toHaveURL(/\/catalog$/);
    const row = page.getByRole('row', { name: /Linen shirt/ });
    await expect(row).toContainText('$49.90');
    const added = calls.find((call) => call.call === 'POST /vendors/me/catalog');
    expect(added?.body).toContain('name="image"');
    expect(added?.body).toContain('name="availableSizes"');

    // Edit the price: every field goes back, the stored photo is kept.
    routes['/vendors/me/catalog/cat_1'] = { data: item('49.90') };
    await row.getByRole('link', { name: 'Linen shirt' }).click();
    const price = page.getByLabel('Price');
    await expect(price).toHaveValue('49.90');
    await price.fill('39.90');
    routes['PUT /vendors/me/catalog/cat_1'] = { data: item('39.90') };
    routes['GET /vendors/me/catalog'] = list([item('39.90')]);
    await page.getByRole('button', { name: 'Save changes' }).click();

    await expect(page).toHaveURL(/\/catalog$/);
    await expect(page.getByRole('row', { name: /Linen shirt/ })).toContainText('$39.90');
    const replaced = calls.find((call) => call.call === 'PUT /vendors/me/catalog/cat_1');
    // PUT replaces every field, so the untouched ones are sent back too, each size on its own.
    const putBody = replaced?.body ?? '';
    for (const [field, value] of [
      ['name', 'Linen shirt'],
      ['category', 'TOP'],
      ['price', '39.90'],
      ['currency', 'USD'],
      ['productUrl', 'https://shop.example/linen'],
      ['inStock', 'true'],
    ] as const) {
      expect(putBody).toMatch(new RegExp(`name="${field}"\r\n\r\n${value}\r\n`));
    }
    expect(putBody.match(/name="availableSizes"/g)).toHaveLength(2);
    expect(putBody).not.toContain('name="image"');

    const toasts = page.getByRole('region', { name: /Notifications/ });
    await expect(toasts).toContainText('Linen shirt added');
    await expect(toasts).toContainText('Linen shirt saved');

    // Delete from the row's menu, by keyboard.
    await page.getByRole('button', { name: 'Actions for Linen shirt' }).focus();
    await page.keyboard.press('Enter');
    await page.getByRole('menuitem', { name: 'Delete' }).press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Delete Linen shirt?' });
    await expect(dialog).toBeVisible();
    await expectNoAxeViolations(page);
    routes['DELETE /vendors/me/catalog/cat_1'] = { status: 204 };
    routes['GET /vendors/me/catalog'] = list([]);
    await dialog.getByRole('button', { name: 'Delete item' }).click();

    await expect(toasts).toContainText('Linen shirt deleted');
    await expect(page.getByText('No items yet')).toBeVisible();
    // The page still takes clicks once the menu and the dialog are gone.
    await page.getByRole('link', { name: 'Add item' }).click();
    await expect(page).toHaveURL(/\/catalog\/new$/);

    expect(calls.filter((call) => call.call === 'DELETE /vendors/me/catalog/cat_1')).toHaveLength(
      1,
    );
    expect(calls.some((call) => call.call.includes('/wardrobe'))).toBe(false);
  });

  test('should list the problems of an empty form, in dark, with no accessibility violations', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await mockApi(page, { '/auth/refresh': RENEWS });
    await page.goto('/catalog/new');

    await page.getByRole('button', { name: 'Add item' }).click();

    // Next's route announcer is an alert too, so pick the summary by its heading.
    const summary = page.getByRole('alert').filter({ hasText: 'Check these fields' });
    await expect(summary).toContainText('Choose a photo of the item.');
    await expect(page.getByLabel('Photo')).toBeFocused();
    await expectNoAxeViolations(page);
  });

  test('should fit a 320 px screen without scrolling sideways', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await servePhotos(page);
    await mockApi(page, {
      '/auth/refresh': RENEWS,
      '/vendors/me/catalog/cat_1': { data: item('49.90') },
    });
    await page.goto('/catalog/cat_1');

    await expect(page.getByLabel('Price')).toHaveValue('49.90');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  });
});
