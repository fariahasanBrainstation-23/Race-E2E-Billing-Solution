/**
 * The environments the tests can run on, and which one this run uses.
 *
 * - Passwords are NOT here (this repository is public). Every login lives in the git-ignored
 *   .env file, as <ENV>_USERNAME and <ENV>_PASSWORD, e.g. UAT_USERNAME, STG_PASSWORD.
 * - The environment is chosen with TEST_ENV (in .env, or for one run:
 *   $env:TEST_ENV="stg"; npm run test:own-entity-purchase). Default: uat.
 * - Anything that differs per environment (address, head office, company) goes in `environments`
 *   below, so the tests themselves never need to know where they run.
 */
import fs from 'fs';
import path from 'path';

// Load .env once, before anything reads it. Values already set in the shell win.
const envFile = path.resolve(__dirname, '..', '..', '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

export interface Environment {
  /** Shown in the report. */
  label: string;
  /** The site, without a trailing slash. */
  url: string;
  /** Company used for every entity and customer the tests create. */
  company: string;
  /** The company head office: own-entity money lands here; level 1 of a partner chain. */
  headOffice: { eid: string; name: string };
}

export const environments = {
  uat: {
    label: 'UAT',
    url: 'https://uat-bss.race.net.bd',
    company: 'Brainstation 23',
    headOffice: { eid: 'EID25000003', name: 'Brainstation Head Office' },
  },
  stg: {
    label: 'Staging',
    url: 'https://bss-stg.orbitbd.net',
    // TODO: not checked on staging yet. Confirm the company and its head office (name and EID).
    company: 'Brainstation 23',
    headOffice: { eid: '', name: 'Brainstation Head Office' },
  },
} satisfies Record<string, Environment>;

export type EnvironmentName = keyof typeof environments;

export const envName = (process.env.TEST_ENV || 'uat').toLowerCase() as EnvironmentName;
if (!(envName in environments)) {
  throw new Error(`TEST_ENV="${process.env.TEST_ENV}" is not known. Use one of: ${Object.keys(environments).join(', ')}.`);
}

/** The environment this run uses. */
export const env: Environment = environments[envName];

const prefix = envName.toUpperCase();

/**
 * The login for this run, from .env. For UAT the older E2E_USERNAME / E2E_PASSWORD still work.
 * Read when needed (not at load), so listing tests works without a login.
 */
export function credentials(): { username: string; password: string; keys: string } {
  const legacy = envName === 'uat';
  const username = process.env[`${prefix}_USERNAME`] || (legacy ? process.env.E2E_USERNAME : '') || '';
  const password = process.env[`${prefix}_PASSWORD`] || (legacy ? process.env.E2E_PASSWORD : '') || '';
  return { username, password, keys: `${prefix}_USERNAME and ${prefix}_PASSWORD` };
}

/** The logged-in user's name, as the app shows it in Action By. */
export const loginUser = () => credentials().username;

/** Saved login files, one set per environment so a UAT session is never used on staging. */
export const authFiles = {
  storageState: `playwright/.auth/${envName}-super-admin.json`,
  session: `playwright/.auth/${envName}-super-admin-session.json`,
};

/** The head office, or a clear error if it is not filled in for this environment yet. */
export function headOfficeFor(): { eid: string; name: string } {
  if (!env.headOffice.eid) {
    throw new Error(`The head office EID for ${env.label} is not set. Fill headOffice in tests/config/environments.ts.`);
  }
  return env.headOffice;
}
