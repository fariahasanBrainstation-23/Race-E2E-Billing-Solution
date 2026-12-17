import { type Page, type TestInfo, chromium, test } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { env, envName } from '../config/environments';
import { runReportSettings } from '../data/run-report';

/**
 * Run report for one flow: screenshots, balances before and after every transaction, and the
 * result, saved in its own folder that later runs never overwrite:
 *
 *   reports/2026-12-14_15-22_UAT_Subreseller-purchase/
 *     Run report.pdf   the overall document (cover, summary, steps, transactions, failure)
 *     balances.xlsx    the same numbers as sheets, for filtering
 *     summary.md       short text summary
 *     screenshots/     every screenshot in the report
 *     html-report/     the Playwright report (copied at the end of the run)
 *     video.webm       only when the run failed
 *
 * reports/ is git-ignored: it holds real data from the environment.
 * Settings: tests/data/run-report.ts
 */

export interface Shot {
  label: string;
  file: string; // path inside the run folder, e.g. screenshots/03-purchase.jpg
}

export interface StepEntry {
  title: string;
  status: 'passed' | 'failed' | 'problems';
  seconds: number;
  error?: string;
  shots: Shot[];
}

/** A picture of a balance field on the Ledger page, and the number it showed. */
export interface BalanceShot {
  shot: Shot | null;
  shown: number | null;
  /** Why there is no picture. */
  problem?: string;
}

/** One person's or entity's balance around a transaction. */
export interface PartyBalance {
  who: string;
  role: string;
  before: number | null;
  after: number | null;
  /** Expected change: + for money in (CR), - for money out (DR). */
  expected: number;
  note?: string;
  /** The Ledger page's balance field before and after. */
  beforeShot?: BalanceShot;
  afterShot?: BalanceShot;
}

export interface LedgerEntry {
  who: string;
  type: string;
  nature: string;
  amount: number;
  date: string;
  commission?: string | null;
}

export interface TransactionEntry {
  step: string;
  /** The numbered flow step it belongs to, e.g. "11. Renew the service". */
  flowStep: string;
  amount: number;
  why?: string;
  parties: PartyBalance[];
  rows: LedgerEntry[];
  shots: Shot[];
}

/** Height of the window while a step screenshot is taken. */
const TALL = 960;

const reports = new WeakMap<Page, RunReport>();

