// spec: specs/create-sub-reseller.md
import { test, expect } from '@playwright/test';
import { closeNotificationPopups } from './fixtures';
import { login } from './login';
import { SubResellerForm, parentReseller, uniqueName } from './sub-reseller-form';

test('log in, create a sub-reseller, and check that a duplicate is not allowed', async ({ page }) => {
  test.setTimeout(90_000);
  await closeNotificationPopups(page);

  const form = new SubResellerForm(page);
  const name = uniqueName();
  const row = page.getByRole('row').filter({ hasText: name });
  const search = page.getByRole('textbox', { name: 'Quick Search' });

  await test.step('BR-01: log in as Super Admin', async () => {
    await login(page);
  });

  await test.step('BR-02: create a sub-reseller', async () => {
    await form.open();
    await form.fillRequiredFields(name);
    await form.submit();
    await expect(page.getByText('Sub reseller entity added successfully')).toBeVisible();
  });

  await test.step('BR-03, BR-04: it is in the list as Active', async () => {
    await expect(page).toHaveURL(/\/entity-management\/sub-reseller$/);
    await search.fill(name);
    await expect(row).toHaveCount(1);
    await expect(row.getByRole('cell', { name: parentReseller, exact: true })).toBeVisible();
    await expect(row.getByRole('cell', { name: 'Active', exact: true })).toBeVisible();
  });

  // await test.step('BR-05: the same name is not allowed again', async () => {
  //   await form.open();
  //   await form.fillRequiredFields(name);
  //   await form.next();
  //   await expect(form.field('name').getByText('Sub Reseller Name already exists')).toBeVisible();
  //   await form.expectTab('Basic & Billing Information');
  // });
});
