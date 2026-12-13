import { build } from 'esbuild';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = path.join(root, 'test-results/builder');
await mkdir(out, { recursive: true });
await build({
  entryPoints: [path.join(root, 'tests/form-builder-fixture.tsx')],
  bundle: true,
  outfile: path.join(out, 'builder.js'),
  jsx: 'automatic',
  tsconfig: path.join(root, 'tsconfig.json'),
  define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [
    {
      name: 'fixture-router',
      setup(build) {
        build.onResolve({ filter: /^next\/navigation$/ }, () => ({
          path: 'router',
          namespace: 'fixture',
        }));
        build.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
          contents:
            'const router={push(){},replace(){},refresh(){},prefetch(){}};export const useRouter=()=>router;export const usePathname=()=>"/forms/new";',
          loader: 'js',
        }));
      },
    },
  ],
});
const html =
  '<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="builder.css"><style>:root{--font-orva:"Segoe UI"}html,body,#root{height:100dvh;margin:0}</style><title>Kiểm tra trình thiết kế</title></head><body><div id="root"></div><script src="builder.js"></script></body></html>';
for (const name of ['builder-fields', 'builder-print', 'builder-overflow'])
  await writeFile(path.join(out, name + '.html'), html);
console.log('Builder browser fixture: ' + out);
