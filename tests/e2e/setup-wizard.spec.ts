import { expect, test } from '@playwright/test';

test('fresh install opens the regulation setup gate with touch-sized controls', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto('/');

  // Fresh storage is intentionally gated before NetworkDashboard mounts.
  await expect(page.getByRole('heading', { level: 1, name: /Reglementierter Zugang/i })).toBeVisible();
  const buttons = page.locator('button:visible');
  const count = await buttons.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    const box = await buttons.nth(i).boundingBox();
    if (box && box.width > 0 && box.height > 0) {
      expect(box.height, `button ${i} height`).toBeGreaterThanOrEqual(44);
    }
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  await page.getByRole('button', { name: /Kenntnisnachweis beginnen/i }).click();
  await expect(page.getByRole('button', { name: /Test schließen/i })).toBeVisible();
});
