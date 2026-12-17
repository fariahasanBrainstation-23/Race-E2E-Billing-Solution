/**
 * Expected new entry on each operation's log page (Operational Management > ... Log).
 * Amounts, dates and Action By are worked out in the flow; this file holds the fixed values.
 * Values confirmed on UAT, run of 2026-12-13 (SID2612012834).
 */
export type LogKind = 'renew' | 'renewReversal' | 'suspendReactive' | 'disconnect';

export interface LogExpectation {
  log: LogKind;
  /** Fixed field values on the new entry, e.g. status or actionType. */
  fields: Record<string, string>;
}

export const operationLogs = {
  // Renew Log entry for the renewed period; it has not started yet, so it is UPCOMING.
  renew: { log: 'renew', fields: { status: 'UPCOMING' } },
  // Renew Reversal Log entry; the renew entry above then turns INACTIVE.
  renewReversal: { log: 'renewReversal', fields: { status: 'ACTIVE' } },
  suspend: { log: 'suspendReactive', fields: { actionType: 'SUSPEND', status: 'SUSPEND' } },
  reactivate: { log: 'suspendReactive', fields: { actionType: 'REACTIVE', status: 'ACTIVE' } },
  disconnect: { log: 'disconnect', fields: { status: 'DISCONNECT' } },
} satisfies Record<string, LogExpectation>;

/** Renew Log entry status once the renewal has been reversed. */
export const renewStatusAfterReversal = 'INACTIVE';
