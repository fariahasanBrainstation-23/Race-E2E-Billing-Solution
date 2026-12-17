import fs from 'fs';
import { test as setup, expect } from '@playwright/test';
import { closeNotificationPopups, sessionFile } from './fixtures';
import { login } from './login';
import { authFiles } from './config/environments';

const authFile = authFiles.storageState;

setup('log in as Super Admin', async ({ page }) => {
  await closeNotificationPopups(page);
  await login(page);

  await page.context().storageState({ path: authFile });
  const session = await page.evaluate(() => ({ ...window.sessionStorage }));
  expect(Object.keys(session)).toContain('access_token');
  fs.writeFileSync(sessionFile, JSON.stringify(session));
});
