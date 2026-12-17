import { type Page, expect, test } from '@playwright/test';
import { type LedgerRule } from '../data/ledger-rules';

const API = '/myrace-master-billing/api/v1/billing/';

export interface LedgerRow {
  id: number;
  txnType: string;
  txnTypeDescription: string;
  txnNature: 'CR' | 'DR';
  txnAmount: number;
  balance: number;
  postingDate: string; // yyyy-mm-dd
  postedBy: string | null;
  txnRef: string;
  description: string;
  partyId: string;
  toAccountRefId: string;
  commission?: string | null;
}

/**
 * An entity ledger that receives this customer's money, e.g. the company head office for an
 * own entity. Only rows whose Party ID is the customer are looked at.
 */
export interface EntityLedgerScope {
  /** Entity ID, e.g. EID25000003. */
  eid: string;
  /** Name for report titles, e.g. "Head office ledger". */
  name: string;
  /** Ledger type, e.g. ENTITY_INVOICE_LEDGER ("Invoice Ledger" on screen). */
  ledgerType: string;
  /** Expected Commission column, e.g. "100%". */
  commission: string;
  /** First posting date to read (yyyy-mm-dd); keeps the busy head office ledger small. */
  from: string;
  /** Wrong rows are recorded as failures and the flow goes on (rules not yet confirmed). */
  soft?: boolean;
}

/** Expected row: a rule plus the amount and dates worked out for this run. */
export interface ExpectedRow extends LedgerRule {
  amount: number;
  /** Why this amount, shown in failure messages, e.g. "5 days x 100 / 31 days in January". */
  why?: string;
}

/** Ledger types as named in the Select Ledger Type box. */
export const LEDGER_TYPE_LABELS: Record<string, string> = {
  ENTITY_INVOICE_LEDGER: 'Invoice Ledger',
  ENTITY_PAYMENT_LEDGER: 'Payment Ledger',
};

const DATE_WHY = { today: 'the day of the operation', periodStart: 'the start of the next billing period' };

/** Report title for a ledger check, e.g. "Ledger: Invoice DR 100.00 on 2027-01-13". */
export function ledgerTitle(expected: ExpectedRow[], dates: { today: string; periodStart: string }, name = 'Ledger') {
  if (!expected.length) return `${name}: no new rows`;
  return `${name}: ` + expected.map((e) => `${e.label} ${e.nature} ${e.amount.toFixed(2)} on ${dates[e.date]}`).join(' + ');
}

/** An entity's ledger balance (e.g. ENTITY_INVOICE_LEDGER), as shown on the Ledger page. */
export async function entityBalance(page: Page, eid: string, ledgerType: string): Promise<number> {
  const r = await page.evaluate(
    async (u) => {
      const res = await fetch(u, {
        headers: { Authorization: `${sessionStorage.getItem('token_type') || 'Bearer'} ${sessionStorage.getItem('access_token')}` },
      });
      return { status: res.status, body: await res.text() };
    },
    `${API}entity/balance?entityCode=${eid}&defaultLedgerType=${ledgerType}`,
  );
  if (r.status !== 200) throw new Error(`Reading the balance of ${eid} failed (${r.status}): ${r.body.slice(0, 200)}`);
  return Number(r.body);
}

/** CR minus DR of some expected rows: how much a balance should move. */
export const expectedChange = (rows: ExpectedRow[]) => round2(rows.reduce((s, e) => s + (e.nature === 'CR' ? e.amount : -e.amount), 0));

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const isoDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * The customer ledger, read from the same data the Ledger page loads, over a wide date range
 * (like setting a future "To" date in the filter) so future-dated rows are included.
 */
export class CustomerLedger {
  /** Without `entity`: the customer's own ledger. With it: that entity's ledger, rows for this customer only. */
  constructor(readonly page: Page, readonly sid: string, readonly entity?: EntityLedgerScope) {}

  get name() {
    return this.entity ? this.entity.name : 'Ledger';
  }

