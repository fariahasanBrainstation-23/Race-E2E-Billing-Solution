# MyOrbit BSS billing: E2E tests

Playwright tests that run complete billing flows in the browser and check every balance, ledger row and log.

| Suite | What it does | Details |
|---|---|---|
| Own-Entity-purchase | Creates an own entity, customer and OTT service, then runs credit, purchase, renew, renew reversal, suspend, reactivate, extend, cancel extend and disconnect | [own-entity-purchase.md](docs/flows/own-entity-purchase.md) |
| Subreseller-purchase | The same operations for a customer under head office > reseller > subreseller 1 > subreseller 2, with the commission of all 4 levels | [subreseller-purchase.md](docs/flows/subreseller-purchase.md) |

**Each run saves real records in the chosen environment.**

## Set up once

You need [Node.js](https://nodejs.org) 22 or newer and Git. The commands are for PowerShell.

```powershell
git clone https://github.com/fariahasanBrainstation-23/Race-E2E-Billing-Solution.git
```

```powershell
cd Race-E2E-Billing-Solution
```

The suites are on this branch until it is merged into `main`:

```powershell
git checkout e2e/own-entity-and-subreseller-suites
```

```powershell
npm install
```

```powershell
npx playwright install chromium
```

```powershell
Copy-Item .env.example .env
```

Open `.env` and fill in your own Super Admin login (`UAT_USERNAME`, `UAT_PASSWORD`). Never commit `.env` and never write a password in any other file.

## Run the suites

Run these from the project folder.

Own entity purchase:

```powershell
npm run test:own-entity-purchase
```

Subreseller purchase:

```powershell
npm run test:subreseller-purchase
```

Both, one after the other:

```powershell
npm run test:all
```

### Watch it in the browser

```powershell
npm run test:own-entity-purchase -- --headed
```

```powershell
npm run test:subreseller-purchase -- --headed
```

### Choose the environment

`TEST_ENV` in `.env` picks the environment: `uat` or `stg`. Staging also needs its login in `.env` and its head office EID in `tests/config/environments.ts`.

## See the results

Open the folder with all run reports:

```powershell
Invoke-Item reports
```

Each run has its own folder, `reports/<date>_<time>_<ENV>_<suite>/`:

- `Run report.pdf`: result, records created, and for each transaction the balances of the customer and every entity before and after, with pictures of the Ledger page
- `balances.xlsx`: the same numbers as a spreadsheet
- `screenshots/`, `html-report/`, `summary.md`, and `video.webm` when a run failed

`reports/` is not uploaded to GitHub, because it holds real data from the environment.

Open the Playwright report of the last run:

```powershell
npx playwright show-report
```
