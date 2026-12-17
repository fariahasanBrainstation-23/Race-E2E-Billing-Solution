import fs from 'node:fs';
import path from 'node:path';
import type { FullResult, Reporter, TestCase, TestResult } from '@playwright/test/reporter';

/**
 * End of the run: copies the HTML report into each flow's run report folder, and the video of
 * a failed run. Listed after the html reporter in playwright.config.ts, so the HTML report is
 * already written when this runs.
 */
export default class RunReportCopier implements Reporter {
  private runs: { folder: string; video?: string }[] = [];

  /** Prints only a line at the end, so Playwright still adds its usual terminal output. */
  printsToStdio() {
    return false;
  }

  onTestEnd(test: TestCase, result: TestResult) {
    const folder = result.annotations.concat(test.annotations).find((a) => a.type === 'run report')?.description;
    if (!folder) return;
    const video = result.status === test.expectedStatus ? undefined : result.attachments.find((a) => a.name === 'video' && a.path)?.path;
    this.runs.push({ folder, video });
  }

  async onEnd(_result: FullResult) {
    const html = path.resolve(__dirname, '..', '..', 'playwright-report');
    for (const { folder, video } of this.runs) {
      try {
        if (!fs.existsSync(folder)) continue;
        if (fs.existsSync(html)) fs.cpSync(html, path.join(folder, 'html-report'), { recursive: true });
        if (video && fs.existsSync(video)) fs.copyFileSync(video, path.join(folder, 'video.webm'));
        console.log(`Run report saved: ${folder}`);
      } catch (e) {
        console.log(`Could not finish the run report in ${folder}: ${(e as Error).message}`);
      }
    }
  }
}
