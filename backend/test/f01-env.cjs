const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { parseEnv } = require('node:util');

// Never inherit a demo DATABASE_URL or let a missing file fall back to .env.
const envPath = join(__dirname, '..', '.env.test');
const settings = parseEnv(readFileSync(envPath, 'utf8'));
const database = 'apro_ciood_qa_f01';
const url = new URL(settings.DATABASE_URL);
if (
  !['postgresql:', 'postgres:'].includes(url.protocol) ||
  url.hostname !== '127.0.0.1' ||
  url.port !== '5434' ||
  url.pathname !== '/' + database ||
  url.search !== '?schema=public' ||
  url.hash
) {
  throw new Error('F-01 chỉ chạy trên 127.0.0.1:5434/apro_ciood_qa_f01.');
}

process.env.DATABASE_URL = url.href;
process.env.NODE_ENV = 'test';
process.env.SMTP_HOST = '127.0.0.1';
process.env.SMTP_PORT = '1025';
for (const key of Object.keys(settings)) {
  if (key.startsWith('F01_') || key === 'PASSWORD_RESET_OTP_SECRET') {
    process.env[key] = settings[key];
  }
}

module.exports = { database, envPath, settings };
