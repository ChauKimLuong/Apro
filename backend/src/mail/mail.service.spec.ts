import { ConfigService } from '@nestjs/config';
import { createTransport } from 'nodemailer';
import { MailService } from './mail.service';
import { mailSettings } from './smtp';

jest.mock('nodemailer', () => ({ createTransport: jest.fn() }));

const config = (values: Record<string, string | undefined>) =>
  new ConfigService({
    NODE_ENV: 'development',
    JEST_WORKER_ID: '',
    SMTP_FROM: '',
    SMTP_PORT: '',
    ...values,
  });
const remote = {
  SMTP_HOST: 'smtp.example.com',
  SMTP_USER: 'sender@example.com',
  SMTP_PASS: 'dummy',
  APP_LOGIN_URL: 'https://apro.example.com/login',
};

describe('Apro email', () => {
  it('allows the demo login address for local Mailpit only', () => {
    const login = 'http://127.0.0.2:3144/login';
    const local = {
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: '1025',
      SMTP_USER: '',
      SMTP_PASS: '',
    };
    expect(
      mailSettings(config({ ...local, APP_LOGIN_URL: login })).loginUrl,
    ).toBe(login);
    expect(() =>
      mailSettings(config({ ...remote, APP_LOGIN_URL: login })),
    ).toThrow();
    expect(() =>
      mailSettings(
        config({
          ...local,
          APP_LOGIN_URL: 'http://127.0.0.2.example.com/login',
        }),
      ),
    ).toThrow();
  });
  const sandbox = {
    APRO_DOCKER_MAILPIT: '1',
    SMTP_HOST: 'mailpit',
    SMTP_PORT: '1025',
    SMTP_USER: '',
    SMTP_PASS: '',
    APP_LOGIN_URL: 'http://localhost:3101/login',
  };
  it('allows unauthenticated SMTP for the explicit Docker Mailpit service', () => {
    const settings = mailSettings(config(sandbox));
    expect(settings.mailpit).toBe(true);
    expect(settings.transport).toMatchObject({
      host: 'mailpit',
      port: 1025,
      requireTLS: false,
    });
    expect(settings.loginUrl).toBe(sandbox.APP_LOGIN_URL);
  });
  it.each([
    { APRO_DOCKER_MAILPIT: '0' },
    { SMTP_HOST: 'smtp.example.com' },
    { SMTP_PORT: '587' },
    { SMTP_USER: 'sender', SMTP_PASS: 'dummy' },
  ])('rejects unsafe Docker Mailpit settings %#', (change) => {
    expect(() => mailSettings(config({ ...sandbox, ...change }))).toThrow();
  });
  it.each([
    ['465', true],
    ['587', false],
  ])('uses TLS on port %s', (port, secure) => {
    const settings = mailSettings(config({ ...remote, SMTP_PORT: port }));
    expect(settings.mailpit).toBe(false);
    expect(settings.transport).toMatchObject({
      secure,
      requireTLS: !secure,
      auth: { user: remote.SMTP_USER, pass: remote.SMTP_PASS },
    });
  });
  it.each([
    { SMTP_PORT: '0' },
    { SMTP_PASS: '' },
    { SMTP_USER: '' },
    { SMTP_FROM: 'bad' },
    { APP_LOGIN_URL: 'javascript:void(0)' },
    { APP_LOGIN_URL: 'http://apro.example.com/login' },
    { APP_LOGIN_URL: '' },
  ])('rejects invalid SMTP settings %#', (change) => {
    expect(() => mailSettings(config({ ...remote, ...change }))).toThrow();
  });
  it('forces Mailpit in Jest even when remote settings exist', () => {
    const settings = mailSettings(config({ ...remote, JEST_WORKER_ID: '1' }));
    expect(settings.mailpit).toBe(true);
    expect(settings.transport).toMatchObject({ host: '127.0.0.1', port: 1025 });
    expect(settings.transport.auth).toBeUndefined();
  });
  const sendMail = jest.fn<
    Promise<unknown>,
    [{ text: string; html: string; subject: string }]
  >();
  beforeEach(() => {
    sendMail.mockReset();
    (createTransport as jest.Mock).mockReturnValue({ sendMail });
  });
  it('escapes employee data and includes the login link in both formats', async () => {
    const mail = new MailService(config(remote));
    await mail.sendEmployeeWelcome(
      'employee@example.com',
      '<b>A & B</b>',
      'fake-pass',
      24,
    );
    const message = sendMail.mock.calls[0][0];
    expect(message.html).toContain('&lt;b&gt;A &amp; B&lt;/b&gt;');
    expect(message.html).not.toContain('<b>A & B</b>');
    for (const body of [message.text, message.html]) {
      expect(body).toContain('fake-pass');
      expect(body).toContain('24 giờ');
      expect(body).toContain(remote.APP_LOGIN_URL);
    }
  });
  it('preserves leading zeroes in the OTP and its expiry', async () => {
    await new MailService(config(remote)).sendPasswordResetCode(
      'employee@example.com',
      '000123',
    );
    const message = sendMail.mock.calls[0][0];
    for (const body of [message.text, message.html]) {
      expect(body).toContain('000123');
      expect(body).toContain('10 phút');
    }
    expect(message.subject).not.toContain('000123');
  });
  it('reports SMTP failure to the account service', async () => {
    sendMail.mockRejectedValueOnce(new Error('SMTP unavailable'));
    await expect(
      new MailService(config(remote)).sendEmployeeWelcome(
        'employee@example.com',
        'A',
        'fake-pass',
        24,
      ),
    ).rejects.toThrow('SMTP unavailable');
  });
});
