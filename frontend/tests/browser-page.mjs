import { spawn } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

// Device emulation avoids Chromium's minimum desktop window width in mobile checks.
export async function captureBrowserPage(chrome, url, output, viewport) {
  const [width, height] = viewport.split(',').map(Number);
  const profile = path.join(output, `chrome-emulated-${width}`);
  await mkdir(profile, { recursive: true });
  const activePort = path.join(profile, 'DevToolsActivePort');
  await rm(activePort, { force: true });
  const child = spawn(chrome, ['--headless', '--disable-gpu', '--no-first-run',
    '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'],
  { windowsHide: true, stdio: 'ignore' });
  let socket;
  const wait = () => new Promise((resolve) => setTimeout(resolve, 50));
  try {
    let port;
    for (let i = 0; i < 200; i++) {
      try { port = (await readFile(activePort, 'utf8')).split('\n')[0]; break; } catch { await wait(); }
    }
    if (!port) throw new Error('Chromium debugging port did not open');
    const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const page = pages.find((page) => page.type === 'page');
    socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
    let id = 0;
    const pending = new Map();
    socket.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (!pending.has(message.id)) return;
      const { resolve, reject, timer } = pending.get(message.id);
      clearTimeout(timer);
      pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const next = ++id;
      const timer = setTimeout(() => { pending.delete(next); reject(new Error('CDP timeout: ' + method)); }, 10000);
      pending.set(next, { resolve, reject, timer });
      socket.send(JSON.stringify({ id: next, method, params }));
    });
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 768 });
    await send('Page.navigate', { url });
    let report;
    for (let i = 0; i < 300; i++) {
      const result = await send('Runtime.evaluate', { expression: 'document.body?.dataset.audit', returnByValue: true });
      report = result.result?.value;
      if (report) break;
      await wait();
    }
    if (!report) throw new Error('Browser interactions did not finish');
    await send('Runtime.evaluate', { expression: 'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))', awaitPromise: true });
    const screenshot = await send('Page.captureScreenshot', { format: 'png' });
    const scenario = new URL(url).searchParams.get('scenario');
    await writeFile(path.join(output, `${scenario}-${width}.png`), Buffer.from(screenshot.data, 'base64'));
    const result = await send('Runtime.evaluate', { expression: 'document.documentElement.outerHTML', returnByValue: true });
    return { stdout: result.result.value };
  } finally {
    socket?.close();
    child.kill();
  }
}
