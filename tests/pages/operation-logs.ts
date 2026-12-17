import { type Page, expect, test } from '@playwright/test';
import { type LogKind } from '../data/operation-logs';

const API = '/myrace-master-billing/api/v1/billing/';

/** Data behind each log page, newest first. */
const LOG_PATHS: Record<LogKind, string> = {
  renew: 'purchase/renew/log?sortBy=createdDate&sortOrder=DESC',
  renewReversal: 'purchase/renew-reversal/log?sortBy=id%3BDESC',
  suspendReactive: 'purchase/suspend-reactive/log?sortBy=id%3BDESC',
  disconnect: 'purchase/disconnect/log?sortBy=id%3BDESC',
};

/** Page names as shown in the app, used in report titles. */
const LOG_NAMES: Record<LogKind, string> = {
  renew: 'Renew Log',
  renewReversal: 'Renew Reversal Log',
  suspendReactive: 'Suspend and Reactive Logs',
  disconnect: 'Disconnect Logs',
};

export type LogEntry = Record<string, unknown> & { id: number; purchaseCode: string; customerCode: string };

/** Log pages (Renew Log, Renew Reversal Log, Suspend and Reactive Logs, Disconnect Logs) for one purchase. */
export class OperationLogs {
  constructor(readonly page: Page, readonly sid: string, readonly purchaseCode: string) {}

  async entries(kind: LogKind): Promise<LogEntry[]> {
    const url = new URL(this.page.url()).origin + API + LOG_PATHS[kind] + `&pageNumber=0&pageSize=100&customerCode=${this.sid}`;
    const result = await this.page.evaluate(async (u) => {
      const token = sessionStorage.getItem('access_token');
      const type = sessionStorage.getItem('token_type') || 'Bearer';
      const r = await fetch(u, { headers: { Authorization: `${type} ${token}` } });
      return { status: r.status, body: await r.text() };
    }, url);
    // Reading data is not a check, so it does not appear in the report unless it fails.
    if (result.status !== 200) throw new Error(`Reading the ${kind} log failed (${result.status}): ${result.body.slice(0, 300)}`);
    return (JSON.parse(result.body).data as LogEntry[]).filter((e) => e.purchaseCode === this.purchaseCode);
  }

  async ids(kind: LogKind): Promise<Set<number>> {
    return new Set((await this.entries(kind)).map((e) => e.id));
  }

  /**
   * Waits for exactly one new entry on the log since `before`, then checks its fields.
   * Numbers are compared to 2 decimals. Returns the new entry.
   */
  async expectNewEntry(kind: LogKind, step: string, before: Set<number>, fields: Record<string, string | number>) {
    const shown = Object.entries(fields).map(([k, v]) => (typeof v === 'number' ? `${k} ${v.toFixed(2)}` : `${k} ${v}`));
    return test.step(`Log: ${LOG_NAMES[kind]} - new entry, ${shown.join(', ')}`, () =>
      this.checkNewEntry(kind, step, before, fields),
    );
  }

  private async checkNewEntry(kind: LogKind, step: string, before: Set<number>, fields: Record<string, string | number>) {
    let added: LogEntry[] = [];
    await expect
      .poll(async () => (added = (await this.entries(kind)).filter((e) => !before.has(e.id))).length, {
        timeout: 30_000,
        message: `After ${step}, exactly 1 new entry should appear on ${LOG_NAMES[kind]} within 30 s; the number found is shown`,
      })
      .toBe(1);
    const entry = added[0];
    test.info().annotations.push({
      type: `${kind} log after ${step}`,
      description: Object.keys(fields).map((k) => `${k}=${String(entry[k])}`).join(' | '),
    });
    for (const [key, want] of Object.entries(fields)) {
      const label = `${LOG_NAMES[kind]} entry after ${step}: ${key} should be ${typeof want === 'number' ? want.toFixed(2) : want}`;
      if (typeof want === 'number') expect.soft(Number(entry[key]), label).toBeCloseTo(want, 2);
      else expect.soft(entry[key], label).toBe(want);
    }
    return entry;
  }

  /** Checks a field of an existing entry, e.g. the renew entry after it was reversed. */
  async expectEntry(kind: LogKind, step: string, id: number, key: string, want: string) {
    await test.step(`Log: ${LOG_NAMES[kind]} - earlier entry ${id} now ${key} ${want}`, () => this.checkEntry(kind, step, id, key, want));
  }

  private async checkEntry(kind: LogKind, step: string, id: number, key: string, want: string) {
    await expect
      .poll(async () => (await this.entries(kind)).find((e) => e.id === id)?.[key], {
        timeout: 30_000,
        message: `After ${step}, the earlier ${LOG_NAMES[kind]} entry ${id} should have ${key} ${want} within 30 s`,
      })
      .toBe(want);
  }
}
