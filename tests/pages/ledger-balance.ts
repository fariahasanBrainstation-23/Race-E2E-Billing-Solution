import { type Page, expect } from '@playwright/test';
import { closeNotificationPopups } from '../fixtures';
import { runReportSettings } from '../data/run-report';
import { type BalanceShot, type RunReport } from '../support/run-report';
import { LEDGER_TYPE_LABELS } from './ledger';

/** One account whose balance is photographed on the Ledger page. */
export interface LedgerAccount {
  /** Customer SID or entity EID. */
  id: string;
  /** Short name for captions, e.g. "Customer" or "L2 Reseller". */
  name: string;
  /** Entities only, e.g. ENTITY_INVOICE_LEDGER. Without it the account is a customer. */
  ledgerType?: string;
}

/** The balance pictures of one moment (before or after a transaction), by account id. */
export type BalanceShots = Map<string, BalanceShot>;

/** The part of the Ledger page with the party, the balance field and the account details. */
const BALANCE_AREA = { x: 256, y: 64, width: 1024, height: 376 };

/**
 * Pictures of the Customer Balance / Entity Balance field on the Ledger page.
 *
 * Each account has its own browser tab, so the form being filled in on the main page is not
 * disturbed and all accounts are photographed at the same time. The pictures are evidence for the
 * run report: a problem taking one is noted in the report and never fails the test.
 */
export class LedgerBalances {
  private tabs = new Map<string, Page>();

  constructor(readonly page: Page, readonly report: RunReport, readonly accounts: LedgerAccount[]) {}

  /** `balances`: what the app says each balance is; the picture waits until the page shows it. */
  async take(moment: 'before' | 'after', step: string, balances: Map<string, number | null>): Promise<BalanceShots> {
    if (!runReportSettings.balanceScreenshots) return new Map();
    const shots = await Promise.all(
      this.accounts.map(async (a) => [a.id, await this.takeOne(a, moment, step, balances.get(a.id) ?? null)] as const),
    );
    return new Map(shots);
  }

  private async takeOne(account: LedgerAccount, moment: string, step: string, balance: number | null): Promise<BalanceShot> {
    try {
      const tab = await this.tab(account);
      // The page can load slowly; a second and third try starts it afresh.
      await expect(() => this.open(tab, account)).toPass({ timeout: 60_000, intervals: [1_000] });
      const field = this.field(tab, account);
      if (balance !== null) {
        // Wait for this balance. If the page keeps showing another one, it is photographed as it is.
        await expect.poll(() => this.read(tab, account), { timeout: 10_000 }).toBeCloseTo(balance, 2).catch(() => {});
      } else await expect(field).toHaveText(/\d/);
      const shown = await this.read(tab, account);
      const shot = await this.report.pageShot(tab, `${step} ${moment}: ${account.name} balance`, BALANCE_AREA);
      return { shot, shown };
    } catch (e) {
      const problem = (e as Error).message.replace(/\u001b\[\d+m/g, '').split('\n')[0];
      console.log(`No ${moment} balance picture of ${account.name} for "${step}": ${problem}`);
      return { shot: null, shown: null, problem };
    }
  }

  private field(tab: Page, account: LedgerAccount) {
    const label = account.ledgerType ? 'Entity Balance' : 'Customer Balance';
    return tab.locator(`race-fake-selection-box[label^="${label}"]`).first();
  }

  /** The number in the balance field; NaN while it is still empty. */
  private async read(tab: Page, account: LedgerAccount): Promise<number> {
    const text = (await this.field(tab, account).innerText()).replace(/^[^\d-]*/, '').replace(/[^\d.-]/g, '');
    return text ? Number(text) : NaN;
  }

  private async tab(account: LedgerAccount): Promise<Page> {
    // The login is kept in sessionStorage, which a new tab does not have: copy it from the main page.
    const session = await this.page.evaluate(() => JSON.stringify({ ...sessionStorage }));
    const restore = (s: string) => {
      for (const [key, value] of Object.entries(JSON.parse(s) as Record<string, string>)) sessionStorage.setItem(key, value);
    };
    let tab = this.tabs.get(account.id);
    if (tab && !tab.isClosed()) {
      await tab.evaluate(restore, session);
      return tab;
    }
    tab = await this.page.context().newPage();
    tab.setDefaultTimeout(10_000);
    await closeNotificationPopups(tab);
    await tab.goto(new URL('/auth/login', this.page.url()).href);
    await tab.evaluate(restore, session);
    this.tabs.set(account.id, tab);
    return tab;
  }

  private async open(tab: Page, account: LedgerAccount) {
    await tab.goto(new URL('/account-management/ledger', this.page.url()).href);
    const options = tab.locator('.cdk-overlay-container .ant-select-item-option:visible');
    const choose = async (input: ReturnType<Page['locator']>) => {
      await input.click();
      await input.fill('');
      await input.pressSequentially(account.id, { delay: 30 });
      await tab.locator('.cdk-overlay-container nz-auto-option').filter({ hasText: account.id }).first().click();
    };
    const party = tab.getByText('Select Party').first().locator('xpath=ancestor::*[.//nz-select][1]').locator('nz-select');
    await expect(party).toContainText('Entity'); // the page opens on party Entity
    if (!account.ledgerType) {
      await party.click();
      await options.getByText('Customer', { exact: true }).click();
      await expect(party).toContainText('Customer');
      const input = tab.locator('race-customer-auto-complete input').first();
      // The customer may already be carried over from the last operation.
      if ((await input.inputValue()) !== account.id) await choose(input);
      await expect(input).toHaveValue(account.id);
    } else {
      await choose(tab.locator('race-entity-auto-complete input').first());
      const label = LEDGER_TYPE_LABELS[account.ledgerType] ?? account.ledgerType;
      const type = tab.locator('nz-select').filter({ hasText: /Ledger/ }).last();
      await type.click();
      await options.getByText(label, { exact: true }).click();
      await expect(type).toContainText(label);
    }
    // A list that is still closing would cover the account details.
    await expect(tab.locator('.ant-select-dropdown:visible')).toHaveCount(0);
    // Account details (name, parent, phone) are part of the picture.
    await expect(tab.getByText(account.ledgerType ? `(${account.id})` : 'Mobile Number').first()).toBeVisible();
  }
}
