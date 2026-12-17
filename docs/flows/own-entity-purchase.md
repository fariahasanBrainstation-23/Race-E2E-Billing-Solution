# Flow: Own-Entity-purchase

- **Goal:** Confirm the core billing journey for an own entity works end to end: create, credit, sell, then every
  after-purchase operation, with the money checked on the customer ledger and the company head office ledger.
- **Role:** Super Admin
- **Site:** UAT (https://uat-bss.race.net.bd) by default. Set `TEST_ENV=stg` for staging; see "Environments" below.
- **Test suite:** `tests/suites/own-entity-purchase.flow.ts` (tag `@Own-Entity-purchase`)
- **Run:** `npm run test:own-entity-purchase` (add `-- --headed` to watch). Report: `npx playwright show-report`.
- **Order matters:** each step uses the record created in the step before. If a step fails, later steps do not run.
- **Records created on UAT per run:** 1 own entity, 1 customer, 1 credit, 1 service, 1 purchase and its operations.
- **Last full pass:** UAT 2026-12-13 (SID2612012844, 3.1 min headed).

See also: `docs/flows/subreseller-purchase.md`, the same journey for a customer of a sub-reseller.

## Steps

| Step | Action | Page | Values | Checks |
|------|--------|------|--------|--------|
| 1 | Log in | Login | `.env` (E2E_USERNAME, E2E_PASSWORD) | Dashboard opens; a wrong password fails with the app's message |
| 2 | Create an own entity, every field | Entity Management > Own (`/entity-management/own`) | `tests/data/own-entity.ts`: Zonal Office under Brainstation Head Office, Billing Cycle 1 Month | Listed once, Active |
| 3 | Create a customer under it | Customer Management > Customer Registration | `tests/data/customer.ts` | Saved; SID read from the customer list |
| 4 | Credit the customer | Account Management > Credit | `tests/data/credit.ts`: Dispute Settlement 1000 | Ledger row, balance |
| 5 | Create a non-ISP (OTT) service | Services & Plans > Service > Add New | `tests/data/service.ts` | Saved |
| 6 | Assign the service to all entities | Services & Plans > Service Assignment > Add New | every "Select All" on | Saved |
| 7 | Purchase the service | Operational Management > Purchase & Activate | the service from step 5 | Ledgers, status; balance = 1000 - Required Amount: Customer |
| 8 | Renew | Renew | 1 cycle | Ledgers, Renew Log, status, balance |
| 9 | Reverse the renewal | Renew Reversal | reason "Network not good" | Ledgers, Renew Reversal Log, status, balance |
| 10 | Suspend | Suspend & Reactive | instant, "Payment Overdue" | No ledger rows, log, status |
| 11 | Reactivate | Suspend & Reactive | "Payment done" | No ledger rows, log, status |
| 12 | Extend | Extend | 5 days, "Network problem", not free | Ledgers, Extend Logs |
| 13 | Cancel the extension | Extend Logs, close icon on the "Upcoming" row | reason text, Auto Adjust on | Ledgers, Extend Logs |
| 14 | Disconnect | Disconnect | instant, "Bad Network", Auto Adjust on | Ledgers, Disconnect Logs, status |
| End | Totals | | | Customer ledger total = Customer Balance; head office total = what the customer paid |

Operation values live in `tests/data/operations.ts`.

## Decisions

- Customer (step 3): Admin Verified ticked (skips OTP). Mobile 01344017666, email faria@yopmail.com, Allow Duplicate
  ticked. Home, Prepaid, salesperson Abir. A test NID is required; KYC Admin Verified ticked because the own entity
  requires KYC photos.
- Service (step 5): OTT, provider Bongo, price 100, VAT Default with Include VAT on, today to 31-12-2027, Both.
  Revenue Settings: **Revenue Share on, Allow All Entities (Revenue Share) on**, ISP Activation Dependency off
  (needed for partner commission; see the sub-reseller flow).
- Purchase (step 7): the service is found by name and added with the cart icon. The price used everywhere is the
  "Required Amount: Customer" box (price with VAT, as the app calculates it).
- Billing Cycle 1 Month is a calendar month: the period ends the day before the same date next month, and the per-day
  price is price / days in the month the operation starts (e.g. Nov 30, Dec 31, Feb 28).

## Customer ledger checks

After each money step the test reads the customer ledger (the same data as Account Management > Ledger, party
Customer, dates into the future) and checks the rows that step added: exactly these, no more. Rules:
`ledgerRules` in `tests/data/ledger-rules.ts`.

| Step | New row | CR/DR | Amount | Date |
|------|---------|-------|--------|------|
| Credit | Dispute Settlement | CR | credit amount | today |
| Purchase | Invoice | DR | required amount | today |
| Renew | Invoice | DR | price x cycles | start of next period |
| Renew reversal | Renew Reversal | CR | same as renew | today |
| Suspend / reactivate | none | | | |
| Extend | Extend Invoice | DR | days x price / days in the month the extension starts, 2 decimals | start of next period |
| Cancel extension | Extend Invoice Reversal | CR | same as extend | today |
| Disconnect (same day, Auto Adjust) | Disconnection Adjustment | CR | full price | today |

Every row is also checked for Party ID = the SID, Description `<type> | <SID> | CHNL: … | TXN REF: <Transaction ID>`
and Action By = the logged-in user.

## Head office ledger checks

For an own entity the money lands on the **company head office's** entity ledger, not on the own entity: always the
company head office (Brainstation Head Office, EID25000003, Invoice Ledger), never the entity's parent. Rows are this
customer's share at 100% commission, with Party ID = the SID and Description
`<type> | EID25000003 | CHNL: - | TXN REF: <id> | CUST: <SID>`. Rules: `headOfficeLedgerRules`.

| Step | Head office row |
|---|---|
| Credit | none |
| Purchase | Activation Commission from Customer, CR, today |
| Renew | Activation Commission from Customer, CR, next period start |
| Renew reversal | Renewal Reversal for Customer Commission, DR, today |
| Suspend / reactivate | none |
| Extend | Extend Commission from Customer, CR, next period start |
| Cancel extension | Extend Commission from Customer Reversal, DR, today |
| Disconnect | Disconnection Adjustment for Customer Commission, DR, today |

The checks read the ledger data directly (one page of up to 5000 rows from the run date, filtered to this SID); if
there are 5000 or more rows the test stops rather than check a cut-off list.

## Watching the ledgers

`showLedger` in `tests/data/ledger-rules.ts` (or `SHOW_LEDGER=1` / `0` for one run) opens the Ledger page after each
money step: the customer ledger (party Customer; the SID carries over from Purchase & Activate), then the head office
Invoice Ledger scrolled to this customer's rows (the head office ledger cannot be filtered to one customer). Only for
watching: it never makes a check pass or fail.

## Status checks (purchase record after each operation)

Expected values live in `tests/data/purchase-states.ts`. The actual record is added to the report as an annotation.

| After | Status / state | Billing dates | Other |
|---|---|---|---|
| Purchase | ACTIVE / ACTIVE | today to day before same date next month | |
| Renew | ACTIVE / ACTIVE | unchanged (the renewed period is on the Renew Log) | |
| Renew reversal | ACTIVE / ACTIVE | unchanged | |
| Suspend | SUSPEND / ACTIVE | unchanged | |
| Reactivate | ACTIVE / ACTIVE | unchanged | message "Reactive successfully" |
| Extend | Extend Logs entry UPCOMING | 5 days from the next period start | price = ledger extend amount |
| Cancel extension | Extend Logs entry CANCEL | same | |
| Disconnect | DISCONNECT / DISCONNECTED_AND_AUTO_ADJUSTMENT | | message "Disconnected and full refund" |

## Log checks (operation log pages)

Each save must add exactly one new entry for this purchase on its log page. Fixed values: `tests/data/operation-logs.ts`.
Action By = the logged-in user.

| Operation | Log page | Checks on the new entry |
|---|---|---|
| Renew | Renew Log | status UPCOMING, next period start to renew end, price x frequency |
| Renew reversal | Renew Reversal Log | status ACTIVE, same period, reversal amount; the renew entry turns INACTIVE |
| Suspend | Suspend and Reactive Logs | action SUSPEND, status SUSPEND |
| Reactivate | Suspend and Reactive Logs | action REACTIVE, status ACTIVE |
| Extend / cancel | Extend Logs | UPCOMING then CANCEL, days, dates, price |
| Disconnect | Disconnect Logs | status DISCONNECT, adjusted amount = full price |

## Customer carried over to the operation pages

The customer is picked by SID only on Credit and Purchase & Activate. The app remembers the last chosen customer
(browser storage `race:lastCustomerSearch`), so Renew, Renew Reversal, Suspend & Reactive, Extend, Disconnect and the
Ledger page (once party Customer is chosen) open with it selected. The test checks the SID box shows it instead of
typing it.

## Failure messages

Shared code in `tests/support/friendly-errors.ts`. On failure the report reads `Step "<title>" failed.` /
`What went wrong: <plain sentence>` / `What the app said: <server errors and error popups>` / `Details: …`.
Saves (`tests/support/save.ts`) report `UAT rejected the save of <endpoint> (HTTP 400): "<app message>"`. Ledger,
status and log checks say what the value should be and why.

## Open

- The Renew Invoice and the renew head office row show Action By "-" on UAT; the Action By check is skipped for renew
  until compared with staging.
- Seen on UAT, not checked: suspend, reactivate and disconnect reasons are stored empty on their logs; the disconnect
  log shows autoAdjust false although the full amount was adjusted.
- Not covered: disconnect on a later day (prorated refund); Service Assignment popup paging timing.

## Environments

All logins live in the git-ignored `.env` (`UAT_USERNAME`, `UAT_PASSWORD`, `STG_USERNAME`, `STG_PASSWORD`; see
`.env.example`). `TEST_ENV` picks the environment (default `uat`); for one run:
`$env:TEST_ENV="stg"; npm run test:own-entity-purchase`. Addresses, company and head office per environment are in
`tests/config/environments.ts`; the staging head office EID is not filled in yet, so a staging run stops at once with
a message saying so. Saved login files are kept per environment (`playwright/.auth/<env>-…`). The report shows the
environment as an annotation.

## Run report (PDF and Excel)

Every run saves its own folder, never overwritten: `reports/<date>_<time>_<ENV>_<suite>/`.

| File | Contents |
|---|---|
| `Run report.pdf` | Cover (PASSED/FAILED, environment, duration, who ran it), summary of what was created (entities and EIDs, customer SID, service, purchase, commission), step table, what went wrong, balance problems, one section per transaction (balances before/after/change/expected for the customer and every entity, ledger rows added, ledger screenshots), then a screenshot of every step |
| `balances.xlsx` | Sheets Run, Balances, Ledger rows, Steps |
| `summary.md` | Short text version |
| `screenshots/` | All screenshots (password boxes are masked) |
| `html-report/` | Copy of the Playwright report |
| `video.webm` | Only when the run failed |

- `reports/` is git-ignored: it holds real data from the environment. Share the folder or the PDF directly.
- Settings: `tests/data/run-report.ts` (screenshot after every step, image quality).
- Before and after every transaction, the Customer Balance / Entity Balance field on the Ledger page is photographed for the customer and every entity, and shown side by side in that transaction's section of the PDF. Each account has its own browser tab, so the form on the main page is not disturbed (`tests/pages/ledger-balance.ts`). Turn it off with `balanceScreenshots: false` in `tests/data/run-report.ts`.
- Ledger page screenshots follow `showLedger` in `tests/data/ledger-rules.ts`; `SHOW_LEDGER=0` skips them and makes the run 2-4 minutes shorter.
- Code: `tests/support/run-report.ts` (recorder, PDF, Excel), `tests/support/run-report-reporter.ts` (copies the HTML report and the failure video at the end of the run).
- The customer's balance is its ledger total (all CR - all DR); each entity's balance is its Invoice Ledger balance. The head office balance can also move because of other customers.
