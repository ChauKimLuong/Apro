import { ConfigService } from '@nestjs/config';
import { hash } from 'bcrypt';
import { Test, type TestingModule } from '@nestjs/testing';
import { MailService } from '../mail/mail.service';
import { AuthRepository } from './auth.repository';
import { AuthService } from './auth.service';

// Giữ logic kiểm tra phiên của AuthService, không nạp Prisma hoặc cấu hình thật.
jest.mock('@nestjs/config', () => ({ ConfigService: class {} }));
jest.mock('./auth.repository', () => ({ AuthRepository: class {} }));

describe('F-01 | US-02 | AC-02.2 | BR-09', () => {
  const expiresAt = new Date('2026-12-19T08:00:00.000Z');
  const user = {
    id: 'user-01',
    email: 'qa@example.com',
    fullName: 'Nguyễn An',
    employeeCode: 'NV01',
    status: 'ACTIVE',
    temporaryPasswordExpiresAt: null,
  };
  let moduleRef: TestingModule;
  let service: AuthService;

  beforeAll(async () => {
    const findSessionByTokenHash = jest
      .fn()
      .mockResolvedValue({ expiresAt, user });
    moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: AuthRepository, useValue: { findSessionByTokenHash } },
        { provide: ConfigService, useValue: {} },
        { provide: MailService, useValue: {} },
      ],
    }).compile();
    service = moduleRef.get(AuthService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await moduleRef?.close();
  });

  it('TC-US-02-09 | Phiên còn hiệu lực trước hạn 1 ms', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(expiresAt.getTime() - 1);

    await expect(service.getSessionUser('test-session')).resolves.toMatchObject(
      {
        id: user.id,
        email: user.email,
      },
    );
  });

  it('TC-US-02-10 | Từ chối phiên đúng thời điểm hết hạn', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(expiresAt.getTime());

    await expect(service.getSessionUser('test-session')).rejects.toMatchObject({
      response: { statusCode: 401, code: 'INVALID_SESSION' },
    });
  });

  it('TC-US-02-17 | Phiên thông thường có thời hạn 8 giờ', async () => {
    const password = 'unit-test-input';
    const createSession = jest.fn().mockResolvedValue(true);
    Object.assign(moduleRef.get(AuthRepository), {
      findUserByEmail: jest.fn().mockResolvedValue({
        ...user,
        passwordHash: await hash(password, 4),
      }),
      createSession,
    });
    const start = Date.parse('2026-12-19T00:00:00Z');
    jest.spyOn(Date, 'now').mockReturnValue(start);
    const result = await service.login(user.email, password);
    const expected = new Date(start + 28_800_000);
    expect(result.expiresAt).toEqual(expected);
    expect(createSession).toHaveBeenCalledTimes(1);
    expect(createSession).toHaveBeenCalledWith(
      expect.objectContaining({ userId: user.id, expiresAt: expected }),
      expect.any(String),
    );
  });
});
