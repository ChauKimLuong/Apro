import { build } from 'esbuild';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = path.join(root, 'test-results/documents');
await mkdir(out, { recursive: true });
await build({
  entryPoints: [path.join(root, 'tests/document-fixture.tsx')],
  bundle: true,
  outfile: path.join(out, 'fixture.js'),
  jsx: 'automatic',
  tsconfig: path.join(root, 'tsconfig.json'),
  define: { 'process.env.NODE_ENV': '"production"' },
});
await writeFile(
  path.join(out, 'index.html'),
  '<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kiểm tra bản in A4</title><link rel="stylesheet" href="fixture.css"></head><body><div id="root"></div><script src="fixture.js"></script></body></html>',
);
console.log('Document browser fixture: ' + out);
await build({
  stdin: {
    contents: `import { createElement } from 'react';
    import { renderToStaticMarkup } from 'react-dom/server';
    import { SampleDocument } from './tests/document-fixture';
    import { BusinessDocument } from './tests/business-document-fixture';
    import { businessDocumentCase } from './tests/business-document-cases';
    import { writeFileSync } from 'node:fs';
    for (const [name, props] of [['short', {}], ['long', {count:45}], ['formal', {layout:'formal'}], ['business', {layout:'business'}],
      ['band', {decoration:'band'}], ['geometric', {decoration:'geometric'}], ['frame', {decoration:'frame'}],
      ['geometric-long', {decoration:'geometric',count:45}], ['economy', {decoration:'geometric',economy:true}],
      ['economy-override', {decoration:'geometric',inkMode:'economy'}], ['color-override', {decoration:'geometric',economy:true,inkMode:'color'}]]) {
      writeFileSync(${JSON.stringify(out)} + '/' + name + '.html', '<!doctype html><html lang="vi"><head><meta charset="utf-8"><link rel="stylesheet" href="fixture.css"></head><body>' + renderToStaticMarkup(createElement(SampleDocument, props)) + '</body></html>');
    }
    const cases = [];
    writeFileSync(${JSON.stringify(out)} + '/leave-half.html', '<!doctype html><html lang="vi"><head><meta charset="utf-8"><link rel="stylesheet" href="fixture.css"></head><body>' + renderToStaticMarkup(createElement(BusinessDocument, {kind:'leave',halfDay:true})) + '</body></html>');
    for (const kind of ['leave','purchase','travel']) {
      for (const variant of ['short','long','economy']) {
        const props = {kind, long:variant==='long', economy:variant==='economy'};
        const name = kind + '-' + variant;
        writeFileSync(${JSON.stringify(out)} + '/' + name + '.html', '<!doctype html><html lang="vi"><head><meta charset="utf-8"><link rel="stylesheet" href="fixture.css"></head><body>' + renderToStaticMarkup(createElement(BusinessDocument, props)) + '</body></html>');
      }
      cases.push(businessDocumentCase(kind));
    }
    writeFileSync(${JSON.stringify(out)} + '/business-cases.json', JSON.stringify(cases));`,
    resolveDir: root,
  },
  bundle: true,
  platform: 'node',
  outfile: path.join(out, 'render.cjs'),
  jsx: 'automatic',
  tsconfig: path.join(root, 'tsconfig.json'),
  loader: { '.css': 'empty' },
  define: { 'process.env.NODE_ENV': '"production"' },
});
execFileSync(process.execPath, [path.join(out, 'render.cjs')]);
