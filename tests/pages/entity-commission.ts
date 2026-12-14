import { type Page, expect, test } from '@playwright/test';
import { CustomerLedger, type ExpectedRow, type LedgerRow, round2 } from './ledger';
import { type ChainEntity } from './partner-entity-form';
import { entityLedgerRules, entityLedgerType } from '../data/subreseller-chain';
import { type LedgerRule } from '../data/ledger-rules';

const API = '/myrace-master-billing/api/v1/billing/';

/** One entity of the chain with its commission share. */
export interface ChainMember extends ChainEntity {
  /** Actual commission %, as set on Create Partner Invoice Commission. */
  percent: number;
}

/** What each entity looked like before an operation. */
export type ChainSnapshot = Map<string, { ids: Set<number>; balance: number }>;

/**
 * Commission checks for every entity in the chain: after each operation, each entity's Invoice
 * Ledger must have the expected new rows for this customer, and its balance must move by exactly
 * those rows. Rules: tests/data/subreseller-chain.ts (entityLedgerRules).
 */
export class ChainCommission {
  readonly ledgers: { member: ChainMember; ledger: CustomerLedger }[];

  constructor(readonly page: Page, readonly sid: string, members: ChainMember[], from: string) {
    this.ledgers = members.map((member) => ({
      member,
      ledger: new CustomerLedger(page, sid, {
        eid: member.eid,
        name: `L${member.level} ${member.name}`,
        ledgerType: entityLedgerType,
        commission: `${member.percent}%`,
        from,
        soft: true,
      }),
    }));
  }

  /** The entity's Invoice Ledger balance, as shown on the Ledger page. */
  async balance(eid: string): Promise<number> {
    const r = await this.page.evaluate(
      async (u) => {
        const res = await fetch(u, {
          headers: { Authorization: `${sessionStorage.getItem('token_type') || 'Bearer'} ${sessionStorage.getItem('access_token')}` },
        });
        return { status: res.status, body: await res.text() };
      },
      `${API}entity/balance?entityCode=${eid}&defaultLedgerType=${entityLedgerType}`,
    );
    if (r.status !== 200) throw new Error(`Reading the balance of ${eid} failed (${r.status}): ${r.body.slice(0, 200)}`);
    return Number(r.body);
  }

  async snapshot(): Promise<ChainSnapshot> {
    const snap: ChainSnapshot = new Map();
    for (const { member, ledger } of this.ledgers) {
      snap.set(member.eid, { ids: await ledger.ids(), balance: await this.balance(member.eid) });
    }
    return snap;
  }

  /** The rows one entity should get for a step and a customer amount: its own % of the amount. */
  expectedFor(step: string, member: ChainMember, base: number, why?: string): ExpectedRow[] {
    const rules = entityLedgerRules[step as keyof typeof entityLedgerRules] as LedgerRule[];
    const amount = round2((base * member.percent) / 100);
    const shareWhy = `${base.toFixed(2)} x its ${member.percent}% commission`;
    return rules.map((r) => ({ ...r, amount, why: why ? `${shareWhy}; ${why}` : shareWhy }));
  }

  /** Checks every entity's new rows and balance change since `before`. */
  async check(step: string, base: number, before: ChainSnapshot, dates: { today: string; periodStart: string }, actionBy: string | null, why?: string) {
    for (const { member, ledger } of this.ledgers) {
      const expected = this.expectedFor(step, member, base, why);
      const was = before.get(member.eid)!;
      const added: LedgerRow[] = await ledger.expectNewRows(was.ids, expected, dates, actionBy, this.title(member, expected, dates));
      console.log(
        `[${step}] L${member.level} ${member.name}: ` +
          (added.length ? added.map((r) => `${r.txnType} ${r.txnNature} ${r.txnAmount} comm=${r.commission} on ${r.postingDate}`).join(', ') : 'no new rows'),
      );
      // The balance must move by exactly the expected rows (CR adds, DR takes away).
      const change = round2(expected.reduce((s, e) => s + (e.nature === 'CR' ? e.amount : -e.amount), 0));
      const want = round2(was.balance + change);
      let now = was.balance;
      await test.step(`Balance L${member.level} ${member.name}: ${was.balance.toFixed(2)} -> ${want.toFixed(2)} (${change >= 0 ? '+' : ''}${change.toFixed(2)})`, async () => {
        await expect
          .poll(async () => (now = await this.balance(member.eid)), { timeout: 30_000 })
          .toBeCloseTo(want, 2)
          .catch(() => {
            expect
              .soft(now, `L${member.level} ${member.name} balance should be ${want.toFixed(2)} (${was.balance.toFixed(2)} ${change >= 0 ? '+' : ''}${change.toFixed(2)}), but it is ${now.toFixed(2)}`)
              .toBeCloseTo(want, 2);
          });
      });
    }
  }

  private title(member: ChainMember, expected: ExpectedRow[], dates: { today: string; periodStart: string }) {
    const who = `Commission L${member.level} ${member.name} (${member.percent}%)`;
    if (!expected.length) return `${who}: no new rows`;
    return `${who}: ` + expected.map((e) => `${e.label} ${e.nature} ${e.amount.toFixed(2)} on ${dates[e.date]}`).join(' + ');
  }

  /** Over the whole flow: all levels together received what the customer paid (shares add to 100%). */
  async expectSharesAddUp(customerSpent: number) {
    let total = 0;
    for (const { ledger } of this.ledgers) total += await ledger.net();
    await test.step(`Commission shares add up: all levels received ${round2(total).toFixed(2)} = customer spend ${customerSpent.toFixed(2)}`, () => {
      expect.soft(round2(total), 'All levels together should receive exactly what the customer paid').toBeCloseTo(customerSpent, 2);
    });
  }
}
