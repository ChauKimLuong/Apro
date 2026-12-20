const { input, password, confirm } = require('@inquirer/prompts');
const { createTransport } = require('nodemailer');
const { parseEnv } = require('node:util');
const { isEmail } = require('class-validator');
const fs = require('node:fs');
const { mailSettings } = require('../src/mail/smtp');

function updateEnv(original, values) {
  const eol = original.includes('\r\n') ? '\r\n' : '\n';
  const other = original
    .split(/\r?\n/)
    .filter(
      (line) =>
        !/^\s*(?:export\s+)?(SMTP_HOST|SMTP_PORT|SMTP_USER|SMTP_PASS|SMTP_FROM|APP_LOGIN_URL)\s*=/.test(
          line,
        ),
    );
  const result =
    other.join(eol).trimEnd() +
    eol +
    Object.entries(values)
      .map(([key, val]) => key + '=' + JSON.stringify(val))
      .join(eol) +
    eol;
  const parsed = parseEnv(result);
  for (const [key, val] of Object.entries({ ...parseEnv(original), ...values }))
    if (parsed[key] !== val) throw new Error('env');
  return result;
}
async function setup() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('tty');
  const original = fs.readFileSync('.env', 'utf8');
  const current = parseEnv(original);
  if (
    [
      'SMTP_HOST',
      'SMTP_PORT',
      'SMTP_USER',
      'SMTP_PASS',
      'SMTP_FROM',
      'APP_LOGIN_URL',
    ].some((k) => process.env[k] !== undefined)
  ) {
    console.error(
      'Biến môi trường SMTP hoặc APP_LOGIN_URL đang ghi đè .env. Hãy dùng terminal không có các biến này.',
    );
    return (process.exitCode = 1);
  }
  console.log(
    'Apro sẽ xác minh Gmail SMTP rồi lưu cấu hình vào backend/.env trên máy này. Không nhập mật khẩu đăng nhập Google.',
  );
  const email = (
    await input({
      message: 'Địa chỉ Gmail gửi thư',
      validate: (v) => isEmail(v.trim()) || 'Email không hợp lệ',
    })
  ).trim();
  const login = await input({
    message:
      'URL đăng nhập cho người nhận (127.0.0.1 chỉ mở được trên máy chạy Apro)',
    default: current.APP_LOGIN_URL || 'http://127.0.0.1:3000/login',
  });
  const secret = (
    await password({
      message: 'Mật khẩu ứng dụng Google gồm 16 ký tự',
      mask: '*',
      validate: (v) =>
        /^[a-zA-Z0-9]{16}$/.test(v.replace(/\s/g, '')) ||
        'Kiểm tra lại mật khẩu ứng dụng Google.',
    })
  ).replace(/\s/g, '');
  const values = {
    SMTP_HOST: 'smtp.gmail.com',
    SMTP_PORT: '465',
    SMTP_FROM: email,
    SMTP_USER: email,
    SMTP_PASS: secret,
    APP_LOGIN_URL: login.trim(),
  };
  const settings = mailSettings({ get: (k) => values[k] });
  const updated = updateEnv(original, values);
  const transport = createTransport(settings.transport);
  try {
    await transport.verify();
    if (fs.readFileSync('.env', 'utf8') !== original)
      throw new Error('changed');
    fs.writeFileSync('.env', updated, { encoding: 'utf8', mode: 0o600 });
    console.log(
      'Gmail đã xác thực. Đã lưu .env. Khởi động lại backend để áp dụng.',
    );
    if (
      await confirm({
        message: 'Gửi một thư kiểm tra đến chính địa chỉ Gmail vừa nhập?',
        default: false,
      })
    ) {
      try {
        await transport.sendMail({
          from: email,
          to: email,
          subject: 'Apro · Kiểm tra Gmail SMTP',
          text: 'Apro đã kết nối với Gmail SMTP. Đây là thư kiểm tra cấu hình.',
        });
        console.log(
          'Gmail đã nhận thư kiểm tra. Hãy mở hộp thư để kiểm tra kết quả.',
        );
      } catch {
        console.error('Đã lưu cấu hình nhưng Gmail chưa nhận thư kiểm tra.');
        process.exitCode = 1;
      }
    }
  } finally {
    transport.close();
  }
}
if (require.main === module)
  setup().catch((e) => {
    console.error(
      e.code === 'EAUTH'
        ? 'Gmail từ chối đăng nhập. Kiểm tra địa chỉ và mật khẩu ứng dụng.'
        : 'Chưa hoàn tất. Kiểm tra kết nối, URL đăng nhập và quyền ghi .env.',
    );
    process.exitCode = 1;
  });
module.exports = { updateEnv };
