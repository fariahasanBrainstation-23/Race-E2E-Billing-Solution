// spec: specs/create-sub-reseller.md
import { test, expect } from './fixtures';
import { SubResellerForm } from './sub-reseller-form';

const firstTab = 'Basic & Billing Information';

test.describe('Sub-reseller form validation', () => {
  test('OB-01: empty required fields show an error', async ({ page }) => {
    const form = new SubResellerForm(page);
    await form.open();
    await form.next();

    for (const [control, label] of [
      ['companyCode', 'Company'],
      ['businessDivision', 'Business Division'],
      ['parentEid', 'Parent Entity'],
      ['name', 'Sub Reseller Name'],
      ['divisionCode', 'Division'],
      ['districtCode', 'District'],
      ['thanaCode', 'Thana'],
      ['billingType', 'Billing Type'],
      ['billingCycle', 'Billing Cycle'],
    ]) {
      await expect.soft(form.field(control).getByText(`${label} is required`, { exact: true })).toBeVisible();
    }
    await form.expectTab(firstTab);
  });

  test('OB-04, OB-05: invalid mobile number and email show an error', async ({ page }) => {
    const form = new SubResellerForm(page);
    await form.open();
    await form.field('phone').locator('input').fill('123');
    await form.field('email').locator('input').fill('abc');
    await form.next();

    await expect(form.field('phone').getByText('Enter a valid phone number with 11 digits')).toBeVisible();
    await expect(form.field('email').getByText('Email is not a valid email')).toBeVisible();
  });
});
