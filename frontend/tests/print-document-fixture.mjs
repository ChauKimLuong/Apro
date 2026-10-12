import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import './build-document-fixture.mjs';

const run = promisify(execFile);
const root = fileURLToPath(new URL('../test-results/documents/', import.meta.url));
const chrome = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((candidate) => candidate && existsSync(candidate));
if (!chrome) throw new Error('Set CHROME_PATH to Chromium/Chrome/Edge to check document printing.');
const args = [
  '--headless',
  '--disable-gpu',
  '--no-pdf-header-footer',
  `--user-data-dir=${path.join(root, 'chrome-print-test')}`,
];
const server = createServer(async (request, response) => {
  try {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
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
  const port = server.address().port;
  const { stdout } = await run(
    chrome,
    [...args, '--dump-dom', '--virtual-time-budget=5000', `http://127.0.0.1:${port}/?testprint=1`],
    { timeout: 30000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
  );
  const match = stdout.match(/data-print-report="([^"]+)"/);
  assert.ok(match, 'Production print helper must prepare an isolated document');
  const report = JSON.parse(match[1].replaceAll('&quot;', '"').replaceAll('&amp;', '&'));
  assert.deepEqual(report, {
    papers: 1,
    toolbar: false,
    title: 'Phiếu giao nhận hàng hóa',
    tableRows: 6,
    hasStyles: true,
  });
  console.log('Browser print isolation passed: correct document, styles and rows; no app toolbar.');
  for (const name of [
    'short',
    'long',
    'formal',
    'business',
    'band',
    'geometric',
    'frame',
    'geometric-long',
    'economy',
    'economy-override',
    'color-override',
    'leave-half',
    ...['leave', 'purchase', 'travel'].flatMap((kind) =>
      ['short', 'long', 'economy'].map((variant) => `${kind}-${variant}`),
    ),
  ]) {
    await run(
      chrome,
      [
        ...args,
        `--print-to-pdf=${path.join(root, name + '.pdf')}`,
        pathToFileURL(path.join(root, name + '.html')).href,
      ],
      { timeout: 30000, windowsHide: true },
    );
  }
  const { stdout: result } = await run(
    process.env.PYTHON || 'python',
    [fileURLToPath(new URL('./document-pdf.py', import.meta.url))],
    { windowsHide: true },
  );
  console.log(result.trim());
  const { stdout: businessResult } = await run(
    process.env.PYTHON || 'python',
    [fileURLToPath(new URL('./business-document-pdf.py', import.meta.url))],
    { windowsHide: true },
  );
  console.log(businessResult.trim());
  const { stdout: galleryResult } = await run(
    process.env.PYTHON || 'python',
    [fileURLToPath(new URL('./build-document-gallery.py', import.meta.url))],
    { windowsHide: true },
  );
  console.log(galleryResult.trim());
} finally {
  server.close();
}
