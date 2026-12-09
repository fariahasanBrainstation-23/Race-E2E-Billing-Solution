import { test, expect } from '@playwright/test';
import { closeNotificationPopups } from '../fixtures';
import { login } from '../login';
import { OwnEntityForm, ownEntityData, uniqueOwnEntityName } from '../pages/own-entity-form';

/**
 * Suite name. To rename the suite, change it here only.
 * Run it with: npx playwright test --grep "@new_deploy"
 */
const SUITE = 'new_deploy';

test.describe(SUITE, { tag: `@${SUITE}` }, () => {
  test.beforeEach(async ({ page }) => {
    await closeNotificationPopups(page);
  });

  test('flow: log in and create an own entity with all fields', async ({ page }) => {
    test.setTimeout(120_000);
    const form = new OwnEntityForm(page);
    const name = uniqueOwnEntityName();

    await test.step('Log in as Super Admin', async () => {
      await login(page);
    });

    await test.step('Create an own entity with all fields', async () => {
      await form.open();
      await form.fillAllFields(name); // values: tests/data/own-entity.ts
      await form.save();
    });

    await test.step('Own entity is in the list as Active', async () => {
      await expect(page).toHaveURL(/\/entity-management\/own$/, { timeout: 15_000 });
      await page.getByRole('textbox', { name: 'Quick Search' }).fill(name);
      const row = page.getByRole('row').filter({ hasText: name });
      await expect(row).toHaveCount(1);
      await expect(row.getByRole('cell', { name: ownEntityData.parent, exact: true })).toBeVisible();
      await expect(row.getByRole('cell', { name: ownEntityData.entityType, exact: true })).toBeVisible();
      await expect(row.getByRole('cell', { name: 'Active', exact: true })).toBeVisible();
    });
  });
});
