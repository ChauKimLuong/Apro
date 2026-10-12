import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import './build-form-builder-fixture.mjs';

const root = fileURLToPath(new URL('../test-results/builder/', import.meta.url));
const chrome = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
].find((p) => p && existsSync(p));
assert.ok(chrome, 'Set CHROME_PATH for browser checks');
const server = createServer(async (request, response) => {
  try {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    const file = path.resolve(root, '.' + pathname);
    if (!file.startsWith(root)) {
      response.writeHead(403).end();
      return;
    }
    response.setHeader(
      'content-type',
      file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html',
    );
    response.end(await readFile(file));
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
try {
  const scenarioIndex = process.argv.indexOf('--scenario');
  const scenarios =
    scenarioIndex >= 0 ? [process.argv[scenarioIndex + 1]] : ['general', 'overflow'];
  for (const scenario of scenarios) {
    const { stdout } = await promisify(execFile)(
      chrome,
      [
        '--headless',
        '--disable-gpu',
        '--window-size=1440,1000',
        '--dump-dom',
        '--virtual-time-budget=20000',
        `--user-data-dir=${path.join(root, 'chrome-test')}`,
        `http://127.0.0.1:${server.address().port}/builder-fields.html?test=${scenario}`,
      ],
      { timeout: 30000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
    );
    const match = stdout.match(/data-builder-report="([^"]+)"/);
    assert.ok(match, 'Builder must render and finish the interaction checks');
    const report = JSON.parse(match[1].replaceAll('&quot;', '"').replaceAll('&amp;', '&'));
    assert.equal(report.ok, true, report.error);
    console.log(`${report.checks.length} builder ${scenario} browser checks passed.`);
  }
} finally {
  server.close();
}
