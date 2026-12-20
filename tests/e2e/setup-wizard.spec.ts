import { expect, test } from '@playwright/test';

test('setup wizard fits touch-sized controls at 360x760', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto('/');
  const wizard = page.getByRole('heading', { name: /setup|einrichtung|assistent/i }).first();
  await expect(wizard).toBeVisible({ timeout: 15000 });
  const buttons = page.locator('button:visible');
  const count = await buttons.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    const box = await buttons.nth(i).boundingBox();
    if (box && box.width > 0 && box.height > 0) expect(box.height, `button ${i} height`).toBeGreaterThanOrEqual(40);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
