import { test, expect, type Page } from '@playwright/test';
import { closeNotificationPopups } from '../fixtures';
import { login } from '../login';
import { env, headOfficeFor, loginUser } from '../config/environments';
import { attachAppErrors, step, watchAppErrors } from '../support/friendly-errors';
import { saved } from '../support/save';
import { RunReport, runReport, type LedgerEntry } from '../support/run-report';
import { OwnEntityForm, ownEntityData, uniqueOwnEntityName } from '../pages/own-entity-form';
import { CustomerForm, customerData, uniqueCustomerName } from '../pages/customer-form';
import { CreditForm, creditData } from '../pages/credit-form';
import { ServiceForm, uniqueServiceName } from '../pages/service-form';
import { ServiceAssignmentForm } from '../pages/service-assignment-form';
import { PurchaseForm } from '../pages/purchase-form';
import {
  ExtendLogs,
  disconnectPage,
  extendPage,
  operationsData as ops,
  renewPage,
  renewReversalPage,
  suspendReactivePage,
} from '../pages/operations';
import { CustomerLedger, entityBalance, expectedChange, isoDate, round2, type LedgerRow } from '../pages/ledger';
import { LedgerBalances } from '../pages/ledger-balance';
import { PurchaseRecord } from '../pages/purchase-record';
import { extendLogStates, purchaseStates } from '../data/purchase-states';
import { OperationLogs } from '../pages/operation-logs';
import { operationLogs, renewStatusAfterReversal } from '../data/operation-logs';
import { companyHeadOffices, headOfficeLedger, headOfficeLedgerRules, ledgerRules, ledgerTitles, shouldShowLedger, showLedger, skipActionByCheck, type LedgerRule } from '../data/ledger-rules';

/**
 * Suite name. To rename the suite, change it here only.
 * Run it with: npx playwright test --grep "@Own-Entity-purchase"
 * Flow and open questions: docs/flows/own-entity-purchase.md
 */
const SUITE = 'Own-Entity-purchase';

