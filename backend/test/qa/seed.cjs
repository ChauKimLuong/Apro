const assert = require('node:assert/strict');
const { setup } = require('../../prisma/ciood/company.cjs');
const { publish } = require('../../prisma/ciood/seed.cjs');
require('../../prisma/ciood/runtime.cjs')(async (ctx) => {
  const db = ctx.db;
  const [row] = await db.$queryRawUnsafe('select current_database() as name');
  assert(
    row.name === process.env.QA_DB &&
      /^apro_ciood_qa_(all|0[4-9]|1[0-4])_[0-9a-f]{12}$/.test(row.name),
  );
  await setup(db);
  await ctx.identify();
  await publish(ctx);
  console.log('Fixture', await db.user.count(), await db.workflow.count());
  if (process.argv.includes('--web-regressions')) {
    const { fork } = require('node:child_process');
    const path = require('node:path');
    await require('../../prisma/ciood/examples.cjs')(ctx);
    // Keep the isolated Nest app alive while Next proxies requests to it.
    const child = fork('tests/web-regressions.mjs', [], {
      cwd: path.resolve(__dirname, '../../../frontend'),
      env: {
        ...process.env,
        NODE_ENV: 'production',
        APRO_API_URL: ctx.host,
        NEXT_TELEMETRY_DISABLED: '1',
      },
    });
    await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', (code) =>
        code === 0 ? resolve() : reject(new Error('Web regression suite failed')),
      );
    });
  }
}).catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
