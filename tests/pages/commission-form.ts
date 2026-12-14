import { type Page, expect } from '@playwright/test';

/** Commission Settings > Partners Invoice > Add New ("Create Partner Invoice Commission"). */
export class PartnerCommissionForm {
  constructor(readonly page: Page) {}

  async open() {
    await this.page.goto('/commission-settings/partner/add');
    await expect(this.page.getByText('Create Partner Invoice Commission')).toBeVisible({ timeout: 15_000 });
  }

  private select(control: string) {
    return this.page.locator(`[formcontrolname="${control}"]`);
  }

  private async choose(control: string, option: string) {
    const field = this.select(control);
    await field.locator('nz-select, .ant-select').first().click();
    await this.page.locator('.cdk-overlay-container .ant-select-item-option:visible').getByText(option, { exact: true }).click();
    await expect(field).toContainText(option);
  }

  /** Picks the entity; the Commission Hierarchy then lists it and all its ancestors. */
  async chooseEntity(name: string, eid: string) {
    const input = this.select('entity').locator('input').first();
    await input.click();
    await input.pressSequentially(name, { delay: 20 });
    await this.page.locator('.cdk-overlay-container nz-auto-option').filter({ hasText: eid }).first().click({ timeout: 15_000 });
    await expect(this.hierarchyRow(name)).toBeVisible({ timeout: 15_000 });
  }

  async chooseCategory(category: string) {
    await this.choose('commissionCategory', category);
  }

  async chooseConfigurationType(type: string) {
    await this.choose('commissionConfigurationType', type);
  }

  /** Effective Date From (dd-mm-yyyy). */
  async setDateFrom(ddmmyyyy: string) {
    const input = this.select('effectiveDateFrom').locator('input').first();
    await input.click();
    await input.fill(ddmmyyyy);
    await input.press('Enter');
    await expect(input).toHaveValue(ddmmyyyy);
  }

  /** "Continue": no end date. */
  async setNoEndDate() {
    const box = this.page.locator('label[formcontrolname="noEndDate"]');
    const input = box.locator('input[type="checkbox"]');
    if (!(await input.isChecked())) await box.click();
    await expect(input).toBeChecked();
  }

  hierarchyRow(entityName: string) {
    return this.page.locator('tr, .ant-row').filter({ hasText: /Level \d/ }).filter({ hasText: entityName }).last();
  }

  /** Levels listed in the Commission Hierarchy, top first, e.g. ["Level 1 Brainstation Head Office", ...]. */
  async hierarchy(): Promise<{ level: number; name: string }[]> {
    const rows = this.page.locator('tbody tr').filter({ hasText: /^\s*Level \d/ });
    const texts = await rows.allInnerTexts();
    return texts.map((t) => {
      const m = t.trim().match(/^Level (\d+)\s+(.+?)\s*(%|$)/s)!;
      return { level: Number(m[1]), name: m[2].split('\n')[0].trim() };
    });
  }

  /** Types the Actual and Dummy commission for one level. */
  async setCommission(entityName: string, actual: number, dummy: number) {
    const inputs = this.hierarchyRow(entityName).locator('input');
    await inputs.nth(0).fill(String(actual));
    await inputs.nth(1).fill(String(dummy));
    await expect(inputs.nth(0)).toHaveValue(String(actual));
  }

  async submit() {
    await this.page.getByRole('button', { name: 'Submit', exact: true }).click();
  }

  /**
   * Reads the saved setting back from UAT and checks it: the entity, category, configuration
   * type, dates and every level's Actual and Dummy commission.
   */
  async expectSaved(entityCode: string, expected: {
    category: string;
    configurationType: string;
    effectiveFrom: string;
    levels: { entityCode: string; actual: number; dummy: number }[];
  }) {
    type Setting = {
      id: number; entityCode: string; commissionCategory: string; commissionConfigurationType: string;
      effectiveFrom: string; noEndDate: boolean; status: string;
      partnerCommissionLevels?: { entityCode: string; actualCommissionValue: number; dummyCommissionValue: number }[];
    };
    const get = (path: string) =>
      this.page.evaluate(async (u) => {
        const r = await fetch(u, {
          headers: { Authorization: `${sessionStorage.getItem('token_type') || 'Bearer'} ${sessionStorage.getItem('access_token')}` },
        });
        return { status: r.status, body: await r.text() };
      }, `/myrace-master-billing/api/v1/billing/external/entity/partner-commission/setting/${path}`);
    let found: Setting | undefined;
    await expect
      .poll(async () => {
        const list = await get('all?pageNumber=0&pageSize=50&sortBy=id&sortOrder=DESC');
        found = (JSON.parse(list.body).data as Setting[]).find((x) => x.entityCode === entityCode);
        return !!found;
      }, { timeout: 30_000, message: `A Partner Invoice Commission setting for ${entityCode} should exist after Submit` })
      .toBe(true);
    const detail = JSON.parse((await get(`find/${found!.id}`)).body) as Setting;
    const types: Record<string, string> = { 'All Plan and Service': 'ALL_PLAN_SERVICE', 'Service Wise': 'SERVICE_WISE', 'Plan Wise': 'PLAN_WISE' };
    expect.soft(detail.commissionCategory, 'Commission Category').toBe(expected.category.toUpperCase());
    expect.soft(detail.commissionConfigurationType, 'Configuration Type').toBe(types[expected.configurationType] ?? expected.configurationType);
    expect.soft(detail.effectiveFrom, 'Effective Date From').toBe(expected.effectiveFrom);
    expect.soft(detail.noEndDate, 'Continue (no end date)').toBe(true);
    expect.soft(detail.status, 'Status').toBe('ACTIVE');
    expect
      .soft(
        (detail.partnerCommissionLevels ?? []).map((l) => ({ entityCode: l.entityCode, actual: l.actualCommissionValue, dummy: l.dummyCommissionValue })),
        'Actual and Dummy commission per level',
      )
      .toEqual(expected.levels);
  }
}
