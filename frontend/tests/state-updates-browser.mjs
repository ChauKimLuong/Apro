import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { captureBrowserPage } from './browser-page.mjs';

const frontend = fileURLToPath(new URL('..', import.meta.url));
const output = path.join(frontend, 'test-results/state-updates');
const chrome = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
].find((candidate) => candidate && existsSync(candidate));
assert.ok(chrome, 'Set CHROME_PATH for state update browser checks');
await mkdir(output, { recursive: true });
await build({
  entryPoints: [path.join(frontend, 'tests/state-updates-fixture.tsx')],
  bundle: true,
  loader: { '.webp': 'dataurl' },
  outfile: path.join(output, 'fixture.js'),
  jsx: 'automatic',
  tsconfig: path.join(frontend, 'tsconfig.json'),
  define: { 'process.env': '{}', 'process.env.NODE_ENV': '"production"' },
  plugins: [
    {
      name: 'fixture-next',
      setup(builder) {
        builder.onResolve({ filter: /^next\/(navigation|dynamic|link)$/ }, (args) => ({
          path: args.path,
          namespace: 'fixture-next',
        }));
        builder.onLoad({ filter: /.*/, namespace: 'fixture-next' }, (args) => ({
          loader: 'js',
          resolveDir: frontend,
          contents:
            args.path === 'next/navigation'
              ? `import {useMemo,useSyncExternalStore} from 'react';
const subscribe=fn=>{window.addEventListener('popstate',fn);return ()=>window.removeEventListener('popstate',fn)};
const read=()=>location.pathname+location.search;
const navigate=(href,replace)=>{history[replace?'replaceState':'pushState']({},'',href);dispatchEvent(new PopStateEvent('popstate'))};
const router={push:href=>navigate(href,false),replace:href=>navigate(href,true),refresh(){},prefetch(){}};
export const useRouter=()=>router;
export const usePathname=()=>{const scenario=new URLSearchParams(location.search).get('scenario');return scenario==='notifications'?'/notifications':scenario==='roles'?'/roles':scenario==='filters'?'/forms':'/workflows'};
export const useSearchParams=()=>{const url=useSyncExternalStore(subscribe,read,read);return useMemo(()=>new URLSearchParams(url.split('?')[1]||''),[url])};`
              : args.path === 'next/dynamic'
                ? `import { createElement, lazy, Suspense } from 'react';
export default (load) => {
  if (new URLSearchParams(location.search).get('scenario') !== 'workflow-layout') return () => null;
  const Component = lazy(() => load().then(component => ({ default: component })));
  return (props) => createElement(Suspense, null, createElement(Component, props));
};`
                : 'import {createElement} from "react";export default function Link(p){return createElement("a",p,p.children)}',
        }));
      },
    },
  ],
});

