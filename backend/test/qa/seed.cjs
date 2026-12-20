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
}).catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