/** The run report of this page, if the flow started one. */
export function runReport(page: Page): RunReport | undefined {
  return reports.get(page);
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const money = (n: number | null) => (n === null ? '-' : n.toFixed(2));
const signed = (n: number | null) => (n === null ? '-' : `${n > 0 ? '+' : ''}${n.toFixed(2)}`);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const stamp = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}_` +
  `${String(d.getHours()).padStart(2, '0')}-${String(d.getMinutes()).padStart(2, '0')}`;

export function changeOf(p: PartyBalance): number | null {
  return p.before === null || p.after === null ? null : r2(p.after - p.before);
}

export function partyOk(p: PartyBalance): boolean {
  const c = changeOf(p);
  return c !== null && Math.abs(c - p.expected) < 0.005;
}

export class RunReport {
  readonly folder: string;
  readonly startedAt = new Date();
  readonly records: [string, string][] = [];
  readonly steps: StepEntry[] = [];
  readonly transactions: TransactionEntry[] = [];
  private current: StepEntry | null = null;
  private shotCount = 0;

  constructor(readonly page: Page, readonly suite: string) {
    const base = path.resolve(__dirname, '..', '..', 'reports');
    let folder = path.join(base, `${stamp(this.startedAt)}_${envName.toUpperCase()}_${suite}`);
    for (let i = 2; fs.existsSync(folder); i++) folder = path.join(base, `${stamp(this.startedAt)}_${envName.toUpperCase()}_${suite}_${i}`);
    this.folder = folder;
    fs.mkdirSync(path.join(folder, 'screenshots'), { recursive: true });
    reports.set(page, this);
    // Lets the end-of-run reporter copy the HTML report and the failure video into the folder.
    test.info().annotations.push({ type: 'run report', description: folder });
  }

  /** Adds a line to the report's summary, e.g. ("Customer", "SID2612012855 E2E Customer ..."). */
  record(label: string, value: string) {
    const at = this.records.findIndex(([l]) => l === label);
    if (at >= 0) this.records[at] = [label, value];
    else this.records.push([label, value]);
  }

  /** Screenshot of the page now, saved in the run folder and attached to the HTML report. */
  async shot(label: string): Promise<Shot | null> {
    // Taller than the normal window, so tables low on the page are not cut off.
    const size = this.page.viewportSize();
    const resize = async (height: number) => {
      if (size && size.height < TALL) await this.page.setViewportSize({ width: size.width, height }).catch(() => {});
    };
    await resize(TALL);
    const shot = await this.pageShot(this.page, label);
    await resize(size?.height ?? TALL);
    if (shot) this.current?.shots.push(shot);
    return shot;
  }

  /** Screenshot of any tab (or part of it), without adding it to the current step. */
  async pageShot(page: Page, label: string, clip?: { x: number; y: number; width: number; height: number }): Promise<Shot | null> {
    try {
      const n = String(++this.shotCount).padStart(2, '0');
      const name = `${n}-${label.replace(/[^\w.-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 60)}.jpg`;
      const file = path.join('screenshots', name);
      await page.screenshot({
        path: path.join(this.folder, file),
        type: 'jpeg',
        quality: runReportSettings.screenshotQuality,
        // Never show a password, even as dots.
        mask: [page.locator('input[type="password"]')],
        clip,
        timeout: 10_000,
      });
      await test.info().attach(`screenshot: ${label}`, { path: path.join(this.folder, file), contentType: 'image/jpeg' });
      return { label, file };
    } catch (e) {
      console.log(`Screenshot "${label}" not taken: ${(e as Error).message.split('\n')[0]}`);
      return null;
    }
  }

  stepStarted(title: string) {
    this.current = { title, status: 'passed', seconds: 0, shots: [] };
    this.steps.push(this.current);
    return { errors: test.info().errors.length, at: Date.now() };
  }

  /** Called by step(): screenshot at the end of the step, and its result. */
  async stepEnded(started: { errors: number; at: number }, error?: string) {
    const entry = this.current;
    if (!entry) return;
    if (error || runReportSettings.stepScreenshots) await this.shot(`${entry.title}${error ? ' - FAILED' : ''}`);
    entry.seconds = Math.round((Date.now() - started.at) / 100) / 10;
    // Soft checks do not stop the step, but they do fail the test.
    const softErrors = test.info().errors.slice(started.errors).map((e) => (e.message ?? '').replace(/\u001b\[\d+m/g, '').split('\n')[0]);
    if (error) Object.assign(entry, { status: 'failed', error });
    else if (softErrors.length) Object.assign(entry, { status: 'problems', error: softErrors.join('\n') });
    this.current = null;
  }

  /** Balances before and after one transaction, with the ledger rows it added. */
  transaction(entry: Omit<TransactionEntry, 'flowStep' | 'shots'>): TransactionEntry {
    const t = { ...entry, flowStep: this.current?.title ?? '', shots: [] as Shot[] };
    this.transactions.push(t);
    return t;
  }

  /** A screenshot that belongs to a transaction (e.g. a ledger page). */
  async transactionShot(t: TransactionEntry, label: string, area?: { x: number; y: number; width: number; height: number }) {
    const shot = await this.pageShot(this.page, label, area);
    if (shot) t.shots.push(shot);
  }

  /** Writes the PDF, the Excel file and the summary. Called once, after the test. */
  async finish(testInfo: TestInfo) {
    const passed = testInfo.status === testInfo.expectedStatus;
    const status = passed ? 'PASSED' : testInfo.status === 'timedOut' ? 'FAILED (ran out of time)' : 'FAILED';
    const failure = testInfo.errors[0]?.message?.replace(/\u001b\[\d+m/g, '') ?? '';
    const info = {
      status,
      passed,
      seconds: Math.round((Date.now() - this.startedAt.getTime()) / 1000),
      failure,
    };
    for (const [what, write] of [
      ['balances.xlsx', () => this.writeExcel(info)],
      ['Run report.pdf', () => this.writePdf(info)],
      ['summary.md', () => this.writeSummary(info)],
    ] as const) {
      try {
        await write();
      } catch (e) {
        console.log(`Could not write ${what}: ${(e as Error).message.split('\n')[0]}`);
      }
    }
    console.log(`Run report: ${this.folder}`);
  }

  private meta(info: { status: string; seconds: number }): [string, string][] {
    return [
      ['Suite', this.suite],
      ['Result', info.status],
      ['Environment', `${env.label} (${env.url})`],
      ['Started', this.startedAt.toLocaleString('en-GB')],
      ['Duration', `${Math.floor(info.seconds / 60)} min ${info.seconds % 60} s`],
      ['Run by', os.userInfo().username],
      ['Report folder', this.folder],
    ];
  }

  private async writeExcel(info: { status: string; seconds: number }) {
    const book = new ExcelJS.Workbook();
    const sheet = (name: string, columns: [string, number][]) => {
      const s = book.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
      s.columns = columns.map(([header, width]) => ({ header, width }));
      s.getRow(1).font = { bold: true };
      s.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8EEF7' } };
      s.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
      return s;
    };
    const run = book.addWorksheet('Run');
    run.columns = [{ width: 18 }, { width: 90 }];
    for (const r of [...this.meta(info), ...this.records]) run.addRow(r).getCell(1).font = { bold: true };

    const balances = sheet('Balances', [
      ['Flow step', 34], ['Transaction', 14], ['Amount', 10], ['Who', 46], ['Role', 20],
      ['Before', 12], ['After', 12], ['Change', 12], ['Expected change', 16], ['OK', 6], ['Why', 60], ['Note', 40],
      ['Ledger page before', 18], ['Ledger page after', 18],
    ]);
    for (const t of this.transactions)
      for (const p of t.parties) {
        const row = balances.addRow([t.flowStep, t.step, t.amount, p.who, p.role, p.before, p.after, changeOf(p), p.expected, partyOk(p) ? 'Yes' : 'No', t.why ?? '', p.note ?? '', p.beforeShot?.shown ?? '', p.afterShot?.shown ?? '']);
        for (const c of [3, 6, 7, 8, 9, 13, 14]) row.getCell(c).numFmt = '0.00';
        if (!partyOk(p)) row.getCell(10).font = { bold: true, color: { argb: 'FFC00000' } };
      }

    const rows = sheet('Ledger rows', [['Flow step', 34], ['Transaction', 14], ['Who', 46], ['Type', 48], ['CR/DR', 7], ['Amount', 10], ['Posting date', 13], ['Commission', 11]]);
    for (const t of this.transactions)
      for (const r of t.rows) rows.addRow([t.flowStep, t.step, r.who, r.type, r.nature, r.amount, r.date, r.commission ?? '']).getCell(6).numFmt = '0.00';

    const steps = sheet('Steps', [['Step', 52], ['Result', 10], ['Seconds', 9], ['Problem', 100]]);
    for (const s of this.steps) {
      const row = steps.addRow([s.title, s.status === 'problems' ? 'problems' : s.status, s.seconds, s.error ?? '']);
      if (s.status !== 'passed') row.getCell(2).font = { bold: true, color: { argb: 'FFC00000' } };
    }
    await book.xlsx.writeFile(path.join(this.folder, 'balances.xlsx'));
  }

  private async writeSummary(info: { status: string; seconds: number; failure: string }) {
    const lines = [`# ${this.suite}: ${info.status}`, '', ...[...this.meta(info), ...this.records].map(([k, v]) => `- **${k}:** ${v}`), '', '## Steps', ''];
    for (const s of this.steps) lines.push(`- ${s.status === 'passed' ? 'OK' : s.status === 'failed' ? 'FAILED' : 'PROBLEMS'}  ${s.title} (${s.seconds} s)`);
    if (info.failure) lines.push('', '## What went wrong', '', '```', info.failure, '```');
    fs.writeFileSync(path.join(this.folder, 'summary.md'), lines.join('\n') + '\n');
  }

  private image(shot: Shot, caption = true) {
    const data = fs.readFileSync(path.join(this.folder, shot.file)).toString('base64');
    return `<figure><img src="data:image/jpeg;base64,${data}">${caption ? `<figcaption>${esc(shot.label)}</figcaption>` : ''}</figure>`;
  }

  private async writePdf(info: { status: string; passed: boolean; seconds: number; failure: string }) {
    const okMark = (ok: boolean) => (ok ? '<span class="ok">&#10003;</span>' : '<span class="bad">&#10007;</span>');
    const stepMark = (s: StepEntry) => (s.status === 'passed' ? okMark(true) : s.status === 'failed' ? okMark(false) : '<span class="warn">!</span>');
    const keyValues = (rows: [string, string][]) => `<table class="kv">${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>`;
    const failedStep = this.steps.find((s) => s.status === 'failed');
    const problems = this.transactions.flatMap((t) => t.parties.filter((p) => !partyOk(p)).map((p) => ({ t, p })));

    // The Ledger page's balance field, before and after, side by side.
    const balanceCell = (when: string, s: BalanceShot | undefined, expected: number | null) => {
      if (!s?.shot) return `<div class="half muted">${when}: no picture${s?.problem ? ` (${esc(s.problem)})` : ''}</div>`;
      const differs = s.shown !== null && expected !== null && !(Math.abs(s.shown - expected) < 0.005);
      return (
        `<div class="half"><div class="when">${when}: <b>${money(s.shown)}</b>${differs ? ` <span class="bad">differs from ${money(expected)}</span>` : ''}</div>` +
        `${this.image(s.shot, false)}</div>`
      );
    };
    const balancePictures = (t: TransactionEntry) => {
      const pairs = t.parties.filter((p) => p.beforeShot || p.afterShot);
      if (!pairs.length) return '';
      return (
        '<h4>Balance on the Ledger page, before and after</h4>' +
        pairs
          .map((p) => `<div class="pair"><div class="who">${esc(p.who)}</div><div class="halves">${balanceCell('Before', p.beforeShot, p.before)}${balanceCell('After', p.afterShot, p.after)}</div></div>`)
          .join('')
      );
    };

    const transactions = this.transactions
      .map((t) => {
        const parties = t.parties
          .map(
            (p) =>
              `<tr class="${partyOk(p) ? '' : 'row-bad'}"><td>${esc(p.who)}</td><td>${esc(p.role)}</td><td class="n">${money(p.before)}</td>` +
              `<td class="n">${money(p.after)}</td><td class="n">${signed(changeOf(p))}</td><td class="n">${signed(p.expected)}</td>` +
              `<td class="c">${okMark(partyOk(p))}</td></tr>${p.note ? `<tr><td colspan="7" class="note">${esc(p.note)}</td></tr>` : ''}`,
          )
          .join('');
        const rows = t.rows.length
          ? `<table><tr><th>Who</th><th>Type</th><th>CR/DR</th><th class="n">Amount</th><th>Posting date</th><th>Commission</th></tr>` +
            t.rows
              .map((r) => `<tr><td>${esc(r.who)}</td><td>${esc(r.type)}</td><td>${r.nature}</td><td class="n">${r.amount.toFixed(2)}</td><td>${r.date}</td><td>${esc(r.commission ?? '')}</td></tr>`)
              .join('') +
            '</table>'
          : '<p class="muted">No ledger rows added.</p>';
        return (
          `<section class="tx long"><h3>${esc(t.flowStep || t.step)}</h3>` +
          `<p><b>Transaction:</b> ${esc(t.step)} &nbsp; <b>Amount:</b> ${t.amount.toFixed(2)}${t.why ? ` &nbsp; <b>Why:</b> ${esc(t.why)}` : ''}</p>` +
          `<table><tr><th>Who</th><th>Role</th><th class="n">Before</th><th class="n">After</th><th class="n">Change</th><th class="n">Expected</th><th class="c">OK</th></tr>${parties}</table>` +
          `<h4>Ledger rows added</h4>${rows}` +
          balancePictures(t) +
          (t.shots.length ? `<h4>Ledger after the transaction</h4><div class="shots">${t.shots.map((s) => this.image(s)).join('')}</div>` : '') +
          '</section>'
        );
      })
      .join('');

    const stepShots = this.steps
      .filter((s) => s.shots.length)
      .map((s) => `<section class="tx"><h3>${stepMark(s)} ${esc(s.title)}</h3><div class="shots">${s.shots.map((x) => this.image(x)).join('')}</div></section>`)
      .join('');

    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
      body { font: 10.5pt/1.4 "Segoe UI", Arial, sans-serif; color: #1d2430; margin: 0; }
      h1 { font-size: 22pt; margin: 0 0 6px; } h2 { font-size: 14pt; border-bottom: 2px solid #d5dce6; padding-bottom: 4px; margin: 22px 0 10px; }
      h3 { font-size: 11.5pt; margin: 0 0 6px; } h4 { font-size: 10pt; margin: 10px 0 4px; color: #4a5566; }
      .badge { display: inline-block; padding: 4px 14px; border-radius: 4px; color: #fff; font-weight: 700; font-size: 13pt; }
      .pass { background: #1e7d3a; } .fail { background: #b42318; }
      table { border-collapse: collapse; width: 100%; margin: 4px 0 8px; font-size: 9pt; }
      th, td { border: 1px solid #d5dce6; padding: 3px 6px; text-align: left; vertical-align: top; }
      th { background: #eef2f7; } .n { text-align: right; white-space: nowrap; } .c { text-align: center; }
      .kv th { width: 22%; } .ok { color: #1e7d3a; font-weight: 700; } .bad { color: #b42318; font-weight: 700; } .warn { color: #b26b00; font-weight: 700; }
      .row-bad td { background: #fdecea; } .note { color: #6b7280; font-size: 8.5pt; } .muted { color: #6b7280; }
      .tx { break-inside: avoid-page; border: 1px solid #e3e8ef; border-radius: 6px; padding: 10px 12px; margin: 0 0 12px; }
      .shots { display: flex; flex-wrap: wrap; gap: 8px; } figure { margin: 0; width: calc(50% - 4px); break-inside: avoid; }
      img { width: 100%; border: 1px solid #d5dce6; } figcaption { font-size: 8pt; color: #4a5566; }
      pre { white-space: pre-wrap; background: #fdf3f2; border: 1px solid #f1c6c1; padding: 8px; font-size: 8.5pt; }
      .page { break-before: page; } h2, h3, h4 { break-after: avoid; } tr { break-inside: avoid; }
      .wide figure, .half figure { width: 100%; }
      .tx.long { break-inside: auto; } .pair { break-inside: avoid; margin: 0 0 8px; } .who { font-size: 8.5pt; font-weight: 600; }
      .halves { display: flex; gap: 8px; } .half { width: calc(50% - 4px); } .when { font-size: 8.5pt; }
    </style></head><body>
      <h1>${esc(this.suite)} run report</h1>
      <p><span class="badge ${info.passed ? 'pass' : 'fail'}">${esc(info.status)}</span></p>
      ${keyValues(this.meta(info))}
      <h2>Summary</h2>
      ${this.records.length ? keyValues(this.records) : '<p class="muted">Nothing was created before the run stopped.</p>'}
      <p><b>Steps:</b> ${this.steps.filter((s) => s.status === 'passed').length} of ${this.steps.length} passed.
         <b>Transactions:</b> ${this.transactions.length}, balance problems: ${problems.length}.</p>
      ${
        info.passed
          ? ''
          : `<h2>What went wrong</h2>${failedStep ? `<p><b>Step:</b> ${esc(failedStep.title)}</p>` : ''}<pre>${esc(info.failure || failedStep?.error || 'Unknown')}</pre>` +
            (failedStep?.shots.length ? `<div class="shots wide">${failedStep.shots.slice(-1).map((s) => this.image(s)).join('')}</div>` : '') +
            '<p class="muted">The video of the run is video.webm in the report folder.</p>'
      }
      ${problems.length ? `<h2>Balance problems</h2><table><tr><th>Step</th><th>Who</th><th class="n">Change</th><th class="n">Expected</th></tr>${problems.map(({ t, p }) => `<tr class="row-bad"><td>${esc(t.flowStep)}</td><td>${esc(p.who)}</td><td class="n">${signed(changeOf(p))}</td><td class="n">${signed(p.expected)}</td></tr>`).join('')}</table>` : ''}
      <h2>Steps</h2>
      <table><tr><th class="c">OK</th><th>Step</th><th class="n">Seconds</th><th>Problem</th></tr>
        ${this.steps.map((s) => `<tr><td class="c">${stepMark(s)}</td><td>${esc(s.title)}</td><td class="n">${s.seconds}</td><td>${esc(s.error?.split('\n')[0] ?? '')}</td></tr>`).join('')}
      </table>
      <div class="page"></div>
      <h2>Balances before and after each transaction</h2>
      <p class="muted">Change = After - Before. Expected = the ledger rows the transaction should add (CR +, DR -). A busy head office can also move because of other users' customers.</p>
      ${transactions || '<p class="muted">No transactions were run.</p>'}
      ${stepShots ? `<div class="page"></div><h2>Screenshots of each step</h2>${stepShots}` : ''}
    </body></html>`;

    fs.writeFileSync(path.join(this.folder, 'Run report.html'), html);
    // A separate headless browser: page.pdf() does not work in a headed run.
    const browser = await chromium.launch();
    try {
      const pdfPage = await browser.newPage();
      await pdfPage.setContent(html, { waitUntil: 'load' });
      await pdfPage.pdf({
        path: path.join(this.folder, 'Run report.pdf'),
        format: 'A4',
        printBackground: true,
        margin: { top: '14mm', bottom: '14mm', left: '12mm', right: '12mm' },
        displayHeaderFooter: true,
        headerTemplate: '<span></span>',
        footerTemplate: `<div style="font-size:7pt;width:100%;padding:0 12mm;color:#6b7280;display:flex;justify-content:space-between"><span>${esc(this.suite)} - ${esc(env.label)} - ${esc(this.startedAt.toLocaleString('en-GB'))}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
      });
    } finally {
      await browser.close();
    }
    fs.rmSync(path.join(this.folder, 'Run report.html'));
  }
}