test.describe(SUITE, { tag: `@${SUITE}` }, () => {
  test.beforeEach(async ({ page }) => {
    await closeNotificationPopups(page);
    await watchAppErrors(page); // records server errors and error popups for plain-language failures
  });

  test.afterEach(async ({ page }, testInfo) => {
    await attachAppErrors(page, testInfo); // on failure: everything the app said, as "app-errors"
    await runReport(page)?.finish(testInfo); // reports/<date>_<env>_<suite>/: PDF, Excel, screenshots
  });

  test('flow: own entity, customer, credit, OTT service, assignment, purchase, operations', async ({ page }) => {
    test.setTimeout(30 * 60_000); // operations may wait up to 5 min for UAT after a purchase; balance pictures add a few
    page.setDefaultTimeout(30_000); // a stuck step fails in 30s, not at the 10 min limit
    const entityName = uniqueOwnEntityName();
    const customerName = uniqueCustomerName();
    const serviceName = uniqueServiceName();
    let requiredAmount = 0;
    let customerSid = '';

    // Ledger checks: every step that moves money must add exactly the expected ledger rows.
    // Rules: tests/data/ledger-rules.ts
    let ledger!: CustomerLedger;
    let headLedger!: CustomerLedger;
    let balances!: LedgerBalances; // pictures of the balance fields for the run report
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const nextPeriod = new Date(now.getFullYear(), now.getMonth() + 1, now.getDate()); // 1-month calendar cycle
    // Billing Cycle 1 Month: per-day price = price / days in the month the operation starts.
    const daysInMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    const ledgerDates = { today: isoDate(today), periodStart: isoDate(nextPeriod) };
    const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
    const purchaseDates = {
      today: isoDate(today),
      periodEnd: isoDate(addDays(nextPeriod, -1)),
      renewEnd: isoDate(addDays(new Date(nextPeriod.getFullYear(), nextPeriod.getMonth() + 1, nextPeriod.getDate()), -1)),
    };
    let purchase!: PurchaseRecord;
    let logs!: OperationLogs;
    let renewLogId = 0;
    const user = loginUser();
    /**
     * Runs a save and checks the new entry it adds to its log page (Renew Log, Suspend and
     * Reactive Logs, ...): fixed values from data/operation-logs.ts plus `fields` from the flow.
     */
    const logCheck = async (step: keyof typeof operationLogs, fields: Record<string, string | number>, action: () => Promise<void>) => {
      const { log, fields: fixed } = operationLogs[step];
      const before = await logs.ids(log);
      await action();
      return logs.expectNewEntry(log, step, before, { ...fixed, actionByUser: user, ...fields });
    };
    // Purchase status after an operation (Active, Suspended, Disconnected...) and its billing dates.
    const stateCheck = (step: keyof typeof purchaseStates) => purchase.expectState(step, purchaseStates[step], purchaseDates);
    // The extension's Extend Logs entry: status, days, dates and price.
    const extendLogCheck = (step: keyof typeof extendLogStates) => {
      const days = parseInt(ops.extendDays, 10);
      return purchase.expectExtendLog(step, extendLogStates[step], days, isoDate(nextPeriod), isoDate(addDays(nextPeriod, days - 1)), extendAmount());
    };
    // Extended days start when the current period ends (nextPeriod), so that month's days count.
    const extendAmount = () => round2((parseInt(ops.extendDays, 10) * requiredAmount) / daysInMonth(nextPeriod));
    const monthName = (d: Date) => d.toLocaleString('en-GB', { month: 'long' });
    // Why each ledger amount is what it is; shown in failure messages.
    const amountWhy: Partial<Record<keyof typeof ledgerRules, () => string>> = {
      credit: () => 'the credit amount in tests/data/credit.ts',
      purchase: () => 'the Required Amount on Purchase & Activate, VAT included',
      renew: () => `price ${requiredAmount} x ${ops.renewFrequency} cycle(s)`,
      renewReversal: () => 'the renewed amount is returned',
      extend: () =>
        `${parseInt(ops.extendDays, 10)} days x ${requiredAmount} / ${daysInMonth(nextPeriod)} days in ${monthName(nextPeriod)}`,
      cancelExtend: () => 'the extend amount is returned',
      disconnect: () => 'full refund, because the service is disconnected on the purchase day',
    };
    const headBalance = () => entityBalance(page, headLedger.entity!.eid, headLedger.entity!.ledgerType);
    const ledgerCheck = async (step: keyof typeof ledgerRules, amount: number, action: () => Promise<void>) => {
      const before = await ledger.ids();
      const headBefore = await headLedger.ids();
      const customerBefore = await ledger.net(); // the customer's balance: all CR - all DR
      const headBalanceBefore = await headBalance();
      const headEid = headLedger.entity!.eid;
      const shotsBefore = await balances.take('before', step, new Map([[customerSid, customerBefore], [headEid, headBalanceBefore]]));
      const why = amountWhy[step]?.();
      const expected = (ledgerRules[step] as LedgerRule[]).map((rule) => ({ ...rule, amount, why }));
      const actionBy = skipActionByCheck.has(step) ? null : loginUser() || null;
      // The same amount mirrored on the company head office's ledger, as 100% commission.
      const headExpected = (headOfficeLedgerRules[step] as LedgerRule[]).map((rule) => ({ ...rule, amount, why }));
      let customerRows: LedgerRow[] = [];
      let headRows: LedgerRow[] = [];
      try {
        await action();
        customerRows = await ledger.expectNewRows(before, expected, ledgerDates, actionBy, ledgerTitles[step]);
        headRows = await headLedger.expectNewRows(headBefore, headExpected, ledgerDates, actionBy);
      } finally {
        // Run report: balances before and after, even when a check above failed.
        const customerAfter = await ledger.net().catch(() => null);
        const headBalanceAfter = await headBalance().catch(() => null);
        const shotsAfter = await balances.take('after', step, new Map([[customerSid, customerAfter], [headEid, headBalanceAfter]]));
        const rowsOf = (who: string, rows: LedgerRow[]): LedgerEntry[] =>
          rows.map((r) => ({ who, type: r.txnType, nature: r.txnNature, amount: r.txnAmount, date: r.postingDate, commission: r.commission }));
        transaction = report.transaction({
          step,
          amount,
          why,
          parties: [
            { who: `Customer ${customerSid} ${customerName}`, role: 'Customer', before: customerBefore, after: customerAfter, expected: expectedChange(expected), beforeShot: shotsBefore.get(customerSid), afterShot: shotsAfter.get(customerSid) },
            {
              who: `${env.headOffice.name} (${headLedger.entity!.eid})`,
              role: 'Head office, 100%',
              before: headBalanceBefore,
              after: headBalanceAfter,
              expected: expectedChange(headExpected),
              note: 'Head office balance also moves with other customers',
              beforeShot: shotsBefore.get(headEid),
              afterShot: shotsAfter.get(headEid),
            },
          ],
          rows: [...rowsOf('Customer', customerRows), ...rowsOf(env.headOffice.name, headRows)],
        });
      }
      // Optional: show the Ledger pages so you can watch them (SHOW_LEDGER=1, or showLedger.enabled):
      // the customer ledger, then the head office ledger, each with a screenshot in the run report.
      // A ledger with no new rows is not shown.
      if (shouldShowLedger(step)) {
        if (expected.length) {
          await ledger.show(showLedger.pauseMs, step);
          await ledger.pictureRows(customerRows, (area) => report.transactionShot(transaction, `${step}: customer ledger`, area));
        }
        if (headExpected.length) {
          await headLedger.show(showLedger.pauseMs, step);
          await headLedger.pictureRows(headRows, (area) => report.transactionShot(transaction, `${step}: head office ledger`, area));
        }
      }
    };
    let transaction!: ReturnType<RunReport['transaction']>;

    test.info().annotations.push({ type: 'environment', description: `${env.label} (${env.url})` });
    const report = new RunReport(page, SUITE); // reports/<date>_<env>_<suite>/
    headOfficeFor(); // stops at once if this environment's head office is not filled in

    await step(page, '1. Log in as Super Admin', async () => {
      await login(page);
    });

    await step(page, '2. Create an own entity with all fields', async () => {
      const form = new OwnEntityForm(page);
      await form.open();
      await form.fillAllFields(entityName); // values: tests/data/own-entity.ts
      await form.save();
      await form.expectListed(entityName);
      report.record('Own entity', `${entityName}, under ${ownEntityData.parent}`);
    });

    await step(page, '3. Create a customer under that entity', async () => {
      const form = new CustomerForm(page);
      await form.open();
      await form.fill(
        { company: ownEntityData.company, entityType: ownEntityData.entityType, name: entityName },
        customerName,
      ); // values: tests/data/customer.ts
      await saved(page, /\/customer$/, () => form.save());
      customerSid = await form.findSid(customerName);
      report.record('Customer', `${customerSid} ${customerName} (${customerData.mobileNumber}), under ${entityName}`);
      ledger = new CustomerLedger(page, customerSid);
      // Own entity: the money also lands on the company head office's ledger (rows for this customer).
      const headOffice = companyHeadOffices[ownEntityData.company];
      if (!headOffice) throw new Error(`Add the head office of "${ownEntityData.company}" to companyHeadOffices in tests/data/ledger-rules.ts`);
      headLedger = new CustomerLedger(page, customerSid, { ...headOfficeLedger, eid: headOffice.eid, from: isoDate(today) });
      balances = new LedgerBalances(page, report, [
        { id: customerSid, name: 'Customer' },
        { id: headOffice.eid, name: 'Head office', ledgerType: headOfficeLedger.ledgerType },
      ]);
    });

    await step(page, '4. Credit the customer', async () => {
      const form = new CreditForm(page);
      await form.open();
      await form.fill(customerSid); // values: tests/data/credit.ts
      await ledgerCheck('credit', Number(creditData.amount), () =>
        saved(page, /\/transaction\/credit$/, () => form.save()),
      );
    });

    await step(page, '5. Create a non-ISP (OTT) service', async () => {
      const form = new ServiceForm(page);
      await form.open();
      await form.fill(serviceName); // values: tests/data/service.ts
      await saved(page, /\/billing\/service$/, () => form.save());
      report.record('Service', serviceName);
    });

    await step(page, '6. Assign the service to all entities', async () => {
      const form = new ServiceAssignmentForm(page);
      await form.open();
      await form.assignToAll(serviceName);
      await saved(page, /\/service\/update\/entity$/, () => form.save());
    });

    await step(page, '7. Purchase the service for the customer', async () => {
      const form = new PurchaseForm(page);
      await form.open();
      await form.chooseCustomer(customerSid);
      expect(await form.customerBalance()).toBe(Number(creditData.amount));
      await form.addService(serviceName);
      requiredAmount = await form.requiredAmount();
      await ledgerCheck('purchase', requiredAmount, () => saved(page, /\/purchase\/create\//, () => form.create()));
      purchase = new PurchaseRecord(page, customerSid, serviceName);
      await stateCheck('purchase');
      const purchaseCode = (await purchase.get()).purchaseCode;
      logs = new OperationLogs(page, customerSid, purchaseCode);
      report.record('Purchase', `${purchaseCode}, price ${requiredAmount} (VAT included)`);
    });

    await step(page, 'Balance = credit minus price (VAT included)', async () => {
      const form = new PurchaseForm(page);
      await form.open();
      await form.chooseCustomer(customerSid);
      await expect
        .poll(() => form.customerBalance(), { timeout: 30_000 })
        .toBe(Number(creditData.amount) - requiredAmount);
    });

    await step(page, '8. Renew the service', async () => {
      const form = renewPage(page);
      await form.open(customerSid);
      const before = await form.balance();
      await form.pick(serviceName);
      await form.field('renewFrequency').locator('input').fill(ops.renewFrequency);
      const renewed = { billingStartDate: ledgerDates.periodStart, billingEndDate: purchaseDates.renewEnd, purchasePrice: requiredAmount * Number(ops.renewFrequency) };
      await ledgerCheck('renew', requiredAmount * Number(ops.renewFrequency), () =>
        logCheck('renew', renewed, () => saved(page, /\/purchase\/renew\//, () => form.press('Renew'))).then((e) => {
          renewLogId = e.id;
        }),
      );
      await stateCheck('renew');
      await form.open(customerSid);
      await expect.poll(() => form.balance(), { timeout: 30_000 }).toBe(before - requiredAmount * Number(ops.renewFrequency));
    });

    await step(page, '9. Reverse the renewal', async () => {
      const form = renewReversalPage(page);
      await form.open(customerSid);
      const before = await form.balance();
      await form.pick(serviceName);
      await form.select('reason', ops.renewReversalReason);
      const reversed = { billingStartDate: ledgerDates.periodStart, billingEndDate: purchaseDates.renewEnd, reversalAmount: requiredAmount * Number(ops.renewFrequency) };
      await ledgerCheck('renewReversal', requiredAmount * Number(ops.renewFrequency), async () => {
        await logCheck('renewReversal', reversed, () => saved(page, /\/purchase\/renew-reversal\//, () => form.press('Reverse Renewal')));
      });
      // The reversed renewal is no longer in force on the Renew Log.
      await logs.expectEntry('renew', 'renewReversal', renewLogId, 'status', renewStatusAfterReversal);
      await stateCheck('renewReversal');
      await form.open(customerSid);
      await expect.poll(() => form.balance(), { timeout: 30_000 }).toBe(before + requiredAmount * Number(ops.renewFrequency));
    });

    await step(page, '10. Suspend the service', async () => {
      const form = suspendReactivePage(page);
      await form.open(customerSid);
      await form.pick(serviceName);
      await form.select('reason', ops.suspendReason);
      await ledgerCheck('suspend', 0, async () => {
        await logCheck('suspend', {}, () => saved(page, /\/purchase\/suspend\//, () => form.press('Suspend')));
      });
      await stateCheck('suspend');
    });

    await step(page, '11. Reactivate the service', async () => {
      const form = suspendReactivePage(page);
      await form.open(customerSid);
      await form.pick(serviceName);
      await form.select('reason', ops.reactivateReason);
      await ledgerCheck('reactivate', 0, async () => {
        await logCheck('reactivate', {}, () => saved(page, /\/purchase\/reactive\//, () => form.press('Reactive')));
      });
      await stateCheck('reactivate');
    });

    await step(page, '12. Extend the service', async () => {
      const form = extendPage(page);
      await form.open(customerSid);
      await form.pick(serviceName);
      await form.select('days', ops.extendDays);
      await form.select('reason', ops.extendReason);
      // Extend is charged per day: days x price / days in the month the extension starts, 2 decimals.
      await ledgerCheck('extend', extendAmount(), () => saved(page, /\/purchase\/extend\//, () => form.press('Extend')));
      await extendLogCheck('extend');
    });

    await step(page, '13. Cancel the extension from Extend Logs', async () => {
      const logs = new ExtendLogs(page);
      await logs.open();
      await logs.startCancel(customerSid, serviceName);
      await ledgerCheck('cancelExtend', extendAmount(), () =>
        saved(page, /\/purchase\/log\/cancel\/extend\//, () => logs.confirmCancel()),
      );
      await logs.expectCancelled(customerSid, serviceName);
      await extendLogCheck('cancelExtend');
    });

    await step(page, '14. Disconnect the service', async () => {
      const form = disconnectPage(page);
      await form.open(customerSid);
      await form.pick(serviceName);
      await form.select('reason', ops.disconnectReason);
      // Same-day disconnect with Auto Adjust refunds the full price.
      await ledgerCheck('disconnect', requiredAmount, async () => {
        await logCheck('disconnect', { adjustedAmount: requiredAmount }, () =>
          saved(page, /\/purchase\/disconnect\//, () => form.press('Disconnect')),
        );
      });
      await stateCheck('disconnect');
    });

    await step(page, 'Ledger total = Customer Balance', async () => {
      const form = disconnectPage(page);
      await form.open(customerSid);
      await ledger.expectTotalEquals(await form.balance());
    });

    await step(page, 'Head office ledger matches the customer ledger', async () => {
      // Everything the customer paid (all rows except the credit top-up) is mirrored on the head office.
      const customerSpent = -(await ledger.net(ledgerRules.credit.map((r) => r.type)));
      const headOffice = await headLedger.net();
      await test.step(`Head office net ${headOffice.toFixed(2)} = customer spend ${customerSpent.toFixed(2)}`, () => {
        expect
          .soft(headOffice, `Head office ledger total for ${customerSid} should equal what the customer paid, ${customerSpent.toFixed(2)}`)
          .toBeCloseTo(customerSpent, 2);
      });
    });

    test.info().annotations.push(
      { type: 'own entity', description: entityName },
      { type: 'customer', description: `${customerSid} ${customerName} (${customerData.mobileNumber})` },
      { type: 'service', description: serviceName },
      { type: 'required amount', description: String(requiredAmount) },
    );
  });
});
