import { type Locator, expect } from '@playwright/test';
import { EntityForm } from './entity-form';
import { type OwnEntityData, ownEntityData } from '../data/own-entity';

export { ownEntityData };

export const uniqueOwnEntityName = (prefix = ownEntityData.namePrefix) =>
  `${prefix} ${Date.now()}${Math.floor(Math.random() * 1000).toString().padStart(3, '0')}`;

/** The Create Own Entity form and the Own Entity list. */
export class OwnEntityForm extends EntityForm {
  async open() {
    await this.page.goto('/entity-management/own');
    // UAT can load slowly, so wait longer for the list and form.
    await this.page.getByRole('button', { name: 'Create Entity' }).click({ timeout: 15_000 });
    await expect(this.page.getByRole('heading', { name: 'Create Own Entity' })).toBeVisible({ timeout: 15_000 });
  }

  async fill(name: string, data: string) {
    await this.field(name).locator('input').fill(data);
  }

  /** Ticks a checkbox field, or leaves it unticked. */
  async checkbox(name: string, on: boolean) {
    await this.setCheckbox(this.field(name), on);
  }

  /** The app hides the real checkbox, so this clicks its label and checks the result. */
  private async setCheckbox(label: Locator, on: boolean) {
    const input = label.locator('input[type="checkbox"]');
    if ((await input.isChecked()) !== on) await label.click();
    if (on) await expect(input).toBeChecked();
    else await expect(input).not.toBeChecked();
  }

  /** Turns a switch field on or off. */
  async switchTo(name: string, on: boolean) {
    const button = this.field(name).locator('button.ant-switch');
    const isOn = async () => ((await button.getAttribute('class')) ?? '').includes('ant-switch-checked');
    if ((await isOn()) !== on) await button.click();
    if (on) await expect(button).toHaveClass(/ant-switch-checked/);
    else await expect(button).not.toHaveClass(/ant-switch-checked/);
  }

  /** Fills only the required fields on the first tab. */
  async fillRequiredFields(name: string, d: OwnEntityData = ownEntityData) {
    await this.select('companyCode', d.company);
    await this.select('businessDivision', d.businessDivision);
    await this.select('type', d.entityType);
    await this.select('parentEid', d.parent);
    await this.fill('name', name);
    await this.select('divisionCode', d.division);
    await this.select('districtCode', d.district);
    await this.select('thanaCode', d.thana);
    await this.select('billingType', d.billingType);
    await this.select('billingCycle', d.billingCycle);
  }

  /** Tab 1: Basic & Billing Information, every field. */
  async fillBasicAndBilling(name: string, d: OwnEntityData = ownEntityData) {
    await this.fillRequiredFields(name, d);
    if (d.mobileNumber) await this.fill('phone', d.mobileNumber);
    if (d.email) await this.fill('email', d.email);
    if (d.address) await this.fill('address', d.address);
    if (d.billingFrequency) await this.select('billingFrequencyIds', d.billingFrequency);

    await this.checkbox('autoExpire', d.customAutoExpire);
    if (d.customAutoExpire) {
      await this.select('expireDays', d.autoExpireDays);
      await this.select('expireTime', d.autoExpireTime);
    }
    await this.checkbox('enableFixedBillingDate', d.fixedBillingDate);
    if (d.fixedBillingDate) await this.select('billingFixEndDay', d.fixedBillingDay);
  }

  /** Tab 2: Financial & Compliance, every field. */
  async fillFinancialAndCompliance(d: OwnEntityData = ownEntityData) {
    if (d.documentType) {
      await this.select('type', d.documentType);
      if (d.documentFile) await this.field('file').locator('input[type="file"]').setInputFiles(d.documentFile);
    }

    if (d.bankingDetails) {
      await this.setCheckbox(
        this.page
          .locator('[role="tabpanel"][aria-hidden="false"] div')
          .filter({ has: this.page.getByRole('heading', { name: 'Banking Details' }) })
          .locator('label.ant-checkbox-wrapper')
          .first(),
        true,
      );
      await this.select('bankCode', d.bank);
      await this.select('branchCode', d.branch);
      await expect(this.field('routingNumber').locator('input')).not.toHaveValue('');
      await this.fill('accountNumber', d.accountNumber);
      await this.fill('accountHolderName', d.accountHolderName);
    }

    await this.switchTo('serviceCredentialRequired', d.serviceSpecificCredential);
    await this.checkbox('serviceDowngradable', d.serviceDowngradeAllowed);
    await this.checkbox('otpRequiredForRegistration', d.otpRequiredCustomerRegistration);
    await this.checkbox('otpRequiredForService', d.otpRequiredService);
    await this.checkbox('kycRequiredForPurchase', d.kycRequiredPurchase);
    await this.checkbox('kycRequiredForRegistration', d.kycRequiredCustomerRegistration);
  }