const server = createServer(async (request, response) => {
  try {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    if (pathname === '/fixture.js' || pathname === '/fixture.css') {
      response.setHeader('Content-Type', pathname.endsWith('.js') ? 'text/javascript' : 'text/css');
      response.end(await readFile(path.join(output, pathname.slice(1))));
    } else {
      response.setHeader('Content-Type', 'text/html; charset=utf-8');
      response.end(
        '<!doctype html><html lang="vi" style="--font-orva: Segoe UI"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"></head><body><div id="root"></div><script src="/fixture.js"></script></body></html>',
      );
    }
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const failures = [];
try {
  const scenarios = [
    'notifications',
    'workflow',
    'workflow-layout',
    'mobile-controls',
    'roles',
    'resources',
    'guard',
    'filters',
    'decision',
    'request-recovery',
    'template-picker',
    'draft-form', 'draft-form-new', 'draft-workflow', 'template-review',
  ];
  const selectedScenario = process.argv.indexOf('--scenario');
  for (const scenario of selectedScenario >= 0 ? [process.argv[selectedScenario + 1]] : scenarios) {
    try {
      const url = `http://127.0.0.1:${server.address().port}/?scenario=${scenario}&form=form-1&theme=${process.env.TEST_THEME || 'light'}`;
      const fixtureUrl = scenario === 'request-recovery' ? url + '&template=recovery-form' : url;
      const viewport = scenario === 'mobile-controls' ? '390,844' : process.env.TEST_VIEWPORT;
      const { stdout } = viewport
        ? await captureBrowserPage(chrome, fixtureUrl, output, viewport)
        : await promisify(execFile)(
        chrome,
        [
          '--headless',
          '--disable-gpu',
          '--window-size=' + (process.env.TEST_VIEWPORT || '1440,1000'),
          '--screenshot=' + path.join(output, scenario + '.png'),
          '--dump-dom',
          '--virtual-time-budget=10000',
          '--user-data-dir=' + path.join(output, 'chrome-' + scenario),
          fixtureUrl,
        ],
        { windowsHide: true, timeout: 30000, maxBuffer: 4 * 1024 * 1024 },
      );
      const match = stdout.match(/data-audit="([^"]+)"/);
      assert.ok(match, `${scenario}: interaction checks must finish`);
      const report = JSON.parse(match[1].replaceAll('&quot;', '"').replaceAll('&amp;', '&'));
      assert.ok(!report.error, report.error);
      console.log(JSON.stringify(report));
      if (scenario === 'notifications') {
        assert.equal(report.initialReads, 1, 'Menu and page share the initial request');
        assert.equal(report.pollReads, 1, 'One polling request updates both views');
        assert.equal(report.consistent, true, 'Polling must update both notification views');
        assert.equal(report.readStateSynced, true, 'Read state must update both views');
      } else if (scenario === 'workflow') {
        assert.equal(report.requestedSender, 'a');
        assert.equal(report.currentSender, 'b');
        assert.equal(report.staleResultVisible, false, 'Ignore simulation results for old input');
        assert.equal(
          report.currentResultVisible,
          true,
          'Accept simulation results for current input',
        );
      } else if (scenario === 'workflow-layout') {
        assert.equal(report.repeatedMovement, true);
        assert.equal(report.layoutPreserved, true);
      } else if (scenario === 'mobile-controls') {
        assert.equal(report.inertWhileOpen, true);
        assert.equal(report.focusWrapped, true);
        assert.equal(report.focusRestored, true);
        assert.equal(report.lateTime, true);
      } else if (scenario === 'resources') {
        assert.equal(report.abortedA, true);
        assert.equal(report.lateResponseIgnored, true);
        assert.equal(report.disabledCleared, true);
      } else if (scenario === 'guard') {
        assert.equal(report.readsBeforeConfirm, 0);
        assert.equal(report.cancelPreserved, true);
        assert.equal(report.confirmedReads, 1);
        assert.equal(report.warnsOnUnload, true);
        assert.equal(report.samePageAllowed, true);
        assert.equal(report.queryGuarded, true);
      } else if (scenario === 'filters') {
        assert.equal(report.resetPage, true);
        assert.equal(report.preservedQuery, true);
        assert.equal(report.backRestored, true);
        assert.equal(report.overflowCorrected, true);
        assert.equal(report.popularFirst, true);
        assert.equal(report.leastFirst, true);
        assert.equal(report.usageVisible, true);
        assert.equal(report.metadataHidden, true);
      } else if (scenario === 'decision') {
        assert.equal(report.decisions, 1);
        assert.equal(report.requestStillPending, true);
        assert.equal(report.approvedTask, true);
      } else if (scenario === 'request-recovery') {
        assert.equal(report.reusedPayload, true);
        assert.equal(report.retainedEditor, true);
        assert.equal(report.retainedStorage, true);
        assert.equal(report.clearedOperation, true);
      } else if (scenario === 'template-picker') {
        assert.equal(report.retriedList, true);
        assert.equal(report.firstTemplateAborted, true);
        assert.equal(report.latestTemplateOpened, true);
      } else if (['draft-form', 'draft-form-new', 'draft-workflow'].includes(scenario)) {
        assert.equal(report.recovered, true);
        assert.equal(report.clearedAfterSave, true);
      } else if (scenario === 'template-review') {
        assert.equal(report.reviewed, true);
        assert.equal(report.errorsPreserved, true);
        assert.equal(report.responsive, true);
        assert.equal(report.isolatedPrint, true);
      } else {
        assert.equal(report.hiddenBefore, true);
        assert.equal(report.shownAfterGrant, true, 'Grant must update the current session sidebar');
        assert.equal(
          report.hiddenAfterRevoke,
          true,
          'Revoke must update the current session sidebar',
        );
      }
    } catch (error) {
      failures.push(`${scenario}: ${error.message}`);
    }
  }
} finally {
  server.close();
}
assert.deepEqual(failures, [], failures.join('\n'));
console.log(
  'State update browser checks passed: polling, read state, simulation and session permissions.',
);
