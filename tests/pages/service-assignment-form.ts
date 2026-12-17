import { expect } from '@playwright/test';
import { EntityForm } from './entity-form';
import { type EntityRef } from './customer-form';

/** Services & Plans > Service Assignment > Add New. */
export class ServiceAssignmentForm extends EntityForm {
  override field(controlName: string) {
    return this.page.locator(`[formcontrolname="${controlName}"]`).first();
  }

  async open() {
    await this.page.goto('/services-and-plans/service-assignment/add');
    await expect(this.page.getByRole('heading', { name: 'Service Assignment' })).toBeVisible({ timeout: 15_000 });
  }

  /** Ticks one row in a list popup (e.g. "Service List", "Entity List") and presses OK. */
  private async tickInPopup(controlName: string, popupTitle: string, rowText: string) {
    await this.field(controlName).locator('nz-select').click();
    const popup = this.page.getByRole('dialog').filter({ hasText: popupTitle });
    // Quick Search may only filter the page on screen, so also go through the pages.
    await popup.getByRole('textbox', { name: 'Quick Search' }).fill(rowText);
    await this.page.waitForTimeout(1_500);
    const row = popup.locator('tr').filter({ has: this.page.locator('td').getByText(rowText, { exact: true }) }).first();
    if (!(await row.isVisible())) {
      await popup.getByRole('textbox', { name: 'Quick Search' }).fill('');
      await this.page.waitForTimeout(1_500);
      for (let i = 0; i < 50 && !(await row.isVisible()); i++) {
        const next = popup.locator('.ant-pagination-next').last();
        expect(await next.getAttribute('class'), `"${rowText}" not found in ${popupTitle}`).not.toContain('disabled');
        await next.click();
        await this.page.waitForTimeout(1_000);
      }
    }
    await row.locator('label, input[type=checkbox]').first().click();
    await popup.getByRole('button', { name: 'OK' }).click();
    await expect(popup).toBeHidden();
    await expect(this.field(controlName)).toContainText(rowText);
  }

  /** Multi-select dropdown: picks one value and closes the list. */
  private async pick(controlName: string, value: string) {
    await this.field(controlName).locator('nz-select').click();
    await expect(this.options().first()).toBeVisible();
    await this.options().getByText(value, { exact: true }).first().click();
    await this.page.keyboard.press('Escape');
    await expect(this.options()).toHaveCount(0);
    await expect(this.field(controlName)).toContainText(value);
  }

  /** The "Select All ..." switch that sits next to a dropdown. */
  private async selectAll(controlName: string) {
    const button = this.field(controlName).locator('button.ant-switch');
    if (!((await button.getAttribute('class')) ?? '').includes('ant-switch-checked')) await button.click();
    await expect(button).toHaveClass(/ant-switch-checked/);
  }

  /** Assigns the service to everyone: every "Select All" switch is turned on. */
  async assignToAll(serviceName: string) {
    await this.tickInPopup('service', 'Service List', serviceName);
    for (const name of [
      'companyAssignAll',
      'businessDivisionAssignAll',
      'entityTypeAssignAll',
      'entityAssignVisibilityAll',
      'entityAssignAutoRenewalAll',
    ]) {
      await this.selectAll(name);
    }
  }

  /** Assigns the service to one entity: company, business division, type, then the entity itself. */
  async fill(serviceName: string, entity: EntityRef & { businessDivision: string }, autoRenewal = false) {
    await this.tickInPopup('service', 'Service List', serviceName);
    await this.pick('companyAssign', entity.company);
    await this.pick('businessDivisionAssign', entity.businessDivision);
    await this.pick('entityTypeAssign', entity.entityType);
    await this.tickInPopup('entityAssignVisibility', 'Entity List', entity.name);
    if (autoRenewal) await this.tickInPopup('entityAssignAutoRenewal', 'Entity List', entity.name);
  }

  async save() {
    await this.page.getByRole('button', { name: 'Save' }).click();
  }
}
