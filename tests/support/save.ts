import { type Page, expect, test } from '@playwright/test';
import { serverMessage } from './friendly-errors';

/** Runs a save (POST or PUT) and checks the server accepted it (2xx). Shown as "Save: <endpoint>". */
export async function saved(page: Page, endpoint: RegExp, save: () => Promise<void>) {
  const name = endpoint.source.replace(/\\\//g, '/').replace(/^\/|\/$|\$$/g, '').replace(/\/$/, '');
  await test.step(`Save: ${name}`, () => saveAndCheck(page, endpoint, save));
}

export async function saveAndCheck(page: Page, endpoint: RegExp, save: () => Promise<void>) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) => r.request().method() !== 'GET' && endpoint.test(new URL(r.url()).pathname),
      { timeout: 30_000 },
    ),
    save(),
  ]);
  const verdict = response.ok()
    ? `UAT accepted the save (HTTP ${response.status()})`
    : `UAT rejected the save of ${new URL(response.url()).pathname.replace(/^.*\/api\/v\d+\/(billing\/)?/, '')} ` +
      `(HTTP ${response.status()}): "${serverMessage(await response.text())}"`;
  expect(response.ok(), verdict).toBeTruthy();
}
