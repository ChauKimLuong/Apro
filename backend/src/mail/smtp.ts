import type { ConfigService } from '@nestjs/config';
import { isEmail } from 'class-validator';

const loopback = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

function checkMailpit(host: string, get: (name: string) => string) {
  if (
    host !== 'mailpit' ||
    get('SMTP_PORT') !== '1025' ||
    get('SMTP_USER') ||
    get('SMTP_PASS')
  ) {
    throw new Error(
      'Docker Mailpit chỉ dùng mailpit:1025 và không dùng tài khoản SMTP.',
    );
  }
}
function smtpConnection(config: ConfigService) {
  const get = (name: string) => config.get<string>(name)?.trim() || '';
  // Never let credentials or a remote host from .env reach a test run.
  const test = get('NODE_ENV') === 'test' || !!get('JEST_WORKER_ID');
  const host = test ? '127.0.0.1' : get('SMTP_HOST') || '127.0.0.1';
  const dockerMailpit = !test && get('APRO_DOCKER_MAILPIT') === '1';
  if (dockerMailpit) checkMailpit(host, get);
  const local = loopback.has(host) || dockerMailpit;
  const readPort = () => {
    const port = test ? 1025 : Number(get('SMTP_PORT') || (local ? 1025 : 587));
    if (!Number.isInteger(port) || port < 1 || port > 65535)
      throw new Error('SMTP_PORT phải nằm trong khoảng 1–65535.');
    return port;
  };
  const port = readPort();
  const user = test ? '' : get('SMTP_USER');
  const pass = test ? '' : config.get<string>('SMTP_PASS') || '';
  if (!!user !== !!pass || (!local && !user))
    throw new Error('Cần cấu hình cả SMTP_USER và SMTP_PASS.');
  const from = test
    ? 'no-reply@apro.test'
    : get('SMTP_FROM') || (local ? 'no-reply@apro.test' : user);
  if (!isEmail(from) || (!local && /\.test$/i.test(from)))
    throw new Error('SMTP_FROM phải là địa chỉ gửi hợp lệ.');
  return {
    host,
    local,
    user,
    pass,
    from,
    port,
    login: test ? '' : get('APP_LOGIN_URL'),
  };
}
function loginAddress(
  login: string,
  local: boolean,
  user: string,
  port: number,
) {
  if (!local && !login)
    throw new Error('Cần đặt APP_LOGIN_URL cho máy chủ gửi thư.');
  const url = new URL(login || 'http://127.0.0.1:3000/login');
  // The local CiooD UI uses a separate loopback address for saved logins.
  const demoLogin =
    local && !user && port === 1025 && url.hostname === '127.0.0.2';
  if (
    url.username ||
    url.password ||
    !(
      url.protocol === 'https:' ||
      (url.protocol === 'http:' && (loopback.has(url.hostname) || demoLogin))
    )
  )
    throw new Error('APP_LOGIN_URL cần dùng HTTPS hoặc HTTP trên máy cục bộ.');
  return url.href;
}
export function mailSettings(config: ConfigService) {
  const { host, local, user, pass, from, port, login } = smtpConnection(config);
  const loginUrl = loginAddress(login, local, user, port);
  const secure = port === 465;
  return {
    from,
    loginUrl,
    mailpit: local && port === 1025 && !user,
    transport: {
      host,
      port,
      secure,
      requireTLS: !secure && (!local || !!user),
      ...(user ? { auth: { user, pass } } : {}),
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      disableFileAccess: true,
      disableUrlAccess: true,
    },
  };
}
