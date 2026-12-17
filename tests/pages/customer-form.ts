import { type Page, expect } from '@playwright/test';
import { EntityForm } from './entity-form';
import { type CustomerData, customerData } from '../data/customer';

export { customerData };

export const uniqueCustomerName = (prefix = customerData.firstNamePrefix) =>
  `${prefix} ${Date.now()}${Math.floor(Math.random() * 1000).toString().padStart(3, '0')}`;

/** The entity an item belongs to, as chosen on the entity forms. */
export interface EntityRef {
  company: string;
  entityType: string;
  name: string;
}

/** Customer Management > Customer Registration. */
export class CustomerForm extends EntityForm {
  constructor(page: Page) {
    super(page);
  }

  /** This page has no tabs around its fields, so look them up across the page. */
  override field(controlName: string) {
    return this.page.locator(`[formcontrolname="${controlName}"]`).first();
  }

  async open() {
    await this.page.goto('/customer-management/customer-registration');
    await expect(this.page.getByRole('heading', { name: 'Customer Registration' })).toBeVisible({ timeout: 15_000 });
  }

  /**
   * Picks the entity in the "Select Entity" popup next to Entity Name.
   * Quick Search only filters the page on screen, so it goes through the pages, giving each page
   * time to load. If the entity is not found (a page can still be loading), it goes back to page 1
   * and looks again, up to 3 times.
   */
  async chooseEntity(name: string) {
    const entityField = this.page
      .locator('nz-form-control')
      .filter({ has: this.page.locator('label', { hasText: 'Entity Name' }) })
      .first();
    const popup = this.page.getByRole('dialog').filter({ hasText: 'Select Entity' });
    const row = popup.locator('tr').filter({ has: this.page.locator('td').getByText(name, { exact: true }) }).first();
    const shows = (timeout: number) => row.waitFor({ state: 'visible', timeout }).then(() => true, () => false);

    await entityField
      .locator('xpath=ancestor::*[contains(@class,"col") or contains(@class,"d-flex")][1]')
      .locator('img, nz-icon, button, svg')
      .last()
      .click();
    await expect(popup.locator('tbody tr').nth(1)).toBeVisible();
    for (let attempt = 1; attempt <= 3; attempt++) {
      let found = await shows(5_000);
      for (let page = 0; !found && page < 50; page++) {
        const next = popup.locator('.ant-pagination-next').last();
        if ((await next.getAttribute('class'))?.includes('disabled')) break;
        await next.click();
        found = await shows(3_000);
      }
      if (found) {
        await row.click();
        await expect(popup).toBeHidden();
        await expect(entityField.locator('input')).toHaveValue(name);
        return;
      }
      // Not on any page this time: wait, go back to page 1 and look again.
      await this.page.waitForTimeout(3_000);
      for (let page = 0; page < 50; page++) {
        const prev = popup.locator('.ant-pagination-prev').last();
        if ((await prev.getAttribute('class'))?.includes('disabled')) break;
        await prev.click();
        await this.page.waitForTimeout(500);
      }
    }
    throw new Error(
      `Entity "${name}" is not listed in the Select Entity popup after 3 tries ` +
        '(it was created in step 2; check that it is Active and matches the chosen company, division and entity type).',
    );
  }

  async checkbox(name: string, on: boolean) {
    const box = this.field(name);
    const input = box.locator('input[type="checkbox"]');
    if ((await input.isChecked()) !== on) await box.click();
    if (on) await expect(input).toBeChecked();
    else await expect(input).not.toBeChecked();
  }

  async fill(entity: EntityRef, firstName: string, d: CustomerData = customerData) {
    await this.select('companyCode', entity.company);
    await this.select('businessDivision', d.businessDivision);
    await this.select('entityType', entity.entityType);
    await this.chooseEntity(entity.name);
    await this.select('connectionCategory', d.connectionCategory);
    await this.select('billingType', d.billingType);
    await this.field('firstName').locator('input').fill(firstName);
    if (d.lastName) await this.field('lastName').locator('input').fill(d.lastName);

    await this.field('primaryNumber').locator('input').fill(d.mobileNumber);
    await this.checkbox('adminVerified', d.adminVerified);
    await this.checkbox('allowedDuplicate', d.allowDuplicateMobile);
    if (d.email) await this.field('primaryEmail').locator('input').fill(d.email);

    await this.select('divisionCode', d.division);
    await this.select('districtCode', d.district);
    await this.select('thanaCode', d.thana);
    if (d.address) await this.field('address').locator('input').fill(d.address);

    await this.page.locator('[formcontrolname="nidNumber"] input').fill(d.nidNumber);
    // There are two "Allow Duplicate" boxes: mobile first, then NID.
    await this.setDuplicateNid(d.allowDuplicateNid);
    await this.checkbox('kycAdminVerified', d.kycAdminVerified);
    // Salesperson is only on the form for some entities (e.g. not for a sub-reseller's customer).
    if (d.salesperson && (await this.field('salesPersonCode').locator('.ant-select').count()))
      await this.select('salesPersonCode', d.salesperson);
  }

  private async setDuplicateNid(on: boolean) {
    const box = this.page.locator('[formcontrolname="allowedDuplicate"]').nth(1);
    const input = box.locator('input[type="checkbox"]');
    if ((await input.isChecked()) !== on) await box.click();
    if (on) await expect(input).toBeChecked();
  }

  /** Finds the customer's SID in Customer Management > Customer by their unique first name. */
  async findSid(firstName: string): Promise<string> {
    await this.page.goto('/customer-management/customer');
    await this.page.getByRole('textbox', { name: 'Quick Search' }).fill(firstName);
    const row = this.page.locator('tbody tr').filter({ hasText: firstName });
    await expect(row).toHaveCount(1, { timeout: 15_000 });
    await expect(row).toContainText('Active');
    const sid = (await row.innerText()).match(/SID\d+/)?.[0];
    expect(sid, `no SID in row: ${await row.innerText()}`).toBeTruthy();
    return sid!;
  }

  async save() {
    await this.page.getByRole('button', { name: 'Save' }).click();
  }
}
