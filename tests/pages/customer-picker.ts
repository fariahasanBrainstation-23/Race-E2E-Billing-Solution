import { type Page, expect } from '@playwright/test';

/**
 * The "Customer SID / PPPoE ID" box on Credit and Purchase & Activate.
 * It finds customers by SID only; the "Advanced" popup does not list new customers.
 */
export async function chooseCustomerBySid(page: Page, sid: string) {
  const input = page.locator('race-customer-auto-complete input').first();
  await input.click();
  await input.fill('');
  await input.pressSequentially(sid, { delay: 30 });
  await page.locator('.cdk-overlay-container nz-auto-option').filter({ hasText: sid }).first().click();
  await expect(page.locator('race-fake-selection-box[label^="Customer Balance"] .fake-select-value')).toHaveText(/\d/);
}
