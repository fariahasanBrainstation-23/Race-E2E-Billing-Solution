import fs from 'fs';
import { test as base, expect, type Page } from '@playwright/test';
import { attachAppErrors, watchAppErrors } from './support/friendly-errors';
import { authFiles } from './config/environments';

/** The saved login tokens, one file per environment. */
export const sessionFile = authFiles.session;

/**
 * Closes the app's notification popups, which cover the page. Playwright checks
 * for them before every action and assertion, so this works whenever they appear.
 */
export async function closeNotificationPopups(page: Page) {
  for (const [text, button] of [
    ['Notifications are blocked', 'Ok'],
    ['Failed to subscribe to notifications', 'Ok'],
    ['Notification Permission Request', 'Allow'],
  ]) {
    const popup = page.getByRole('dialog').filter({ hasText: text });
    await page.addLocatorHandler(popup, async () => {
      await popup.getByRole('button', { name: button }).click();
    });
  }
}

/**
 * The app keeps its login tokens in sessionStorage, which Playwright's
 * storageState does not save. This fixture restores them before each page loads.
 */
export const test = base.extend({
  context: async ({ context, baseURL }, use) => {
    const session: Record<string, string> = JSON.parse(fs.readFileSync(sessionFile, 'utf-8'));
    await context.addInitScript(
      ({ session, origin }) => {
        if (window.location.origin !== origin) return;
        for (const [key, value] of Object.entries(session)) {
          if (window.sessionStorage.getItem(key) === null) window.sessionStorage.setItem(key, value);
        }
      },
      { session, origin: new URL(baseURL!).origin },
    );
    await use(context);
  },

  page: async ({ page }, use, testInfo) => {
    await closeNotificationPopups(page);
    await watchAppErrors(page); // server errors and error popups, for plain-language failures
    await use(page);
    await attachAppErrors(page, testInfo);
  },
});

export { expect };
