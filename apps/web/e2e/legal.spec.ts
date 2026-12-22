import { expect, test } from '@playwright/test';
import { expectNoAxeViolations } from './api-mock';

const PAGES = [
  { path: '/privacy', title: 'Privacy notice' },
  { path: '/terms', title: 'Terms of use' },
] as const;

for (const { path, title } of PAGES) {
  test.describe(title, () => {
    for (const colorScheme of ['light', 'dark'] as const) {
      test(`should have no accessibility violations in ${colorScheme}`, async ({ page }) => {
        // No theme cookie, so the page follows the system setting emulated here.
        await page.emulateMedia({ colorScheme });
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
        await expect(page.getByRole('note')).toContainText('Student project draft');
        await expectNoAxeViolations(page);
      });
    }

    test('should jump to a section from the contents list', async ({ page }) => {
      await page.goto(path);
      const contents = page.getByRole('navigation', { name: 'On this page' });
      const first = contents.getByRole('link').first();
      const heading = (await first.textContent()) ?? '';
      await first.click();
      await expect(page).toHaveURL(/#[a-z-]+$/);
      await expect(page.getByRole('heading', { level: 2, name: heading })).toBeInViewport();
    });
  });
}

test.describe('Footer links', () => {
  test('should open the privacy notice and the terms from the landing footer', async ({ page }) => {
    await page.goto('/');
    const footer = page.getByRole('navigation', { name: 'Footer' });
    await footer.getByRole('link', { name: 'Privacy' }).click();
    await expect(page).toHaveURL(/\/privacy$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Privacy notice' })).toBeVisible();

    await page
      .getByRole('navigation', { name: 'Footer' })
      .getByRole('link', { name: 'Terms' })
      .click();
    await expect(page).toHaveURL(/\/terms$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Terms of use' })).toBeVisible();
  });

  test('should link both pages from the portal footer', async ({ page }) => {
    await page.goto('/analytics');
    const footer = page.getByRole('navigation', { name: 'Footer' });
    await expect(footer.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy');
    await expect(footer.getByRole('link', { name: 'Terms' })).toHaveAttribute('href', '/terms');
  });
});
