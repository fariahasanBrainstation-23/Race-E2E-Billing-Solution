import { type Page, expect } from '@playwright/test';
import { EntityForm } from './entity-form';
import { type PartnerEntityData } from '../data/subreseller-chain';

const API = '/myrace-master-billing/api/v1/billing/';

/** Which partner form: Reseller or Sub Reseller. They share the same fields. */
export type PartnerKind = 'reseller' | 'subReseller';

const KIND = {
  reseller: {
    path: '/entity-management/reseller',
    openButton: 'Create Reseller',
    heading: 'Create Reseller Entity',
    saveButton: 'Create Reseller Entity',
    apiType: 'RESELLER',
  },
  subReseller: {
    path: '/entity-management/sub-reseller',
    openButton: 'Create Sub Reseller',
    heading: 'Create Sub Reseller Entity',
    saveButton: 'Create Sub Reseller Entity',
    apiType: 'SUB_RESELLER',
  },
} as const;

/** An entity in the chain, as the tests use it. */
export interface ChainEntity {
  eid: string;
  name: string;
  level: number;
}

/** Entity Management > Reseller / Sub Reseller: the create form and its list. */
export class PartnerEntityForm extends EntityForm {
  constructor(page: Page, readonly kind: PartnerKind) {
    super(page);
  }

  private get k() {
    return KIND[this.kind];
  }

  async open() {
    await this.page.goto(this.k.path);
    await this.page.getByRole('button', { name: this.k.openButton }).click({ timeout: 15_000 });
    await expect(this.page.getByRole('heading', { name: this.k.heading })).toBeVisible({ timeout: 15_000 });
  }

  /** Tab 1, the fields the form requires; the other tabs are passed without input. */
  async fill(name: string, parent: string, d: PartnerEntityData) {
    await this.select('companyCode', d.company);
    await this.select('businessDivision', d.businessDivision);
    await this.select('type', d.entityType);
    await this.select('parentEid', parent);
    await this.field('name').locator('input').fill(name);
    if (d.mobileNumber) await this.field('phone').locator('input').fill(d.mobileNumber);
    if (d.email) await this.field('email').locator('input').fill(d.email);
    await this.select('divisionCode', d.division);
    await this.select('districtCode', d.district);
    await this.select('thanaCode', d.thana);
    if (d.address) await this.field('address').locator('input, textarea').first().fill(d.address);
    await this.select('billingType', d.billingType);
    await this.select('billingCycle', d.billingCycle);
    await this.passTabs(['Documents & Compliance', 'Financial & Wallet', 'Salesperson', 'Communication & Metadata']);
  }

  async save() {
    await this.page.getByRole('button', { name: this.k.saveButton }).click();
  }

  /** After saving: the list shows the entity once, Active, under its parent. */
  async expectListed(name: string, parent: string) {
    await expect(this.page).toHaveURL(new RegExp(`${this.k.path}$`), { timeout: 15_000 });
    await this.page.getByRole('textbox', { name: 'Quick Search' }).fill(name);
    const row = this.page.getByRole('row').filter({ hasText: name });
    await expect(row, `${name} should be listed once`).toHaveCount(1, { timeout: 15_000 });
    await expect(row.getByRole('cell', { name: 'Active', exact: true }), `${name} should be Active`).toBeVisible();
    await expect(row, `${name} should show its parent ${parent}`).toContainText(parent);
  }

  /** Reads the new entity's ID and commission level from the app's entity search. */
  async find(name: string): Promise<ChainEntity> {
    const found = await this.page.evaluate(
      async (u) => {
        const r = await fetch(u, {
          headers: { Authorization: `${sessionStorage.getItem('token_type') || 'Bearer'} ${sessionStorage.getItem('access_token')}` },
        });
        return { status: r.status, body: await r.text() };
      },
      `${API}entity/summary-list?searchText=${encodeURIComponent(name)}&types=${this.k.apiType}&pageNumber=0&pageSize=20`,
    );
    if (found.status !== 200) throw new Error(`Looking up "${name}" failed (${found.status}): ${found.body.slice(0, 200)}`);
    const e = (JSON.parse(found.body).data as { eid: string; name: string; commissionLevelValue: number }[]).find((x) => x.name === name);
    if (!e) throw new Error(`"${name}" was saved but the entity search does not return it.`);
    return { eid: e.eid, name: e.name, level: e.commissionLevelValue };
  }
}
