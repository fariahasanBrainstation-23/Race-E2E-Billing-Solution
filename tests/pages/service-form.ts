import { expect } from '@playwright/test';
import { EntityForm } from './entity-form';
import { type ServiceData, serviceData } from '../data/service';

export { serviceData };

export const uniqueServiceName = (prefix = serviceData.namePrefix) =>
  `${prefix} ${Date.now()}${Math.floor(Math.random() * 1000).toString().padStart(3, '0')}`;

/** Today as dd-mm-yyyy, the format the date pickers use. */
export const today = () => {
  const d = new Date();
  return [d.getDate(), d.getMonth() + 1].map((n) => String(n).padStart(2, '0')).join('-') + '-' + d.getFullYear();
};

/** Services & Plans > Service > Add New. */
export class ServiceForm extends EntityForm {
  async open() {
    await this.page.goto('/services-and-plans/service/add');
    await expect(this.page.getByRole('heading', { name: 'Service Creation' })).toBeVisible({ timeout: 15_000 });
  }

  /** Types a dd-mm-yyyy date and confirms it on the calendar. Enter would leave the page. */
  async date(controlName: string, value: string) {
    const input = this.field(controlName).locator('input').first();
    await input.click();
    await input.fill(value);
    await this.page.locator('.ant-picker-dropdown:visible .ant-picker-cell-selected').first().click();
    await expect(input).toHaveValue(value);
  }

  async switchTo(controlName: string, on: boolean) {
    const button = this.field(controlName).locator('button.ant-switch');
    const isOn = async () => (await button.getAttribute('class'))?.includes('ant-switch-checked') ?? false;
    if ((await isOn()) !== on) await button.click();
    expect(await isOn()).toBe(on);
  }

  async fill(name: string, d: ServiceData = serviceData) {
    await this.expectTab('General Information');
    await this.select('billingTypeCode', d.billingType);
    await this.select('serviceCategoryCode', d.category);
    await this.field('serviceName').locator('input').fill(name);
    await this.field('price').locator('input').fill(d.price);
    if (d.description) await this.field('serviceDescription').locator('input, textarea').first().fill(d.description);
    await this.select('serviceProviderId', d.provider);
    await this.select('vatType', d.vatType);
    await this.switchTo('includeVat', d.includeVat);
    await this.date('startDate', d.startDate || today());
    await this.date('endDate', d.endDate);
    await this.select('availability', d.availability);
    await this.next();
    await this.expectTab('Additional Information');

    // Revenue Settings
    await this.switchTo('commissionShareEnabled', d.revenueShare);
    if (d.revenueShare) {
      await this.switchTo('allowAllEntitiesForCommissionShare', d.allowAllEntitiesRevenueShare);
      await this.switchTo('commissionShareDependencyForIspActivation', d.revenueShareIspActivationDependency);
    }
  }

  async save() {
    await this.page.getByRole('button', { name: 'Save' }).click();
  }
}
