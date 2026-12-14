import { type Page, expect } from '@playwright/test';
import { chooseCustomerBySid } from './customer-picker';

const amount = (text: string) => Number(text.replace(/[^\d.-]/g, ''));

/** Operational Management > Purchase & Activate. */
export class PurchaseForm {
  constructor(readonly page: Page) {}

  async open() {
    await this.page.goto('/operational-management/purchase-activate');
    await expect(this.page.getByRole('heading', { name: 'Purchase & Activate' })).toBeVisible({ timeout: 15_000 });
  }

  /** Picks the customer by SID in the "Customer SID / PPPoE ID" box. */
  async chooseCustomer(sid: string) {
    await chooseCustomerBySid(this.page, sid);
  }


  /** Read-only boxes such as "Customer Balance" show their value in a fake select. */
  private async shownAmount(label: string): Promise<number> {
    const value = this.page.locator(`race-fake-selection-box[label^="${label}"] .fake-select-value`).first();
    await expect(value).toHaveText(/\d/);
    return amount(await value.innerText());
  }

  async customerBalance(): Promise<number> {
    return this.shownAmount('Customer Balance');
  }

  /** Searches the plans and services list by name and adds that service to the cart. */
  async addService(name: string) {
    await this.page.getByPlaceholder('Search').last().pressSequentially(name, { delay: 30 });
    const row = this.page.locator('tr').filter({ has: this.page.locator('td').getByText(name, { exact: true }) }).first();
    await row.getByRole('img', { name: 'shopping-cart' }).click();
    // The cart lists it and the amount the customer needs is worked out.
    await expect(this.page.locator('race-plan-service-calculation')).toContainText(name);
  }

  /**
   * "Required Amount: Customer", i.e. price plus VAT, as the app calculates it.
   * A partner's customer also shows "Required Amount: Entity" first, so the box is picked by name.
   */
  async requiredAmount(): Promise<number> {
    return this.requiredAmountFor('Customer');
  }

  /** "Required Amount: Entity": what the customer's entity owes, i.e. price minus its own commission. */
  async entityRequiredAmount(): Promise<number> {
    return this.requiredAmountFor('Entity');
  }

  private async requiredAmountFor(who: 'Customer' | 'Entity'): Promise<number> {
    const named = this.page.locator(`race-fake-selection-box[label="Required Amount: ${who}"] .fake-select-value`);
    const value = (await named.count()) ? named.first() : this.page.locator('race-fake-selection-box[label^="Required Amount"] .fake-select-value').first();
    await expect(value).toHaveText(/[1-9]/);
    return amount(await value.innerText());
  }

  async create() {
    await this.page.getByRole('button', { name: 'Create' }).click();
  }
}
