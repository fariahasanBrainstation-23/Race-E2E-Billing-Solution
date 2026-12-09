import { expect } from '@playwright/test';
import { EntityForm } from './pages/entity-form';

export const parentReseller = 'Brainstation Reseller 1';

export const uniqueName = () =>
  `E2E Subreseller ${Date.now()}${Math.floor(Math.random() * 1000).toString().padStart(3, '0')}`;

/** The Create Sub Reseller form and the list it returns to. */
export class SubResellerForm extends EntityForm {
  async open() {
    await this.page.goto('/entity-management/sub-reseller');
    await this.page.getByRole('button', { name: 'Create Sub Reseller' }).click();
    await expect(this.page.getByRole('heading', { name: 'Create Sub Reseller Entity' })).toBeVisible();
  }

  async fillRequiredFields(name: string) {
    await this.select('companyCode', 'Brainstation 23');
    await this.select('businessDivision', 'Feeder');
    await this.select('parentEid', parentReseller);
    await this.field('name').locator('input').fill(name);
    await this.select('divisionCode', 'Barisal');
    await this.select('districtCode', 'Barguna');
    await this.select('thanaCode', 'Amtali');
    await this.select('billingType', 'Prepaid');
    await this.select('billingCycle', '1 Month');
  }

  /** Goes through the optional tabs without input, then submits the form. */
  async submit() {
    await this.passTabs([
      'Documents & Compliance',
      'Financial & Wallet',
      'Salesperson',
      'Communication & Metadata',
    ]);
    await this.page.getByRole('button', { name: 'Create Sub Reseller Entity' }).click();
  }
}
