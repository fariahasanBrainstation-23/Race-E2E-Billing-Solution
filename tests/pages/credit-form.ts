import { expect } from '@playwright/test';
import { chooseCustomerBySid } from './customer-picker';
import { EntityForm } from './entity-form';
import { type CreditData, creditData } from '../data/credit';

export { creditData };

/** Account Management > Credit. */
export class CreditForm extends EntityForm {
  override field(controlName: string) {
    return this.page.locator(`[formcontrolname="${controlName}"]`).first();
  }

  async open() {
    await this.page.goto('/account-management/credit');
    await expect(this.page.getByRole('heading', { name: 'Credit', exact: true })).toBeVisible({ timeout: 15_000 });
  }

  /** Picks the customer by SID in the "Customer SID / PPPoE ID" box. */
  async chooseCustomer(sid: string) {
    await chooseCustomerBySid(this.page, sid);
  }


  /** The balance shown next to the customer after picking them. */
  async customerBalance(): Promise<number> {
    const value = this.page.locator('race-fake-selection-box[label^="Customer Balance"] .fake-select-value').first();
    await expect(value).toHaveText(/\d/);
    return Number((await value.innerText()).replace(/[^\d.-]/g, ''));
  }

  async fill(sid: string, d: CreditData = creditData) {
    await this.chooseCustomer(sid);
    await this.customerBalance(); // customer details loaded; transaction types follow
    await this.selectWhenLoaded('txnType', d.transactionType);
    await this.field('amount').locator('input').fill(d.amount);
    await this.selectWhenLoaded('reason', d.reason);
    if (d.note) await this.field('note').locator('input, textarea').first().fill(d.note);
  }

  /** These options load after the customer is picked; reopen the list until they show. */
  private async selectWhenLoaded(controlName: string, option: string) {
    await expect(async () => {
      await this.page.keyboard.press('Escape');
      await this.select(controlName, option);
    }).toPass({ timeout: 30_000, intervals: [1_000, 2_000, 3_000] });
  }

  async save() {
    await this.page.getByRole('button', { name: 'Save' }).click();
  }
}
