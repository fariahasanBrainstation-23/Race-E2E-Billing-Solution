import { type Page, expect, test } from '@playwright/test';
import { credentials, env } from './config/environments';

/** Where the app shows a login problem (toast, form error, alert or dialog). */
const LOGIN_ERROR =
  '.ant-message-error, .ant-message-notice, .ant-notification-notice, .ant-form-item-explain-error, [role="alert"], nz-modal-container';

/** Logs in through the login page with this environment's account from .env. */
export async function login(page: Page) {
  const { username, password, keys } = credentials();
  if (!username || !password) {
    throw new Error(`Set ${keys} in the .env file to run on ${env.label}.`);
  }

  await page.goto('/auth/login');
  await page.getByLabel('Username').fill(username);
  // Typed through the page instead of fill(), so the report shows "Enter password" and never the password itself.
  await test.step('Enter password (hidden)', async () => {
    await page.getByLabel('Password').evaluate((input: HTMLInputElement, value) => {
      input.focus();
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, password);
  });
  await page.getByRole('button', { name: 'Log In' }).click();

  // UAT can be slow to respond after login. Wait for either the app to open or a login error.
  await test.step('Wait for login result', async () => {
    const error = page.locator(LOGIN_ERROR).filter({ hasText: /\S/ }).first();
    const result = await Promise.race([
      page.waitForURL((url) => !/\/auth\/login/.test(url.pathname), { timeout: 30_000 }).then(() => 'ok' as const),
      error.waitFor({ state: 'visible', timeout: 30_000 }).then(() => 'error' as const),
    ]).catch(() => 'timeout' as const);

    if (result === 'error') {
      const message = (await error.innerText()).replace(/\s+/g, ' ').trim();
      throw new Error(
        `Login failed for user "${username}". The app said: "${message}". ` +
          `Check ${keys} in the .env file.`,
      );
    }
    if (result === 'timeout') {
      throw new Error(
        `Login did not finish within 30 s for user "${username}" and the app showed no error. ` +
          'UAT may be slow or down; see the screenshot at the bottom of this test.',
      );
    }
  });
  await expect(page.getByRole('navigation', { name: 'Main navigation menu' })).toBeVisible({ timeout: 30_000 });
}
