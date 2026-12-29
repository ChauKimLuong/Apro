const { NestFactory } = require('@nestjs/core');
const cookieParser = require('cookie-parser');
const { AppModule } = require('../../dist/app.module.js');
const { DatabaseService } = require('../../dist/database/database.service.js');
const { createValidationPipe } = require('../../dist/common/pipes/app-validation.pipe.js');
const { email, password, dir } = require('./company.cjs');

async function run(job) {
  const url = new URL(process.env.DATABASE_URL);
  if (
    !dir ||
    !['127.0.0.1', 'localhost'].includes(url.hostname) ||
    !/^\/apro_ciood_[a-z0-9_]+$/.test(url.pathname)
  )
    throw Error('Cần CIOOD_PRIVATE_DIR và database local riêng apro_ciood_*');
  const app = await NestFactory.create(AppModule, { logger: ['error'] });
  app.use(cookieParser());
  app.useGlobalPipes(createValidationPipe());
  const db = app.get(DatabaseService);
  const cookies = new Map(),
    ids = {};
  try {
    await app.listen(0, '127.0.0.1');
    const host = await app.getUrl();
    async function call(key, method, path, data, expected) {
      if (!cookies.has(key)) {
        const login = await fetch(host + '/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: email(key), password: password(key) }),
        });
        if (login.status !== 200) throw Error('Đăng nhập ' + key + ' ' + login.status);
        cookies.set(key, login.headers.getSetCookie()[0].split(';')[0]);
      }
      const res = await fetch(host + path, {
        method,
        headers: {
          'Content-Type': 'application/json',
          cookie: cookies.get(key),
          'X-Employee-Assignment-Id': ids[key],
        },
        body: JSON.stringify(data),
      });
      const text = await res.text();
      if (expected ? res.status !== expected : !res.ok)
        throw Error([key, path, res.status, text.slice(0, 500)].join(' '));
      return text ? JSON.parse(text) : null;
    }
    const identify = async () => {
      for (const a of await db.employeeAssignment.findMany({
        include: { user: { select: { email: true } } },
      }))
        ids[a.user.email.split('@')[0]] = a.id;
    };
    await job({ db, ids, identify, call, host });
  } finally {
    for (const cookie of cookies.values())
      await fetch((await app.getUrl()) + '/auth/logout', { method: 'POST', headers: { cookie } }).catch(
        () => {},
      );
    await app.close();
  }
}
module.exports = run;
