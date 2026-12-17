import { type Page, type TestInfo, test } from '@playwright/test';
import { runReport } from './run-report';

/**
 * Plain-language failure messages for every flow.
 *
 * 1. watchAppErrors(page) records what the app said: failed server answers (HTTP 4xx/5xx) with
 *    their message, and the text of error popups and toasts.
 * 2. step(page, title, body) runs a report step. If it fails, the error is rewritten as:
 *      Step "8. Renew the service" failed.
 *      What went wrong: could not find button "Renew" within 30 s ...
 *      What the app said: PUT purchase/renew/SID... -> HTTP 400 "Insufficient balance"
 *      Details: <original Playwright message>
 * 3. attachAppErrors(page, testInfo) adds everything the app said during a failed test to the report.
 */

export interface AppError {
  at: number;
  kind: 'server' | 'popup';
  text: string;
}

const watched = new WeakMap<Page, AppError[]>();

/** Error popups and toasts in this app (ng-zorro). Notification-permission popups are ignored. */
const POPUP_SELECTOR =
  '.ant-modal-confirm-error, .ant-modal-confirm-warning, .ant-modal-confirm, .ant-message-error, .ant-message-warning, .ant-notification-notice-error, .ant-form-item-explain-error';
const IGNORED_POPUPS = /notification|subscribe/i;

/** Pulls the app's message out of a server answer: {"message": "..."} or similar, else the start of the body. */
export function serverMessage(body: string): string {
  try {
    const json = JSON.parse(body);
    const found = [json?.message, json?.error?.message, json?.errorMessage, json?.error_description, json?.detail, json?.error, json?.errors?.[0]?.message]
      .find((v) => typeof v === 'string' && v.trim());
    if (found) return found.trim();
  } catch {
    /* not JSON */
  }
  return body.replace(/\s+/g, ' ').trim().slice(0, 200);
}

export function appErrors(page: Page): AppError[] {
  return watched.get(page) ?? [];
}

export async function watchAppErrors(page: Page) {
  if (watched.has(page)) return;
  const errors: AppError[] = [];
  watched.set(page, errors);

  page.on('response', async (response) => {
    const url = new URL(response.url());
    if (response.status() < 400 || !/\/myrace-|\/api\//.test(url.pathname)) return;
    let body = '';
    try {
      body = await response.text();
    } catch {
      /* body no longer available */
    }
    const path = url.pathname.replace(/^.*\/api\/v\d+\/(billing\/)?/, '');
    errors.push({
      at: Date.now(),
      kind: 'server',
      text: `${response.request().method()} ${path} -> HTTP ${response.status()} "${serverMessage(body)}"`,
    });
  });

  // Report popups and toasts from inside the page as they appear (nothing is clicked).
  await page.exposeBinding('__e2eReportPopup', (_source, text: string) => {
    if (!IGNORED_POPUPS.test(text)) errors.push({ at: Date.now(), kind: 'popup', text });
  });
  await page.addInitScript((selector) => {
    const seen = new WeakSet<Element>();
    const report = () => {
      for (const el of Array.from(document.querySelectorAll(selector))) {
        if (seen.has(el)) continue;
        const text = (el as HTMLElement).innerText?.replace(/\s+/g, ' ').trim();
        if (!text) continue;
        seen.add(el);
        (window as unknown as { __e2eReportPopup?: (t: string) => void }).__e2eReportPopup?.(text.replace(/ (Ok|OK|Cancel)$/, ''));
      }
    };
    new MutationObserver(report).observe(document, { childList: true, subtree: true });
  }, POPUP_SELECTOR);
}

/** "getByRole('button', { name: 'Renew' })" -> 'button "Renew"', and similar, for readable messages. */
export function describeLocator(locator: string): string {
  return locator
    .replace(/getByRole\('(\w+)', \{ name: '([^']*)'[^}]*\}\)/g, '$1 "$2"')
    .replace(/getByRole\('(\w+)'\)/g, '$1')
    .replace(/getBy(Label|Text|Placeholder|Title)\('([^']*)'[^)]*\)/g, (_m, kind: string, v: string) => `${kind.toLowerCase()} "${v}"`)
    .replace(/locator\('([^']*)'\)/g, '"$1"')
    .replace(/\.(first|last)\(\)/g, '')
    .replace(/\.nth\((\d+)\)/g, ' (item $1)')
    .replace(/\.filter\(\{ hasText: ([^}]*) \}\)/g, ' containing $1')
    .replace(/\./g, ' > ');
}

/** Turns a Playwright error into one plain sentence; returns null when it is already plain. */
export function explain(message: string): string | null {
  const first = message.split('\n')[0];
  const seconds = (ms: string) => `${Math.round(Number(ms) / 1000)} s`;

  if (/net::ERR_|ECONNREFUSED|ENOTFOUND|ERR_NAME_NOT_RESOLVED/.test(message))
    return 'Could not reach UAT (network error). Check the connection or whether UAT is up.';

  // An action (click, fill, ...) waited for an element that never became usable.
  let m = message.match(/(?:locator|page)\.(\w+): Timeout (\d+)ms exceeded[\s\S]*?waiting for (.+)/);
  if (m) {
    const [, action, ms, target] = m;
    const what = describeLocator(target.trim());
    if (/element is not (visible|enabled|stable)|intercepts pointer events/.test(message))
      return `${what} was on the page but could not be used for ${action} within ${seconds(ms)} (covered or disabled).`;
    return `Could not find ${what} within ${seconds(ms)} to ${action}. The page may have changed, or UAT is slow.`;
  }

  // An expect on the page, e.g. expect(locator).toBeVisible() failed.
  m = message.match(/expect\((?:locator|page)\)\.(not\.)?(\w+)\(([^)]*)\) failed/);
  if (m) {
    const [, not, matcher] = m;
    const locator = message.match(/Locator: (.+)/)?.[1];
    const expected = message.match(/Expected(?: pattern| string| substring)?: (.+)/)?.[1];
    const received = message.match(/Received(?: string)?: (.+)/)?.[1];
    const timeout = message.match(/Timeout: (\d+)ms/)?.[1];
    const what = locator ? describeLocator(locator.trim()) : 'the page';
    const verb = matcher.replace(/^to/, '').replace(/([A-Z])/g, ' $1').trim().toLowerCase();
    let text = `Expected ${what} ${not ? 'not ' : ''}to ${verb}`;
    if (expected) text += ` ${expected}`;
    if (received && !/<element\(s\) not found>/.test(received)) text += `, but it was ${received}`;
    else if (received) text += ', but it was not on the page';
    if (timeout) text += ` (waited ${seconds(timeout)})`;
    return text + '.';
  }

  // A plain value check with our own message, e.g. "renew: purchase status".
  m = message.match(/^(?:Error: )?(.+)\n[\s\S]*?Expected[^:]*: (.+)\nReceived[^:]*: (.+)/);
  if (m) return `${m[1]}: expected ${m[2]}, but got ${m[3]}.`;

  if (/Test timeout of \d+ms exceeded/.test(first)) return 'The test ran out of time.';
  return null;
}

