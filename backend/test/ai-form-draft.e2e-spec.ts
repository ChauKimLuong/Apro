import { UnauthorizedException, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { AuthService } from '../src/auth/auth.service';
import { AuthorizationRepository } from '../src/authorization/authorization.repository';
import { createValidationPipe } from '../src/common/pipes/app-validation.pipe';
import { DatabaseService } from '../src/database/database.service';

const path = '/form-templates/ai-draft';
const assignmentId = '20000000-0000-4000-8000-000000000001';
const otherAssignmentId = '20000000-0000-4000-8000-000000000002';
const field = {
  existingKey: null,
  label: 'Email công ty',
  type: 'TEXT',
  isRequired: true,
  options: [],
};
const proposal = {
  status: 'draft',
  name: 'Đề nghị cấp lại mật khẩu',
  fields: [field],
  notes: [],
};
const clarification = {
  status: 'needs_clarification',
  name: null,
  fields: [],
  notes: [],
};

function geminiResponse(result: object) {
  return Response.json({
    candidates: [
      {
        finishReason: 'STOP',
        content: { parts: [{ text: JSON.stringify(result) }] },
      },
    ],
  });
}

// Keep the real AiMeter and its default limits. Store usage by account so a
// change of assignment cannot reset the limit inside the same test.
function usageDatabase() {
  type Usage = {
    id: number;
    owner: string;
    status: string;
    feature: string;
    started: Date;
    total?: number;
  };
  const rows: Usage[] = [];
  const aiUsage = {
    update({ where, data }: { where: { id: number }; data: Partial<Usage> }) {
      return Object.assign(rows[where.id], data);
    },
  };
  return {
    aiUsage,
    async $transaction<T>(run: (tx: object) => Promise<T>) {
      let owner: string;
      return run({
        $executeRaw: () => 0,
        employeeAssignment: {
          findFirst({ where }: { where: { userId: string } }) {
            owner = where.userId;
            return { roleAssignments: [] };
          },
        },
        aiPolicy: { findUnique: () => null },
        aiUsage: {
          findMany({
            where,
          }: {
            where: {
              assignment: { userId: string };
              started: { gte: Date };
              status: { notIn: string[] };
            };
          }) {
            return rows
              .filter(
                (row) =>
                  row.owner === where.assignment.userId &&
                  row.started >= where.started.gte &&
                  !where.status.notIn.includes(row.status),
              )
              .reverse();
          },
          create({ data }: { data: Omit<Usage, 'id' | 'owner'> }) {
            const row = { ...data, owner, id: rows.length };
            rows.push(row);
            return row;
          },
        },
      });
    },
  };
}

describe('AI form drafts (e2e)', () => {
  let app: INestApplication<App>;
  let account = 0;
  let apiKey: string | undefined;
  let fetchGemini: jest.SpiedFunction<typeof fetch>;
  const hasPermission = jest.fn(
    (_userId: string, selected: string, permission: string) =>
      Promise.resolve(
        [assignmentId, otherAssignmentId].includes(selected) &&
          permission === 'FORM_CREATE',
      ),
  );

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(DatabaseService)
      .useValue(usageDatabase())
      .overrideProvider(AuthService)
      .useValue({
        getSessionUser: (token: unknown) => {
          if (typeof token !== 'string' || !token.startsWith('test-account-')) {
            throw new UnauthorizedException();
          }
          return Promise.resolve({ id: token });
        },
      })
      .overrideProvider(AuthorizationRepository)
      .useValue({ hasPermissionOnOwnAssignment: hasPermission })
      .overrideProvider(ConfigService)
      .useValue({
        get: (key: string, fallback?: string) =>
          key === 'GEMINI_API_KEY' ? apiKey : fallback,
      })
      .compile();
    app = module.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(createValidationPipe());
    await app.init();
  });

  beforeEach(() => {
    account++;
    apiKey = 'test-gemini-key';
    hasPermission.mockClear();
    fetchGemini = jest.spyOn(globalThis, 'fetch');
    fetchGemini.mockImplementation(() =>
      Promise.resolve(geminiResponse(proposal)),
    );
  });

  afterEach(() => {
    fetchGemini.mockRestore();
  });

  afterAll(async () => {
    await app?.close();
  });

  function post(user = account, assignment = assignmentId) {
    return request(app.getHttpServer())
      .post(path)
      .set('Cookie', `apro_session=test-account-${user}`)
      .set('X-Employee-Assignment-Id', assignment);
  }

  function contextSent() {
    const [url, init] = fetchGemini.mock.calls.at(-1)!;
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
    );
    expect(init?.headers).toMatchObject({ 'x-goog-api-key': apiKey });
    const payload = JSON.parse(init?.body as string) as {
      contents: { role: string; parts: { text: string }[] }[];
      generationConfig: { responseMimeType: string };
    };
    expect(payload.generationConfig.responseMimeType).toBe('application/json');
    expect(payload.contents.map(({ role }) => role)).toEqual(['user']);
    return JSON.parse(payload.contents[0].parts[0].text) as unknown;
  }

  it('requires a session and FORM_CREATE before calling Gemini', async () => {
    await request(app.getHttpServer())
      .post(path)
      .send({ message: 'Tạo mẫu' })
      .expect(401);
    await post(account, '20000000-0000-4000-8000-000000000003')
      .send({ message: 'Tạo mẫu' })
      .expect(403);
    expect(hasPermission).toHaveBeenCalledWith(
      `test-account-${account}`,
      '20000000-0000-4000-8000-000000000003',
      'FORM_CREATE',
    );
    expect(fetchGemini).not.toHaveBeenCalled();
  });

  it.each([
    { message: '  ' },
    { message: 100 },
    { message: 'x'.repeat(2001) },
    { message: 'Tạo mẫu', previousMessage: null },
    { message: 'Tạo mẫu', previous_interaction_id: 'other-conversation' },
    {
      message: 'Tạo mẫu',
      currentDraft: {
        name: 'Mẫu',
        fields: [
          {
            key: 'email',
            label: 'Email',
            type: 'TEXT',
            value: 'private@example.test',
          },
        ],
      },
    },
  ])('rejects invalid or extraneous request data (%j)', async (input) => {
    await post().send(input).expect(400);
    expect(fetchGemini).not.toHaveBeenCalled();
  });

  it('returns a usable proposal for a legitimate password reset ticket', async () => {
    const message = 'Gợi ý mẫu đề nghị cấp lại mật khẩu';
    const response = await post().send({ message }).expect(200);
    expect(response.body).toEqual({
      data: {
        status: 'draft',
        draft: {
          name: proposal.name.toUpperCase(),
          fields: [
            {
              key: expect.stringMatching(/^field_[a-f0-9]{32}$/) as unknown,
              label: field.label,
              type: field.type,
              isRequired: true,
              options: [],
            },
          ],
        },
        notes: [],
      },
    });
    expect(contextSent()).toEqual({ message });
  });

  it('omits built-in requester details but retains the proposed position and other people', async () => {
    const business = [
      'Mức lương đề nghị',
      'Chức danh đề xuất',
      'Đơn vị tiếp nhận',
      'Họ tên người nhận bàn giao',
    ];
    const labels = [
      'Họ và tên nhân viên',
      'Mã nhân viên',
      'Bộ phận / Phòng ban',
      'Chức vụ hiện tại',
      ...business,
    ];
    fetchGemini.mockResolvedValueOnce(
      geminiResponse({
        ...proposal,
        name: 'Đề nghị tăng lương',
        fields: labels.map((label) => ({ ...field, label })),
      }),
    );
    const res = await post()
      .send({ message: 'Tạo mẫu đề nghị tăng lương' })
      .expect(200);
    const { data } = res.body as {
      data: { draft: { fields: { label: string }[] } };
    };
    expect(data.draft.fields.map((f) => f.label)).toEqual(business);
  });

  it('asks for business details if Gemini only suggests requester fields', async () => {
    fetchGemini.mockResolvedValueOnce(
      geminiResponse({
        ...proposal,
        fields: ['Họ tên', 'MSNV', 'Phòng ban', 'Chức danh'].map((label) => ({
          ...field,
          label,
        })),
      }),
    );
    const res = await post()
      .send({ message: 'Tạo mẫu thông tin nhân viên' })
      .expect(200);
    expect(res.body).toMatchObject({ data: { status: 'needs_clarification' } });
  });

  it('provides the pending clarification as context for a new call', async () => {
    fetchGemini.mockResolvedValueOnce(geminiResponse(clarification));
    const previousMessage = 'Tạo mẫu có ngày bắt đầu và ngày kết thúc';
    await post()
      .send({ message: previousMessage })
      .expect(200, {
        data: {
          status: 'needs_clarification',
          message: 'Mẫu đơn này dùng cho việc gì?',
        },
      });
    await post()
      .send({ message: 'Xin nghỉ phép', previousMessage })
      .expect(200);
    expect(contextSent()).toEqual({
      message: 'Xin nghỉ phép',
      clarification: {
        previousMessage,
        question: 'Mẫu đơn này dùng cho việc gì?',
      },
    });
  });

  it('uses the edited snapshot and keeps the key of a field that remains', async () => {
    const currentDraft = {
      name: proposal.name,
      fields: [
        {
          key: 'email',
          label: 'Email nội bộ',
          type: 'TEXT',
          isRequired: true,
          options: [],
        },
      ],
    };
    fetchGemini.mockResolvedValueOnce(
      geminiResponse({
        ...proposal,
        fields: [
          { ...field, existingKey: 'email', label: 'Email nội bộ' },
          {
            ...field,
            label: 'Ngày cần hỗ trợ',
            type: 'DATE',
            isRequired: false,
          },
        ],
        notes: ['Cần cấu hình công thức ở Apro.'],
      }),
    );
    const message = 'Thêm ngày cần hỗ trợ, để tùy chọn';
    const response = await post().send({ message, currentDraft }).expect(200);
    expect(contextSent()).toEqual({
      message,
      currentDraft: { ...currentDraft, name: currentDraft.name.toUpperCase() },
    });
    expect(response.body).toMatchObject({
      data: {
        draft: {
          fields: [
            currentDraft.fields[0],
            { label: 'Ngày cần hỗ trợ', type: 'DATE', isRequired: false },
          ],
        },
        notes: ['Cần cấu hình công thức ở Apro.'],
      },
    });
  });

  it.each([
    { status: 'blocked', name: null, fields: [], notes: [] },
    { ...proposal, fields: [{ ...field, label: 'Mã OTP' }] },
  ])(
    'returns no draft when a credential request is blocked',
    async (result) => {
      fetchGemini.mockResolvedValueOnce(geminiResponse(result));
      await post()
        .send({ message: 'Yêu cầu thêm mã OTP' })
        .expect(200, {
          data: {
            status: 'blocked',
            message:
              'Yêu cầu chứa nội dung không phù hợp để tạo mẫu đơn nội bộ.',
          },
        });
    },
  );

  it.each([
    [{ ...field, type: 'SELECT' }],
    [{ ...field, existingKey: 'unknown_field' }],
    [{ ...field, type: 'TABLE' }],
  ])(
    'rejects a draft that cannot be applied to the form schema',
    async (fields) => {
      fetchGemini.mockResolvedValueOnce(
        geminiResponse({ ...proposal, fields }),
      );
      const response = await post()
        .send({ message: 'Tạo một mẫu' })
        .expect(502);
      expect(response.body).toMatchObject({ code: 'AI_INVALID_RESPONSE' });
    },
  );

  it('keeps provider details out of the response and handles missing configuration', async () => {
    fetchGemini.mockResolvedValueOnce(
      new Response('provider error details', { status: 503 }),
    );
    const unavailable = await post().send({ message: 'Tạo mẫu' }).expect(503);
    expect(unavailable.body).toMatchObject({ code: 'AI_PROVIDER_UNAVAILABLE' });
    expect(unavailable.text).not.toContain('provider error details');

    apiKey = undefined;
    const missing = await post().send({ message: 'Tạo mẫu' }).expect(503);
    expect(missing.body).toMatchObject({ code: 'AI_NOT_CONFIGURED' });
    expect(fetchGemini).toHaveBeenCalledTimes(1);
  });

  it('limits requests per account even when the selected assignment changes', async () => {
    // The default form-specific quota (3/min) is tighter than the global 5/min.
    for (let attempt = 0; attempt < 3; attempt++) {
      await post().send({ message: 'Tạo mẫu' }).expect(200);
    }
    await post(account, otherAssignmentId)
      .send({ message: 'Tạo mẫu' })
      .expect(429);
    await post(account + 1)
      .send({ message: 'Tạo mẫu' })
      .expect(200);
    expect(fetchGemini).toHaveBeenCalledTimes(4);
  });
});