  async rows(): Promise<LedgerRow[]> {
    const pageSize = this.entity ? 5000 : 500;
    const query = this.entity
      ? `accountRefId=${this.entity.eid}&postingDateFrom=${this.entity.from}&ledgerType=${this.entity.ledgerType}`
      : `accountRefId=${this.sid}&postingDateFrom=2020-01-01&ledgerType=CUSTOMER_LEDGER`;
    const url =
      new URL(this.page.url()).origin +
      API +
      `ledger?${query}&sortBy=postingDate;asc&sortBy=txnDateTime;asc&pageNumber=0&pageSize=${pageSize}&postingDateTo=2035-12-31`;
    const result = await this.page.evaluate(async (u) => {
      const token = sessionStorage.getItem('access_token');
      const type = sessionStorage.getItem('token_type') || 'Bearer';
      const r = await fetch(u, { headers: { Authorization: `${type} ${token}` } });
      return { status: r.status, body: await r.text() };
    }, url);
    // Reading data is not a check, so it does not appear in the report unless it fails.
    if (result.status !== 200) throw new Error(`Reading the ${this.name} failed (${result.status}): ${result.body.slice(0, 300)}`);
    const data = JSON.parse(result.body).ledgerResponse.data as LedgerRow[];
    if (data.length >= pageSize) throw new Error(`The ${this.name} has more than ${pageSize} rows since ${this.entity?.from}; narrow the date range.`);
    return this.entity ? data.filter((r) => r.partyId === this.sid) : data;
  }

  async ids(): Promise<Set<number>> {
    return new Set((await this.rows()).map((r) => r.id));
  }

  /**
   * Checks the rows added since `before` match `expected` exactly (same count, type, CR/DR,
   * amount, date, party, description; Action By unless told to skip). Returns the new rows.
   */
  async expectNewRows(
    before: Set<number>,
    expected: ExpectedRow[],
    dates: { today: string; periodStart: string },
    actionBy: string | null,
    title = ledgerTitle(expected, dates, this.name),
  ): Promise<LedgerRow[]> {
    return test.step(title, () => this.checkNewRows(before, expected, dates, actionBy));
  }

  private async checkNewRows(
    before: Set<number>,
    expected: ExpectedRow[],
    dates: { today: string; periodStart: string },
    actionBy: string | null,
  ): Promise<LedgerRow[]> {
    let added: LedgerRow[] = [];
    // Entries can take a moment to appear.
    const wanted = expected.map((e) => e.type).sort();
    try {
      await expect
        .poll(
          async () => {
            added = (await this.rows()).filter((r) => !before.has(r.id));
            return added.map((r) => r.txnType).sort();
          },
          { timeout: 30_000, message: 'new ledger rows' },
        )
        .toEqual(wanted);
    } catch {
      const want = expected.length ? expected.map((e) => `${e.label} ${e.nature} ${e.amount.toFixed(2)}`).join(', ') : 'no new rows';
      const got = added.length
        ? added.map((r) => `${r.txnTypeDescription} ${r.txnNature} ${r.txnAmount.toFixed(2)} on ${r.postingDate}`).join(', ')
        : 'no new rows';
      const message = `${this.name} for ${this.sid}: expected ${want}, but after 30 s it has ${got}.`;
      if (!this.entity?.soft) throw new Error(message);
      expect.soft(got, message).toBe(want);
      // Check what can be matched; rows that are missing were reported above.
      expected = expected.filter((e) => added.some((r) => r.txnType === e.type));
    }

    for (const e of expected) {
      const row = added.find((r) => r.txnType === e.type && Math.abs(r.txnAmount - e.amount) < 0.005) ??
        added.find((r) => r.txnType === e.type)!;
      const where = `${this.name} row ${e.label} (Transaction ID ${row.txnRef})`;
      const account = this.entity ? this.entity.eid : this.sid;
      const description = this.entity
        ? { text: `${e.label} | ${account} | CHNL: ... | TXN REF: ${row.txnRef} | CUST: ${this.sid}`,
            pattern: `^${e.label} \\| ${account} \\| CHNL: .* \\| TXN REF: ${row.txnRef} \\| CUST: ${this.sid}` }
        : { text: `${e.label} | ${account} | CHNL: ... | TXN REF: ${row.txnRef}`,
            pattern: `^${e.label} \\| ${account} \\| CHNL: .* \\| TXN REF: ${row.txnRef}` };
      expect.soft(row.txnTypeDescription, `${where}: Transaction Type should be "${e.label}"`).toBe(e.label);
      expect.soft(row.txnNature, `${where}: should be ${e.nature === 'CR' ? 'a credit (CR)' : 'a debit (DR)'}`).toBe(e.nature);
      expect
        .soft(row.txnAmount, `${where}: amount should be ${e.amount.toFixed(2)}${e.why ? ` (${e.why})` : ''}`)
        .toBeCloseTo(e.amount, 2);
      expect.soft(row.postingDate, `${where}: date should be ${dates[e.date]}, ${DATE_WHY[e.date]}`).toBe(dates[e.date]);
      expect.soft(row.partyId, `${where}: Party ID should be the customer ${this.sid}`).toBe(this.sid);
      expect.soft(row.toAccountRefId, `${where}: account should be ${this.entity ? `the entity ${account}` : `the customer ${account}`}`).toBe(account);
      expect.soft(row.description, `${where}: Description should read "${description.text}"`).toMatch(new RegExp(description.pattern));
      if (this.entity)
        expect.soft(row.commission, `${where}: Commission should be ${this.entity.commission}`).toBe(this.entity.commission);
      if (actionBy) expect.soft(row.postedBy, `${where}: Action By should be the logged-in user ${actionBy}`).toBe(actionBy);
    }
    return added;
  }