function cleanError(e: unknown): Error {
  return e instanceof Error ? e : new Error(String(e));
}

/**
 * A named report step that, if it fails, explains why in plain words and lists what the
 * app said during the step. Use it for the numbered steps of a flow.
 */
export async function step<T>(page: Page, title: string, body: () => Promise<T>): Promise<T> {
  const startedAt = Date.now();
  const report = runReport(page); // run report: a screenshot at the end of each step, and its result
  try {
    return await test.step(title, async () => {
      const started = report?.stepStarted(title);
      try {
        const result = await body();
        if (started) await report!.stepEnded(started);
        return result;
      } catch (e) {
        if (started) await report!.stepEnded(started, cleanError(e).message.replace(/\u001b\[\d+m/g, '').split('\n')[0]);
        throw e;
      }
    });
  } catch (e) {
    const error = cleanError(e);
    if ((error as { friendly?: boolean }).friendly) throw error; // already explained by an inner step
    const original = error.message.replace(/\u001b\[\d+m/g, '');
    const said = appErrors(page).filter((a) => a.at >= startedAt - 1_000);
    const plain = explain(original);
    const lines = [`Step "${title}" failed.`, `What went wrong: ${plain ?? original.split('\n')[0]}`];
    if (said.length) lines.push(`What the app said:\n${said.map((a) => `  - ${a.text}`).join('\n')}`);
    else lines.push('What the app said: nothing (no error from the server and no error popup).');
    if (plain) lines.push(`Details:\n${original}`);
    else if (original.includes('\n')) lines.push(`Details:\n${original.split('\n').slice(1).join('\n')}`);
    const friendly = new Error(lines.join('\n'));
    friendly.stack = lines.join('\n') + '\n' + (error.stack ?? '').split('\n').filter((l) => /^\s+at /.test(l)).join('\n');
    (friendly as { friendly?: boolean }).friendly = true;
    throw friendly;
  }
}

/** On failure, attaches everything the app said during the test to the report as "app-errors". */
export async function attachAppErrors(page: Page, testInfo: TestInfo) {
  if (testInfo.status === testInfo.expectedStatus) return;
  const errors = appErrors(page);
  const body = errors.length
    ? errors.map((a) => `${new Date(a.at).toLocaleTimeString()}  [${a.kind}] ${a.text}`).join('\n')
    : 'The app reported no server errors and showed no error popups during this test.';
  await testInfo.attach('app-errors', { body, contentType: 'text/plain' });
}
