/**
 * Expected purchase record after each operation (Billing Cycle 1 Month, own entity, customer wallet).
 * Read from the same data the Purchase / operations pages load.
 *
 * Dates:
 *   today       - the run date
 *   periodEnd   - last day of the first billing period (day before the same date next month)
 *   renewEnd    - last day of the renewed period (one month after periodEnd)
 *
 * A field left out is not checked. Values confirmed on UAT, run of 2026-12-13 (SID2612012834).
 */
export type DateKey = 'today' | 'periodEnd' | 'renewEnd';

export interface PurchaseState {
  status: string;
  purchaseState?: string;
  billingStartDate?: DateKey;
  billingEndDate?: DateKey;
  /** Text the app stores as the last action message; checked with "contains". */
  message?: string;
}

export const purchaseStates = {
  purchase: { status: 'ACTIVE', purchaseState: 'ACTIVE', billingStartDate: 'today', billingEndDate: 'periodEnd' },
  // A manual renew keeps the current period; the renewed period is a separate Renew Log entry.
  renew: { status: 'ACTIVE', purchaseState: 'ACTIVE', billingStartDate: 'today', billingEndDate: 'periodEnd' },
  renewReversal: { status: 'ACTIVE', purchaseState: 'ACTIVE', billingStartDate: 'today', billingEndDate: 'periodEnd' },
  // Suspend changes the status only; purchaseState stays ACTIVE.
  suspend: { status: 'SUSPEND', purchaseState: 'ACTIVE', billingEndDate: 'periodEnd' },
  reactivate: { status: 'ACTIVE', purchaseState: 'ACTIVE', billingEndDate: 'periodEnd', message: 'Reactive successfully' },
  disconnect: {
    status: 'DISCONNECT',
    purchaseState: 'DISCONNECTED_AND_AUTO_ADJUSTMENT',
    message: 'Disconnected and full refund',
  },
} satisfies Record<string, PurchaseState>;

/** Expected Extend Logs entry: after extending it is upcoming; after cancelling it is cancelled. */
export const extendLogStates = {
  extend: 'UPCOMING',
  cancelExtend: 'CANCEL',
};
