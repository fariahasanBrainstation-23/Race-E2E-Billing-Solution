import { defineConfig, devices } from '@playwright/test';

/* Loads .env and picks the environment (TEST_ENV: uat or stg). See tests/config/environments.ts. */
import { authFiles, env } from './tests/config/environments';

/**
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig({
  testDir: './tests',
  /* Run tests in files in parallel */
  fullyParallel: true,
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* Retry on CI only */
  retries: process.env.CI ? 2 : 0,
  /* Opt out of parallel tests on CI. */
  workers: process.env.CI ? 1 : undefined,
  /* Reporter to use. See https://playwright.dev/docs/test-reporters */
  /* The HTML report, then the run report copier (tests/support/run-report-reporter.ts), which copies
     it into each flow's folder in reports/ next to the PDF and Excel run report. */
  reporter: [['html'], ['./tests/support/run-report-reporter.ts']],
  /* Shared settings for all the projects below. See https://playwright.dev/docs/api/class-testoptions. */
  use: {
    /* Base URL to use in actions like `await page.goto('')`. */
    baseURL: `${env.url}/auth/login`,

    /* Allow browser notifications, which the app asks for after login. */
    permissions: ['notifications'],
    /* The app signs up for push messages through its service worker; that fails in the test
       browser and shows "Failed to subscribe to notifications" at random moments. Blocking the
       service worker stops the sign-up quietly. Turn this off to test push notifications. */
    serviceWorkers: 'block',

    /* Collect trace when retrying the failed test. See https://playwright.dev/docs/trace-viewer */
    trace: 'on-first-retry',
  },

  /* Configure projects for major browsers */
  projects: [
    /* Logs in once and saves the session. Tracing is off to keep the password out of traces. */
    {
      name: 'setup',
      testMatch: /.*\.setup\.ts/,
      use: { ...devices['Desktop Chrome'], trace: 'off' },
    },

    /* One browser only, so each run creates one set of records. */
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        storageState: authFiles.storageState,
      },
      dependencies: ['setup'],
    },

    /* Test suites. Each flow logs in through the login page itself. */
    {
      name: 'suites',
      testMatch: /suites[\\/].*\.flow\.ts/,
      /* Video only kept when a flow fails; it is copied into the run report folder. */
      use: { ...devices['Desktop Chrome'], trace: 'off', video: 'retain-on-failure' },
    },

    /* Test against mobile viewports. */
    // {
    //   name: 'Mobile Chrome',
    //   use: { ...devices['Pixel 5'] },
    // },
    // {
    //   name: 'Mobile Safari',
    //   use: { ...devices['iPhone 12'] },
    // },

    /* Test against branded browsers. */
    // {
    //   name: 'Microsoft Edge',
    //   use: { ...devices['Desktop Edge'], channel: 'msedge' },
    // },
    // {
    //   name: 'Google Chrome',
    //   use: { ...devices['Desktop Chrome'], channel: 'chrome' },
    // },
  ],

  /* Run your local dev server before starting the tests */
  // webServer: {
  //   command: 'npm run start',
  //   url: 'http://localhost:3000',
  //   reuseExistingServer: !process.env.CI,
  // },
});
