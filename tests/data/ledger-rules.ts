import { env } from '../config/environments';

/**
 * What each step must add to the CUSTOMER ledger (Account Management > Ledger, party Customer).
 * Rules agreed on 2026-12-13; see docs/flows/own-entity-purchase.md.
 *
 * type:   the ledger transaction type code, shown on screen as "Transaction Type"
 * nature: CR adds to the balance, DR takes from it
 * date:   'today' = the day the action was done; 'periodStart' = first day of the next billing period
 */
export type LedgerRule = { type: string; label: string; nature: 'CR' | 'DR'; date: 'today' | 'periodStart' };

export const ledgerRules = {
  credit: [{ type: 'DISPUTE_SETTLEMENT_CR', label: 'Dispute Settlement', nature: 'CR', date: 'today' }],
  purchase: [{ type: 'ACTIVATION_INVOICE', label: 'Invoice', nature: 'DR', date: 'today' }],
  // Renew is billed for the next period, so it is dated when that period starts.
  renew: [{ type: 'ACTIVATION_INVOICE', label: 'Invoice', nature: 'DR', date: 'periodStart' }],
  renewReversal: [{ type: 'RENEW_REVERSAL_FOR_ACTIVATION_INVOICE', label: 'Renew Reversal', nature: 'CR', date: 'today' }],
  suspend: [], // no ledger entry
  reactivate: [], // no ledger entry
  extend: [{ type: 'EXTEND_INVOICE', label: 'Extend Invoice', nature: 'DR', date: 'periodStart' }],
  cancelExtend: [{ type: 'EXTEND_INVOICE_REVERSAL', label: 'Extend Invoice Reversal', nature: 'CR', date: 'today' }],
  // Same-day disconnect with Auto Adjust refunds the full price.
  disconnect: [
    { type: 'DISCONNECTION_ADJUSTMENT_FOR_ACTIVATION_INVOICE', label: 'Disconnection Adjustment', nature: 'CR', date: 'today' },
  ],
} satisfies Record<string, LedgerRule[]>;

/**
 * What each step must add to the COMPANY HEAD OFFICE's entity ledger for an own entity
 * (Account Management > Ledger, party Entity, Brainstation Head Office, ledger type Invoice Ledger).
 * The money does not land on the own entity itself. Rows mirror the customer ledger, as commission
 * at 100%, and their Party ID is the customer. Seen on UAT 2026-12-13 (SID2612012835).
 */
/** Head office of each company; an own entity's money always goes to its company's head office. */
// Per environment: tests/config/environments.ts.
export const companyHeadOffices: Record<string, { eid: string; name: string }> = {
  [env.company]: env.headOffice,
};

export const headOfficeLedger = {
  // Always the head office of the company in tests/data/own-entity.ts (not the entity's parent).
  eid: env.headOffice.eid,
  name: 'Head office ledger',
  ledgerType: 'ENTITY_INVOICE_LEDGER',
  commission: '100%',
};

export const headOfficeLedgerRules = {
  credit: [], // a customer credit stays on the customer wallet
  purchase: [{ type: 'ACTIVATION_COMMISSION_FROM_CUSTOMER', label: 'Activation Commission from Customer', nature: 'CR', date: 'today' }],
  renew: [{ type: 'ACTIVATION_COMMISSION_FROM_CUSTOMER', label: 'Activation Commission from Customer', nature: 'CR', date: 'periodStart' }],
  renewReversal: [
    { type: 'RENEW_REVERSAL_FOR_CUSTOMER_COMMISSION', label: 'Renewal Reversal for Customer Commission', nature: 'DR', date: 'today' },
  ],
  suspend: [],
  reactivate: [],
  extend: [{ type: 'EXTEND_COMMISSION_FROM_CUSTOMER', label: 'Extend Commission from Customer', nature: 'CR', date: 'periodStart' }],
  cancelExtend: [
    { type: 'EXTEND_COMMISSION_FROM_CUSTOMER_REVERSAL', label: 'Extend Commission from Customer Reversal', nature: 'DR', date: 'today' },
  ],
  disconnect: [
    { type: 'DISCONNECTION_ADJUSTMENT_FOR_CUSTOMER_COMMISSION', label: 'Disconnection Adjustment for Customer Commission', nature: 'DR', date: 'today' },
  ],
} satisfies Record<keyof typeof ledgerRules, LedgerRule[]>;

/**
 * Rows whose "Action By" is not checked yet.
 * Renew Invoice shows "-" on UAT; to be compared with staging before calling it a bug.
 */
export const skipActionByCheck = new Set(['renew']);

/**
 * Show the Ledger page in the browser after each ledger check (useful with --headed).
 * The check itself never depends on this; it only lets you watch.
 *
 * Code-level default below. One run can override it from the terminal:
 *   SHOW_LEDGER=1  shows it,  SHOW_LEDGER=0  hides it.
 */
export const showLedger = {
  enabled: true,
  /** How long to leave the ledger on screen, in milliseconds. */
  pauseMs: 4_000,
  /** Steps to show; empty means every step that has a ledger check. */
  steps: [] as string[],
};

export function shouldShowLedger(step: string): boolean {
  const env = process.env.SHOW_LEDGER;
  const on = env === undefined || env === '' ? showLedger.enabled : env === '1' || env.toLowerCase() === 'true';
  return on && (showLedger.steps.length === 0 || showLedger.steps.includes(step));
}

/**
 * Optional report titles for ledger checks. A step not listed gets an automatic title built from
 * its rule, e.g. "Ledger: Invoice DR 100.00 on 2027-01-13" or "Ledger: no new rows".
 * Example:  renew: 'Ledger: renew invoice for next month',
 */
export const ledgerTitles: Partial<Record<keyof typeof ledgerRules, string>> = {};