  /**
   * Opens Account Management > Ledger with the date range reaching into next year, so
   * future-dated rows show too, and leaves it on screen for `pauseMs`.
   * Customer ledger: party Customer, the SID carried over from Purchase & Activate.
   * Entity ledger (e.g. the head office): party Entity, that entity and ledger type, dates from
   * `entity.from`, all rows on one page, scrolled to this customer's first row.
   */
  async show(pauseMs: number, title = '') {
    // Only for watching: a display problem is reported as a warning, never fails the test.
    try {
      await expect(async () => (this.entity ? this.openEntityLedgerPage(this.entity) : this.openLedgerPage())).toPass({
        timeout: 60_000,
        intervals: [2_000, 5_000],
      });
      if (title) console.log(`${this.name} shown: ${title}`);
      await this.page.waitForTimeout(pauseMs);
    } catch (e) {
      const message = `Could not show the ${this.name} after "${title}": ${(e as Error).message.split('\n')[0]}`;
      console.log(message);
      test.info().annotations.push({ type: 'warning', description: message });
    }
  }

  /**
   * After show(): brings each of `rows` fully into view and calls `picture` with the part of the
   * page to photograph, from the page title down to the Closing Balance line. The statement is
   * searched by Transaction ID, because it lists the oldest rows first and a new row is usually
   * below the visible part. Like show(), a display problem is a warning and never fails the test.
   */
  async pictureRows(rows: LedgerRow[], picture: (area: { x: number; y: number; width: number; height: number } | undefined) => Promise<void>) {
    const page = this.page;
    const size = page.viewportSize();
    if (size) await page.setViewportSize({ width: size.width, height: 1100 }); // room for the whole row
    try {
      for (const row of rows) {
        let area: { x: number; y: number; width: number; height: number } | undefined;
        try {
          await page.getByRole('textbox', { name: 'Quick Search' }).fill(row.txnRef);
          // The statement is now: Opening Balance, this row, Closing Balance.
          await expect(page.locator('tbody tr').nth(1)).toContainText(row.txnRef, { timeout: 15_000 });
          const closing = page.locator('tbody tr').nth(2);
          await expect(closing).toContainText('Closing Balance', { timeout: 15_000 });
          const title = page.getByRole('heading', { name: 'Ledger', exact: true }).first();
          await title.scrollIntoViewIfNeeded();
          const top = await title.boundingBox();
          const bottom = await closing.boundingBox();
          if (top && bottom && size) {
            const x = Math.max(0, top.x - 20);
            const y = Math.max(0, top.y - 20);
            area = { x, y, width: size.width - x, height: bottom.y + bottom.height + 12 - y };
          }
        } catch (e) {
          const message = `Could not bring ${row.txnRef} into view on the ${this.name}: ${(e as Error).message.split('\n')[0]}`;
          console.log(message);
          test.info().annotations.push({ type: 'warning', description: message });
        }
        await picture(area);
      }
    } finally {
      if (size) await page.setViewportSize(size);
    }
  }

  private party() {
    return this.page.getByText('Select Party').first().locator('xpath=ancestor::*[.//nz-select][1]').locator('nz-select');
  }

