import { type Page, expect, test } from '@playwright/test';
import { type DateKey, type PurchaseState } from '../data/purchase-states';

const API = '/myrace-master-billing/api/v1/billing/';

export interface Purchase {
  purchaseCode: string;
  name: string;
  status: string;
  purchaseState: string;
  billingStartDate: string;
  billingEndDate: string;
  billingEndDateRenew: string | null;
  message: string | null;
  services: { status: string; endDate: string }[];
}

export interface ExtendLog {
  id: number;
  purchaseCode: string;
  billingDays: number;
  billingStartDate: string;
  billingEndDate: string;
  purchasePrice: number;
  status: string;
  purchase: { name: string };
}

async function apiGet<T>(page: Page, path: string): Promise<T> {
  const url = new URL(page.url()).origin + API + path;
  const result = await page.evaluate(async (u) => {
    const token = sessionStorage.getItem('access_token');
    const type = sessionStorage.getItem('token_type') || 'Bearer';
    const r = await fetch(u, { headers: { Authorization: `${type} ${token}` } });
    return { status: r.status, body: await r.text() };
  }, url);
  // Reading data is not a check, so it does not appear in the report unless it fails.
  if (result.status !== 200) throw new Error(`Reading ${path} failed (${result.status}): ${result.body.slice(0, 300)}`);
  return JSON.parse(result.body) as T;
}

/** One customer's purchase of one service, read from the data behind the purchase pages. */
export class PurchaseRecord {
  constructor(readonly page: Page, readonly sid: string, readonly serviceName: string) {}

  async get(): Promise<Purchase> {
    const res = await apiGet<{ data: Purchase[] }>(this.page, `purchase/all?customerCode=${this.sid}&pageNumber=0&pageSize=50`);
    const found = res.data.find((p) => p.name === this.serviceName);
    if (!found) throw new Error(`No purchase of "${this.serviceName}" for ${this.sid}`);
    return found;
  }

  /** Waits for the record to reach the expected status, then checks the other fields. */
  async expectState(step: string, expected: PurchaseState, dates: Record<DateKey, string>) {
    const parts = [expected.purchaseState ? `${expected.status} / ${expected.purchaseState}` : expected.status];
    if (expected.billingStartDate && expected.billingEndDate)
      parts.push(`${dates[expected.billingStartDate]} to ${dates[expected.billingEndDate]}`);
    else if (expected.billingEndDate) parts.push(`ends ${dates[expected.billingEndDate]}`);
    if (expected.message) parts.push(`"${expected.message}"`);
    return test.step(`Purchase status: ${parts.join(', ')}`, () => this.checkState(step, expected, dates));
  }

  private async checkState(step: string, expected: PurchaseState, dates: Record<DateKey, string>) {
    let record!: Purchase;
    await expect
      .poll(async () => (record = await this.get()).status, { timeout: 30_000, message: `After ${step}, the purchase status should become ${expected.status} within 30 s` })
      .toBe(expected.status);
    test.info().annotations.push({
      type: `purchase after ${step}`,
      description: `${record.status} / ${record.purchaseState} | ${record.billingStartDate} to ${record.billingEndDate}` +
        ` | renew end ${record.billingEndDateRenew ?? '-'} | ${record.message ?? ''}`,
    });
    if (expected.purchaseState)
      expect.soft(record.purchaseState, `After ${step}, the purchase state should be ${expected.purchaseState}`).toBe(expected.purchaseState);
    if (expected.billingStartDate)
      expect
        .soft(record.billingStartDate, `After ${step}, the billing period should start on ${dates[expected.billingStartDate]}`)
        .toBe(dates[expected.billingStartDate]);
    if (expected.billingEndDate)
      expect
        .soft(record.billingEndDate, `After ${step}, the billing period should end on ${dates[expected.billingEndDate]}`)
        .toBe(dates[expected.billingEndDate]);
    if (expected.message)
      expect.soft(record.message ?? '', `After ${step}, the purchase message should contain "${expected.message}"`).toContain(expected.message);
    return record;
  }

  /** Latest Extend Logs entry for this purchase. */
  async latestExtendLog(): Promise<ExtendLog> {
    const { purchaseCode } = await this.get();
    const res = await apiGet<{ data: ExtendLog[] }>(this.page, `purchase/extend/log?pageNumber=0&pageSize=50&sortBy=id%3BDESC`);
    const log = res.data.find((l) => l.purchaseCode === purchaseCode);
    if (!log) throw new Error(`No Extend Logs entry for ${purchaseCode}`);
    return log;
  }

  /** Checks the extension: status, number of days, its dates and its price. */
  async expectExtendLog(step: string, status: string, days: number, start: string, end: string, price: number) {
    return test.step(`Log: Extend Logs - ${status}, ${days} days, ${start} to ${end}, ${price.toFixed(2)}`, () =>
      this.checkExtendLog(step, status, days, start, end, price),
    );
  }

  private async checkExtendLog(step: string, status: string, days: number, start: string, end: string, price: number) {
    let log!: ExtendLog;
    await expect
      .poll(async () => (log = await this.latestExtendLog()).status, { timeout: 30_000, message: `After ${step}, the Extend Logs entry should be ${status} within 30 s` })
      .toBe(status);
    test.info().annotations.push({
      type: `extend log after ${step}`,
      description: `${log.status} | ${log.billingDays} days | ${log.billingStartDate} to ${log.billingEndDate} | ${log.purchasePrice}`,
    });
    expect.soft(log.billingDays, `After ${step}, Extend Logs should show ${days} extended days`).toBe(days);
    expect.soft(log.billingStartDate, `After ${step}, the extension should start on ${start}, the day after the current period ends`).toBe(start);
    expect.soft(log.billingEndDate, `After ${step}, the extension should end on ${end}`).toBe(end);
    expect.soft(log.purchasePrice, `After ${step}, the extension price should be ${price.toFixed(2)} (days x price / days in that month)`).toBeCloseTo(price, 2);
  }
}