  /** Tab 3: Communication & Metadata, every field. */
  async fillCommunicationAndMetadata(d: OwnEntityData = ownEntityData) {
    await this.switchTo('smsEnabled', d.smsNotification);
    await this.switchTo('emailEnabled', d.emailNotification);
    await this.switchTo('webPushEnabled', d.bellNotification);

    await this.switchTo('customSms', d.customSmsTemplate);
    if (d.customSmsTemplate) {
      for (const e of d.smsEvents) await this.addNotificationEvent('sms', e.event, e.template);
    }
    await this.switchTo('customEmail', d.customEmailTemplate);
    if (d.customEmailTemplate) {
      for (const e of d.emailEvents) await this.addNotificationEvent('email', e.event, e.template);
    }

    await this.switchTo('allowDuplicateNid', d.allowDuplicateNid);
    if (d.allowDuplicateNid) await this.fill('duplicateNidLimit', d.duplicateNidLimit);
    await this.switchTo('allowDuplicateMobileNumber', d.allowDuplicateMobileNumber);
    if (d.allowDuplicateMobileNumber) await this.fill('duplicateMobileNumberLimit', d.duplicateMobileNumberLimit);
  }

  /**
   * Picks an event and its template from their popup lists, then clicks Add Event.
   * Checks that a new row appears in Selected Event List.
   */
  async addNotificationEvent(channel: 'sms' | 'email', event: string, template: string) {
    const eventField = this.field(`${channel}Event`);
    const added = this.page
      .locator('[role="tabpanel"][aria-hidden="false"] nz-list-item.list-table-row')
      .filter({ hasText: event })
      .filter({ hasText: template });
    const before = await added.count();

    await eventField.locator('.ant-select').first().click();
    await this.pickFromPopup(event);
    await expect(eventField).toContainText(event);

    const templateField = this.field(`${channel}Template`);
    await templateField.locator('.ant-select').first().click();
    await this.pickFromPopup(template);
    await expect(templateField).toContainText(template);

    await eventField
      .locator('xpath=ancestor::*[.//button[contains(., "Add Event")]][1]')
      .getByRole('button', { name: /Add Event/ })
      .click();
    await expect(added).toHaveCount(before + 1);
  }

  /** Clicks a row in an event or template popup, going through its pages if needed. */
  private async pickFromPopup(name: string) {
    const popup = this.page.getByRole('dialog').filter({ has: this.page.getByRole('table') }).last();
    await expect(popup).toBeVisible();
    const row = popup.locator('tr').filter({ has: this.page.locator('td').getByText(name, { exact: true }) });
    for (let pageNo = 1; pageNo <= 20; pageNo++) {
      // Rows load after the popup opens, so give each page a moment.
      const found = await row.first().waitFor({ timeout: 5_000 }).then(() => true, () => false);
      if (found) {
        await row.first().click();
        await expect(popup).toBeHidden();
        return;
      }
      const next = popup.locator('.ant-pagination-next:not(.ant-pagination-disabled)');
      if (!(await next.count())) break;
      await next.click();
    }
    throw new Error(`"${name}" was not found in the popup list.`);
  }

  /** Fills all three tabs. Does not save. */
  async fillAllFields(name: string, d: OwnEntityData = ownEntityData) {
    await this.fillBasicAndBilling(name, d);
    await this.next();
    await this.expectTab('Financial & Compliance');
    await this.fillFinancialAndCompliance(d);
    await this.next();
    await this.expectTab('Communication & Metadata');
    await this.fillCommunicationAndMetadata(d);
  }

  /** Goes through the later tabs without input. Does not save. */
  async goToLastTab() {
    await this.passTabs(['Financial & Compliance', 'Communication & Metadata']);
  }

  async save() {
    await this.page.getByRole('button', { name: 'Create Own Entity' }).click();
  }

  /** After saving: the Own Entity list opens and shows the entity once, Active. */
  async expectListed(name: string) {
    await expect(this.page).toHaveURL(/\/entity-management\/own$/, { timeout: 15_000 });
    await this.page.getByRole('textbox', { name: 'Quick Search' }).fill(name);
    const row = this.page.getByRole('row').filter({ hasText: name });
    await expect(row, `${name} should be listed once`).toHaveCount(1);
    await expect(row.getByRole('cell', { name: 'Active', exact: true }), `${name} should be Active`).toBeVisible();
  }
}
