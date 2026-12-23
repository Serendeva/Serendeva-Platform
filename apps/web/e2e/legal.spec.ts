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

    test('should jump to a section from the contents list, clear of the top bar', async ({
      page,
    }) => {
      await page.goto(path);
      const contents = page.getByRole('navigation', { name: 'On this page' });
      // The last section starts far below the fold, so reaching it needs a real scroll.
      const last = contents.getByRole('link').last();
      const name = (await last.textContent()) ?? '';
      await last.click();
      await expect(page).toHaveURL(/#[a-z-]+$/);
      const heading = page.getByRole('heading', { level: 2, name });
      await expect(heading).toBeInViewport();
      const bar = await page.getByRole('banner').boundingBox();
      const box = await heading.boundingBox();
      expect(bar).not.toBeNull();
      expect(box).not.toBeNull();
      // Not hidden under the sticky bar.
      expect(box?.y ?? 0).toBeGreaterThanOrEqual((bar?.y ?? 0) + (bar?.height ?? 0));
    });

    test('should fit a 320 px screen without scrolling sideways', async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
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
    // A footer outside any section is the page's contentinfo landmark.
    await expect(page.getByRole('contentinfo')).toBeVisible();
  });
});
