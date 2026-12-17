/**
 * Run report settings (tests/support/run-report.ts). Each run saves its own folder in reports/
 * with Run report.pdf, balances.xlsx, summary.md and the screenshots.
 *
 * Ledger page screenshots follow showLedger in tests/data/ledger-rules.ts
 * (SHOW_LEDGER=0 for one run turns them off and makes the run 2-4 minutes shorter).
 */
export const runReportSettings = {
  /** Screenshot at the end of every step. A failed step always gets one. */
  stepScreenshots: true,
  /**
   * Pictures of the Customer Balance / Entity Balance field on the Ledger page, for the customer
   * and every entity, before and after each transaction. Not affected by SHOW_LEDGER.
   */
  balanceScreenshots: true,
  /** JPEG quality 1-100: lower makes the PDF smaller. */
  screenshotQuality: 60,
};
