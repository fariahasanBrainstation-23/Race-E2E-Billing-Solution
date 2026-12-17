# Flow: Subreseller-purchase

- **Goal:** Confirm a sub-reseller's customer can buy and that every level of the partner chain gets its commission
  share on every money operation.
- **Role:** Super Admin
- **Site:** UAT (https://uat-bss.race.net.bd) by default. Set `TEST_ENV=stg` for staging; see "Environments" below.
- **Test suite:** `tests/suites/subreseller-purchase.flow.ts` (tag `@Subreseller-purchase`)
- **Run:** `npm run test:subreseller-purchase` (add `-- --headed` to watch). Report: `npx playwright show-report`.
- **Order matters:** each step uses the record created in the step before. If a step fails, later steps do not run.
- **Records created on UAT per run:** 1 Reseller, 2 Subresellers, 1 commission setting, 1 customer, 1 credit,
  1 service, 1 purchase and its operations.
- **Last full pass:** UAT 2026-12-14 (SID2612012848, 2.2 min headless).

The after-purchase operations, the customer ledger, status and log checks are the same as in
`docs/flows/own-entity-purchase.md`. This document covers what differs.

## The chain

| Level | Entity | Created by | Actual commission | Dummy commission |
|---|---|---|---|---|
| 1 | Brainstation Head Office (EID25000003) | exists | 10% | 0 |
| 2 | E2E Reseller \<unique\> | step 2, under the head office | 20% | 0 |
| 3 | E2E Subreseller \<unique\> (Subreseller 1) | step 3, under the reseller | 30% | 0 |
| 4 | E2E Subreseller \<unique\> (Subreseller 2) | step 4, under Subreseller 1 | 40% | 0 |

The customer and the commission setting belong to Subreseller 2. Values: `tests/data/subreseller-chain.ts`.

Why no Zonal Office: on UAT a Reseller's only allowed parent is the company head office (the parent list for a
Reseller offers only Brainstation Head Office; a Zonal Office can only be the parent of an Area Office). The commission
page lists the chain as Head Office L1, Reseller L2, Subreseller L3, Subreseller L4, which fits 10/20/30/40. Agreed
2026-12-13.

## Steps

| Step | Action | Page | Values | Checks |
|------|--------|------|--------|--------|
| 1 | Log in | Login | `.env` | Dashboard opens |
| 2 | Create a reseller | Entity Management > Reseller > Create Reseller | Partner, type Reseller, parent Brainstation Head Office | Listed once, Active, under its parent; commission level 2 |
| 3 | Create Subreseller 1 | Entity Management > Sub Reseller > Create Sub Reseller | Feeder, type Sub Reseller, parent the reseller | Same; level 3 |
| 4 | Create Subreseller 2 | same | parent Subreseller 1 | Same; level 4 |
| 5 | Create the Partner Invoice Commission | Commission Settings > Partners Invoice > Add New | entity Subreseller 2, Percentage, All Plan and Service, from today, Continue (no end date), 10/20/30/40, dummy 0 | The hierarchy lists the whole chain; the save is accepted; the setting read back from UAT has every value |
| 6 | Create a customer under Subreseller 2 | Customer Registration | Feeder, Sub Reseller, same customer values as the own-entity flow (no Salesperson field here) | Saved; SID read |
| 7 | Credit 1000 | Credit | | Customer ledger; no rows on any level |
| 8 | Create the OTT service | Service > Add New | **Revenue Share on, Allow All Entities (Revenue Share) on** | Saved |
| 9 | Assign it to all entities | Service Assignment | | Saved |
| 10 | Purchase | Purchase & Activate | | Customer ledger, every level's commission and balance, Required Amount: Entity, status |
| 11-17 | Renew, reverse, suspend, reactivate, extend, cancel extension, disconnect | as in the own-entity flow | `tests/data/operations.ts` | Customer ledger, every level's commission and balance, logs, status |
| End | Totals | | | Customer ledger total = Customer Balance; all levels together received what the customer paid |

## Commission checks on every level

After each money step the test reads each level's **Invoice Ledger** (rows for this customer only) and its balance,
before and after the save. Every level, Subreseller 2 included, gets the same row types the head office gets for an
own entity, for **its own Actual %** of the customer amount. Rules: `entityLedgerRules` in
`tests/data/subreseller-chain.ts`; code: `tests/pages/entity-commission.ts`.

Seen on UAT 2026-12-14, price 100:

| Operation | Row on every level | L1 10% | L2 20% | L3 30% | L4 40% |
|---|---|---|---|---|---|
| Credit | none | | | | |
| Purchase | Activation Commission from Customer, CR, today | 10 | 20 | 30 | 40 |
| Renew | Activation Commission from Customer, CR, next period start | 10 | 20 | 30 | 40 |
| Renew reversal | Renewal Reversal for Customer Commission, DR, today | 10 | 20 | 30 | 40 |
| Suspend / reactivate | none | | | | |
| Extend 5 days (16.13) | Extend Commission from Customer, CR, next period start | 1.61 | 3.23 | 4.84 | 6.45 |
| Cancel extension | Extend Commission from Customer Reversal, DR, today | 1.61 | 3.23 | 4.84 | 6.45 |
| Disconnect | Disconnection Adjustment for Customer Commission, DR, today | 10 | 20 | 30 | 40 |

On each row: type, CR/DR, amount (with the reason in the failure message), date, Party ID = the SID, account = the
level's EID, Commission = the level's %, Description `<type> | <EID> | CHNL: - | TXN REF: <id> | CUST: <SID>`, Action By.
Each level's balance must move by exactly its new rows, shown in the report as e.g.
`Balance L2 E2E Reseller …: 0.00 -> 20.00 (+20.00)`.

Entity rows are soft checks: a wrong or missing row is reported and the flow goes on, so one run shows every level.

## Things learned on UAT

- **Revenue Share must be on in the service.** With it off (the default before 2026-12-13), the purchase went through
  but the head office got 100% ("Activation Commission from Customer", 100%) and no other level got anything, although
  the commission setting existed (SID2612012846).
- **Without a commission setting the purchase is refused**: the Required Amount request returns HTTP 400
  "Partner commission configuration not found for this service".
- **Two Required Amount boxes.** For a partner's customer, Purchase & Activate shows "Required Amount: Entity" (price
  minus the customer's entity's own share: 100 - 40% = 60) before "Required Amount: Customer" (100). The test reads the
  Customer box by name and checks the Entity box.
- The commission list page shows "No data found" until filtered; the test reads the saved setting back through the
  app's own setting data instead.

## Open

- Only Percentage, All Plan and Service, and one 10/20/30/40 split are covered. Flat, Service Wise, Plan Wise and dummy
  commission values other than 0 are not.
- Commission "Edit Status" and the effective date range (an expired setting) are not covered.
- Same open points as the own-entity flow (renew Action By "-", log reasons stored empty).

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
