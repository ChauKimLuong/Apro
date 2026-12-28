// Chạy từ Apro/backend. Mặc định chỉ kiểm tra, không tự tạo hay đặt lại DB.
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { parseEnv } = require('node:util');
const { spawnSync } = require('node:child_process');
const root = process.cwd();
const database = 'apro_ciood_qa_f03';
const mode = process.argv[2] || 'check';

async function main() {
  if (!['check', 'init', 'migrate', 'verify'].includes(mode)) {
    throw Error('Chọn check, init, migrate hoặc verify.');
  }
  if (
    !fs.existsSync('prisma.config.ts') ||
    !fs.existsSync('src/auth/auth.service.ts')
  ) {
    throw Error('Hãy chuyển vào thư mục Apro/backend.');
  }
  const load = createRequire(path.join(root, 'package.json'));
  const { Client } = load('pg');
  const demo = new URL(
    process.env.APRO_QA_DATABASE_URL ??
      parseEnv(fs.readFileSync('.env', 'utf8')).DATABASE_URL,
  );
  if (
    !['postgres:', 'postgresql:'].includes(demo.protocol) ||
    demo.hostname !== '127.0.0.1' ||
    demo.port !== '5434' ||
    demo.pathname !== '/apro' ||
    demo.search !== '?schema=public'
  ) {
    throw Error(
      'Cấu hình khác môi trường dự kiến. Dừng để tránh chọn nhầm máy chủ.',
    );
  }
  const target = new URL(demo);
  target.pathname = '/' + database;
  const exists = fs.existsSync('.env.test.f03');
  if (
    exists &&
    parseEnv(fs.readFileSync('.env.test.f03', 'utf8')).DATABASE_URL !==
      target.href
  ) {
    throw Error('.env.test.f03 đã có cấu hình khác. Không ghi đè.');
  }
  const connect = async (url) => {
    const db = new Client({
      connectionString: url.href,
      connectionTimeoutMillis: 4000,
    });
    await db.connect();
    return db;
  };
  const adminUrl = new URL(target);
  adminUrl.pathname = '/postgres';
  const admin = await connect(adminUrl);
  try {
    const result = await admin.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [database],
    );
    console.log('Đích thử nghiệm: 127.0.0.1:5434/' + database);
    if (mode === 'check') {
      console.log(result.rowCount ? 'DB đã tồn tại.' : 'DB chưa được tạo.');
      console.log(
        exists ? '.env.test.f03 đúng đích.' : 'Chưa có .env.test.f03.',
      );
      return;
    }
    if (!result.rowCount) {
      if (mode !== 'init') throw Error('Chạy init trước.');
      await admin.query('CREATE DATABASE apro_ciood_qa_f03 TEMPLATE template0');
      console.log('Đã tạo DB thử trống.');
    }
  } finally {
    await admin.end();
  }
  if (mode === 'init' && !exists) {
    fs.writeFileSync(
      '.env.test.f03',
      'DATABASE_URL=' + JSON.stringify(target.href) + '\n',
      { flag: 'wx', mode: 0o600 },
    );
    console.log('Đã tạo .env.test.f03. Không chia sẻ hoặc commit tệp này.');
  }
  if (!fs.existsSync('.env.test.f03')) throw Error('Chạy init trước.');
  const db = await connect(target);
  try {
    const name = (await db.query('SELECT current_database() AS name')).rows[0]
      .name;
    if (name !== database) throw Error('Sai DB đích. Dừng.');
    console.log('current_database() = ' + name);
    if (mode === 'init') return;
    if (mode === 'migrate') {
      const result = spawnSync(
        process.execPath,
        [
          path.join(root, 'node_modules/prisma/build/index.js'),
          'migrate',
          'deploy',
        ],
        {
          env: { ...process.env, DATABASE_URL: target.href },
          stdio: 'inherit',
        },
      );
      if (result.status !== 0)
        throw Error('Prisma migrate deploy chưa thành công.');
    }
    const folders = fs
      .readdirSync('prisma/migrations', { withFileTypes: true })
      .filter((item) => item.isDirectory())
      .map((item) => item.name);
    const applied = (
      await db.query(
        'SELECT migration_name FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL',
      )
    ).rows;
    const pending = folders.filter(
      (name) => !applied.some((row) => row.migration_name === name),
    );
    console.log(
      'Migration đã áp dụng: ' +
        (folders.length - pending.length) +
        '/' +
        folders.length,
    );
    if (pending.length) throw Error('Còn migration chưa áp dụng.');
    const counts = await db.query(
      'SELECT (SELECT count(*) FROM public.users) AS users, (SELECT count(*) FROM public.auth_sessions) AS sessions, (SELECT count(*) FROM public.password_reset_codes) AS otp',
    );
    console.table(counts.rows);
  } finally {
    await db.end();
  }
}
main().catch((error) => {
  console.error(
    error.code ||
      (error instanceof TypeError ? 'Kiểm tra cấu hình .env.' : error.message),
  );
  process.exitCode = 1;
});
