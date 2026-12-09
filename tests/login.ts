import { type Page, expect } from '@playwright/test';

/** Logs in through the login page with the account from .env. */
export async function login(page: Page) {
  const username = process.env.E2E_USERNAME;
  const password = process.env.E2E_PASSWORD;
  if (!username || !password) {
    throw new Error('Set E2E_USERNAME and E2E_PASSWORD in the .env file.');
  }

  await page.goto('/auth/login');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log In' }).click();

  // UAT can be slow to respond after login.
  await expect(page).not.toHaveURL(/\/auth\/login/, { timeout: 30_000 });
  await expect(page.getByRole('navigation', { name: 'Main navigation menu' })).toBeVisible({ timeout: 30_000 });
}