  /** More Filters > From / To Date (dd-mm-yyyy; From left as it is when not given), then Apply Filter. */
  private async setDates(from: string | null, to: string) {
    const page = this.page;
    await page.getByRole('button', { name: 'More Filters' }).click();
    const panel = page.locator('.ant-drawer, .ant-modal').filter({ hasText: 'Apply Filter' }).last();
    for (const [index, value] of [[0, from], [1, to]] as const) {
      if (!value) continue;
      const input = panel.locator('.ant-picker input').nth(index);
      await input.click();
      await input.fill(value);
      await page.locator('.ant-picker-dropdown:visible .ant-picker-cell-selected').first().click({ timeout: 10_000 });
    }
    await panel.getByRole('button', { name: 'Apply Filter' }).click();
  }

  private async openLedgerPage() {
    const page = this.page;
    await page.goto('/account-management/ledger');
    const party = this.party();
    await party.click();
    await page.locator('.cdk-overlay-container .ant-select-item-option:visible').getByText('Customer', { exact: true }).click({ timeout: 10_000 });
    await expect(party).toContainText('Customer');
    // The customer chosen on Purchase & Activate carries over: once the party is Customer,
    // the SID box already shows it, so it is not typed here.
    await expect(
      page.locator('race-customer-auto-complete input').first(),
      `Ledger should show the customer ${this.sid} already selected (carried over from Purchase & Activate)`,
    ).toHaveValue(this.sid, { timeout: 10_000 });
    await this.setDates(null, `31-12-${new Date().getFullYear() + 1}`);
    await expect(page.locator('tbody tr').filter({ hasText: this.sid }).first()).toBeVisible({ timeout: 15_000 });
  }

  private async openEntityLedgerPage(entity: EntityLedgerScope) {
    const page = this.page;
    await page.goto('/account-management/ledger');
    await expect(this.party()).toContainText('Entity'); // the page opens on party Entity
    const entityInput = page.locator('race-entity-auto-complete input').first();
    await entityInput.click();
    await entityInput.pressSequentially(entity.eid, { delay: 30 });
    await page.locator('.cdk-overlay-container nz-auto-option').filter({ hasText: entity.eid }).first().click({ timeout: 10_000 });
    await page.locator('nz-select').filter({ hasText: /Ledger/ }).last().click();
    await page
      .locator('.cdk-overlay-container .ant-select-item-option:visible')
      .getByText(LEDGER_TYPE_LABELS[entity.ledgerType] ?? entity.ledgerType, { exact: true })
      .click({ timeout: 10_000 });
    const [y, m, d] = entity.from.split('-');
    await this.setDates(`${d}-${m}-${y}`, `31-12-${new Date().getFullYear() + 1}`);
    // The head office has many customers' rows: show up to 500 on one page
    // (the statement's Per Page box, not the summary's).
    const reloaded = page.waitForResponse((r) => /\/billing\/ledger\?.*pageSize=500/.test(r.url()), { timeout: 15_000 });
    await page.locator('select').filter({ has: page.locator('option', { hasText: /^500$/ }) }).first().selectOption({ label: '500' });
    await reloaded;
    // Quick Search does not filter by Party ID, so scroll to this customer's first row instead.
    const first = page.locator('tbody tr').filter({ hasText: this.sid }).first();
    await expect(first).toBeVisible({ timeout: 15_000 });
    await first.scrollIntoViewIfNeeded();
  }

  /** All CR minus all DR, optionally leaving out some transaction types. */
  async net(exceptTypes: string[] = []): Promise<number> {
    const rows = (await this.rows()).filter((r) => !exceptTypes.includes(r.txnType));
    return round2(rows.reduce((s, r) => s + (r.txnNature === 'CR' ? r.txnAmount : -r.txnAmount), 0));
  }

  /** All CR minus all DR must equal the wallet balance shown in the app. */
  async expectTotalEquals(walletBalance: number) {
    const total = await this.net();
    await test.step(`Ledger total ${total.toFixed(2)} = Customer Balance ${walletBalance.toFixed(2)}`, () => {
      expect.soft(total, `Ledger total (all CR - all DR) should equal the Customer Balance ${walletBalance.toFixed(2)}`).toBeCloseTo(walletBalance, 2);
    });
  }
}
