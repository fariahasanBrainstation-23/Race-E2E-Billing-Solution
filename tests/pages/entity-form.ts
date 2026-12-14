import { type Page, expect } from '@playwright/test';

/** Steps shared by the entity create forms (own entity, sub-reseller and so on). */
export class EntityForm {
  constructor(protected readonly page: Page) {}

  /** A field on the open tab. Tabs reuse names: "type" is Entity Type on one tab and Document type on another. */
  field(controlName: string) {
    return this.page.locator(`[role="tabpanel"][aria-hidden="false"] [formcontrolname="${controlName}"]`);
  }

  async select(controlName: string, option: string) {
    const field = this.field(controlName);
    // Some forms preset a value, e.g. Billing Type: Prepaid. Nothing to do then.
    const current = field.locator('.ant-select-selection-item').first();
    if ((await current.count()) && (await current.innerText()).trim() === option) return;
    await field.locator('.ant-select').first().click();
    // Long lists can be searched. Short ones, such as Billing Type, are read-only.
    const search = field.locator('input').first();
    if (await search.isEditable()) await search.fill(option);
    // Exact match: "BDNIC" must not select "BDNIC 1".
    await this.options().getByText(option, { exact: true }).click();
    await expect(field).toContainText(option);
  }

  /** The options of the open dropdown. */
  options() {
    return this.page.locator('.cdk-overlay-container .ant-select-item-option:visible');
  }

  async next() {
    await this.page.getByRole('button', { name: 'Next', exact: true }).click();
  }

  async expectTab(name: string) {
    await expect(this.page.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
  }

  /** Goes through the later tabs without input, checking each one opens. */
  async passTabs(tabs: string[]) {
    for (const tab of tabs) {
      await this.next();
      await this.expectTab(tab);
    }
  }
}
