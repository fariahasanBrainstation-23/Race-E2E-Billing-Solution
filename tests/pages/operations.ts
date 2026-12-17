import { type Page, expect } from '@playwright/test';
import { EntityForm } from './entity-form';
import { type OperationsData, operationsData } from '../data/operations';

export { operationsData };

/**
 * Operational Management pages that act on one purchase of a customer:
 * Renew, Renew Reversal, Suspend & Reactive, Extend, Disconnect.
 * Each lists the customer's purchases; a switch in the row picks one, a button below acts.
 */
export class PurchaseOperation extends EntityForm {
  constructor(page: Page, private readonly path: string, private readonly heading: string) {
    super(page);
  }

  override field(controlName: string) {
    return this.page.locator(`[formcontrolname="${controlName}"]`).first();
  }

  /**
   * Opens the page and checks the customer chosen on Purchase & Activate is already selected:
   * the app carries the last chosen customer over to every operation page, so the SID is not typed.
   * For a few minutes after a purchase, UAT can answer "Failed to fetch required amount: We
   * couldn't find the record". Then it closes that message and reloads, for up to 5 minutes.
   */
  async open(sid: string) {
    const error = this.page.getByRole('dialog').filter({ hasText: /failed/i });
    const failIfError = async () => {
      if (await error.count()) {
        const text = (await error.first().innerText()).replace(/\s+/g, ' ');
        await error.first().getByRole('button', { name: 'Ok' }).click();
        throw new Error(`${this.heading}: ${text}`);
      }
    };
    await expect(async () => {
      await this.page.goto(`/operational-management/${this.path}`);
      await expect(this.page.getByRole('heading', { name: this.heading, exact: true })).toBeVisible({ timeout: 15_000 });
      await expect(
        this.page.locator('race-customer-auto-complete input').first(),
        `${this.heading} should open with the customer ${sid} already selected (carried over from Purchase & Activate)`,
      ).toHaveValue(sid, { timeout: 10_000 });
      await this.page.waitForTimeout(3_000);
      await failIfError();
      await expect(this.page.locator('race-fake-selection-box[label^="Customer Balance"] .fake-select-value')).toHaveText(/\d/, { timeout: 10_000 });
    }).toPass({ timeout: 5 * 60_000, intervals: [10_000, 20_000, 30_000] });
  }

  async balance(): Promise<number> {
    const value = this.page.locator('race-fake-selection-box[label^="Customer Balance"] .fake-select-value').first();
    await expect(value).toHaveText(/\d/);
    return Number((await value.innerText()).replace(/[^\d.-]/g, ''));
  }

  /** The purchase row for a plan or service. */
  row(serviceName: string) {
    return this.page.locator('tbody tr').filter({ has: this.page.locator('td').getByText(serviceName, { exact: true }) }).first();
  }

  /** Turns on the switch of that purchase's row. */
  async pick(serviceName: string) {
    const button = this.row(serviceName).locator('button.ant-switch').first();
    await expect(button).toBeVisible({ timeout: 15_000 });
    if (!((await button.getAttribute('class')) ?? '').includes('ant-switch-checked')) await button.click();
    await expect(button).toHaveClass(/ant-switch-checked/);
  }

  async press(buttonName: string) {
    await this.page.getByRole('button', { name: buttonName, exact: true }).last().click();
  }
}

export const renewPage = (page: Page) => new PurchaseOperation(page, 'renew', 'Renew');
export const renewReversalPage = (page: Page) => new PurchaseOperation(page, 'renew-reversal', 'Renew Reversal');
export const suspendReactivePage = (page: Page) => new PurchaseOperation(page, 'suspend-reactive', 'Suspend & Reactive');
export const extendPage = (page: Page) => new PurchaseOperation(page, 'extend', 'Extend Validity');
export const disconnectPage = (page: Page) => new PurchaseOperation(page, 'disconnect', 'Disconnect');

/** Operational Management > Extend Logs. */
export class ExtendLogs {
  constructor(readonly page: Page) {}

  async open() {
    await this.page.goto('/operational-management/extend-logs');
    await expect(this.page.getByRole('heading', { name: 'Extend Logs', exact: true })).toBeVisible({ timeout: 15_000 });
  }

  row(sid: string, serviceName: string) {
    return this.page.locator('tbody tr').filter({ hasText: sid }).filter({ hasText: serviceName }).first();
  }

  async find(sid: string, serviceName: string) {
    await this.page.getByRole('textbox', { name: 'Quick Search' }).fill(sid);
    await expect(this.row(sid, serviceName)).toBeVisible({ timeout: 15_000 });
    return this.row(sid, serviceName);
  }

  /** The "Cancel extend" dialog. */
  dialog() {
    return this.page.getByRole('dialog').filter({ hasText: 'Cancel extend' });
  }

  /** Close-circle icon on an "Upcoming" row, then fills the reason and Auto Adjust. Does not confirm. */
  async startCancel(sid: string, serviceName: string, d: OperationsData = operationsData) {
    const row = await this.find(sid, serviceName);
    await expect(row).toContainText('Upcoming');
    await row.getByRole('img', { name: 'close-circle' }).click();
    const dialog = this.dialog();
    await dialog.locator('input[type="text"]').first().fill(d.cancelExtendReason);
    const autoAdjust = dialog.locator('input[type="checkbox"]').first();
    if ((await autoAdjust.isChecked()) !== d.cancelExtendAutoAdjust) await autoAdjust.click();
  }

  /** OK in the "Cancel extend" dialog: saves the cancellation. */
  async confirmCancel() {
    await this.dialog().getByRole('button', { name: 'OK' }).click();
  }

  /** After cancelling: reopens the list and checks the extension is no longer "Upcoming". */
  async expectCancelled(sid: string, serviceName: string) {
    await this.open();
    await expect(await this.find(sid, serviceName), 'The cancelled extension should no longer be Upcoming').not.toContainText('Upcoming');
  }
}
