import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AuthController } from '../src/auth/auth.controller';
import { AuthService } from '../src/auth/auth.service';
import { createValidationPipe } from '../src/common/pipes/app-validation.pipe';

// Dữ liệu sai phải bị chặn trước khi gọi dịch vụ xác thực.
jest.mock('../src/auth/auth.service', () => ({ AuthService: class {} }));

describe('F-01 | US-02 | AC-02.1 | BR-09', () => {
  let app: INestApplication<App>;
  const login = jest.fn();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [{ provide: AuthService, useValue: { login } }],
    })
      // Guard này thuộc các route OTP trong cùng controller.
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = moduleRef.createNestApplication<INestApplication<App>>();
    app.use(cookieParser());
    app.useGlobalPipes(createValidationPipe());
    await app.init();
  });

  beforeEach(() => {
    login.mockClear();
  });

  afterAll(async () => {
    await app?.close();
  });

  it.each([
    { id: 'TC-US-02-04', field: 'email', value: '', reason: 'Để trống' },
    { id: 'TC-US-02-05', field: 'password', value: '', reason: 'Để trống' },
    {
      id: 'TC-US-02-12',
      field: 'email',
      value: 'qa.active.example.com',
      reason: 'Sai định dạng',
    },
  ])('$id | $reason $field', async ({ field, value }) => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: 'qa.active@example.com',
        password: 'valid-test-input',
        [field]: value,
      })
      .expect(400);

    expect(res.body).toMatchObject({
      code: 'VALIDATION_ERROR',
      errors: [{ field }],
    });
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(login).not.toHaveBeenCalled();
  });
});
