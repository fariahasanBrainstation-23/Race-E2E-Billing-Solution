import { test, expect } from './fixtures';

test.describe('Sub-reseller', () => {
  test('seed', async ({ page }) => {
    await page.goto('/entity-management/sub-reseller');
    await expect(page.getByRole('heading', { name: 'Sub Reseller Entity', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Create Sub Reseller' }).click();
    await expect(page.getByRole('heading', { name: 'Create Sub Reseller Entity' })).toBeVisible();
  });
});
