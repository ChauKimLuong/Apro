import { UnauthorizedException, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { AuthService } from '../src/auth/auth.service';
import { AuthorizationRepository } from '../src/authorization/authorization.repository';
import { GeminiStructuredClient } from '../src/common/ai/gemini-structured.client';
import { createValidationPipe } from '../src/common/pipes/app-validation.pipe';
import { DatabaseService } from '../src/database/database.service';

const actorAssignment = '20000000-0000-4000-8000-000000000001';
const otherAssignment = '20000000-0000-4000-8000-000000000002';
const templateId = '30000000-0000-4000-8000-000000000001';
const draftId = '40000000-0000-4000-8000-000000000001';
const otherDraft = '40000000-0000-4000-8000-000000000002';
const startKey = 'start_on';
const endKey = 'end_on';
const revision = {
  name: 'Đề nghị mượn thiết bị',
  leaveDaysConfig: null,
  fields: [
    {
      key: 'item',
      label: 'Tên thiết bị',
      type: 'TEXT',
      isRequired: true,
      options: [],
    },
    {
      key: 'quantity',
      label: 'Số lượng',
      type: 'NUMBER',
      isRequired: true,
      options: [],
    },
    {
      key: 'has_invoice',
      label: 'Có hóa đơn',
      type: 'CHECKBOX',
      isRequired: false,
      options: [],
    },
    {
      key: startKey,
      label: 'Từ ngày',
      type: 'DATE',
      isRequired: true,
      options: [],
    },
    {
      key: endKey,
      label: 'Đến ngày',
      type: 'DATE',
      isRequired: true,
      options: [],
    },
    {
      key: 'requester_name',
      label: 'Họ tên người đề nghị',
      type: 'TEXT',
      isRequired: false,
      options: [],
    },
  ],
};
const generate = jest.fn<
  Promise<unknown>,
  [unknown, { editableFields: unknown }, ...unknown[]]
>();
let activeRevision = revision;
const findDraft = jest.fn(
  ({
    where,
  }: {
    where: {
      id: string;
      requesterAssignmentId: string;
      templateVersion: number;
    };
  }) =>
    Promise.resolve(
      where.id === draftId &&
        where.requesterAssignmentId === actorAssignment &&
        where.templateVersion === 1
        ? { templateRevision: revision }
        : null,
    ),
);
const tx = {
  formTemplate: {
    findFirst: () =>
      Promise.resolve({
        id: templateId,
        version: 2,
        currentRevision: activeRevision,
      }),
  },
  request: { findFirst: findDraft },
};

describe('AI request fill (e2e)', () => {
  let app: INestApplication<App>;
  let account = 0;

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(DatabaseService)
      .useValue({
        $transaction: (callback: (value: typeof tx) => unknown) => callback(tx),
      })
      .overrideProvider(AuthService)
      .useValue({
        getSessionUser: (token: unknown) => {
          if (typeof token !== 'string' || !token.startsWith('request-ai-'))
            throw new UnauthorizedException();
          return Promise.resolve({ id: token, fullName: 'Nhân viên kiểm thử' });
        },
      })
      .overrideProvider(AuthorizationRepository)
      .useValue({
        findAssignmentPermissionScopes: (
          _user: string,
          assignment: string,
          permission: string,
        ) =>
          Promise.resolve(
            assignment === actorAssignment && permission === 'REQUEST_CREATE'
              ? [{}]
              : [],
          ),
        listAssignmentUnitAncestors: () => Promise.resolve([{ id: 'unit' }]),
      })
      .overrideProvider(GeminiStructuredClient)
      .useValue({ generate })
      .compile();
    app = module.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(createValidationPipe());
    await app.init();
  });

  beforeEach(() => {
    account++;
    activeRevision = revision;
    generate.mockReset();
    findDraft.mockClear();
  });
  afterAll(async () => app?.close());

  function post(assignment = actorAssignment) {
    return request(app.getHttpServer())
      .post('/requests/ai-fill')
      .set('Cookie', `apro_session=request-ai-${account}`)
      .set('X-Employee-Assignment-Id', assignment);
  }
  const body = {
    formTemplateId: templateId,
    templateVersion: 2,
    message: 'Mượn máy chiếu',
  };

  it('checks the session, assignment, and version before calling Gemini', async () => {
    await request(app.getHttpServer())
      .post('/requests/ai-fill')
      .send(body)
      .expect(401);
    await post(otherAssignment).send(body).expect(403);
    await post()
      .send({ ...body, templateVersion: 1 })
      .expect(409);
    expect(generate).not.toHaveBeenCalled();
  });

  it('uses an owned draft revision and rejects another draft', async () => {
    await post()
      .send({ ...body, templateVersion: 1, requestId: otherDraft })
      .expect(404);
    expect(generate).not.toHaveBeenCalled();
    generate.mockResolvedValueOnce({
      status: 'draft',
      suggestions: [{ fieldKey: 'item', value: 'máy chiếu' }],
    });
    await post()
      .send({ ...body, templateVersion: 1, requestId: draftId })
      .expect(200);
    expect(findDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          requesterAssignmentId: actorAssignment,
          templateVersion: 1,
        }) as unknown,
      }),
    );
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it('keeps all four employee fields and their aliases out of the prompt and rejects invented values', async () => {
    const identity = [
      'Họ và tên',
      'Mã nhân viên',
      'Phòng ban',
      'Chức danh',
      'Họ và tên nhân viên',
      'Bộ phận / Phòng ban',
      'Chức vụ hiện tại',
    ].map((label, i) => ({
      ...revision.fields[0],
      type: 'TEXT',
      key: 'custom_' + i,
      label,
      isRequired: true,
    }));
    activeRevision = { ...revision, fields: [...revision.fields, ...identity] };
    generate.mockResolvedValueOnce({
      status: 'draft',
      suggestions: [
        { fieldKey: 'item', value: 'máy chiếu' },
        ...identity.map(({ key }) => ({
          fieldKey: key,
          value: 'Không hợp lệ',
        })),
      ],
    });
    const response = await post()
      .send({
        ...body,
        values: Object.fromEntries(identity.map(({ key }) => [key, ''])),
      })
      .expect(200);
    expect(response.body).toHaveProperty('data.suggestions', {
      item: 'máy chiếu',
    });
    expect(generate.mock.calls[0][1].editableFields).toEqual(
      revision.fields.filter(({ key }) => key !== 'requester_name'),
    );
  });

  it('filters out filled, identity, and unknown fields and preserves false', async () => {
    generate.mockResolvedValueOnce({
      status: 'draft',
      suggestions: [
        { fieldKey: 'item', value: 'máy chiếu' },
        { fieldKey: 'has_invoice', value: false },
        { fieldKey: 'quantity', value: 8 },
        { fieldKey: 'requester_name', value: 'Người khác' },
        { fieldKey: 'injected', value: 'không được nhận' },
      ],
    });
    await post()
      .send({ ...body, values: { quantity: 2 } })
      .expect(200, {
        data: {
          status: 'draft',
          message: null,
          suggestions: { item: 'máy chiếu', has_invoice: false },
          missingRequired: [startKey, endKey],
        },
      });
    expect(generate).toHaveBeenCalledWith(
      expect.objectContaining({ assignment: actorAssignment, feature: 'fill' }),
      {
        formName: revision.name,
        message: body.message,
        dateContext: {
          today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) as unknown,
          timeZone: 'Asia/Ho_Chi_Minh',
        },
        editableFields: revision.fields.filter(
          ({ key }) => key !== 'quantity' && key !== 'requester_name',
        ),
      },
      expect.any(String),
      expect.any(Object),
      2048,
    );
  });

  it('keeps zero and false out of the model context while allowing blank fields', async () => {
    generate.mockResolvedValueOnce({
      status: 'draft',
      suggestions: [
        { fieldKey: 'item', value: 'máy chiếu' },
        { fieldKey: 'quantity', value: 8 },
        { fieldKey: 'has_invoice', value: true },
      ],
    });
    await post()
      .send({
        ...body,
        values: {
          item: '   ',
          quantity: 0,
          has_invoice: false,
          [endKey]: null,
        },
      })
      .expect(200, {
        data: {
          status: 'draft',
          message: null,
          suggestions: { item: 'máy chiếu' },
          missingRequired: [startKey, endKey],
        },
      });
    expect(generate).toHaveBeenCalledWith(
      expect.objectContaining({ assignment: actorAssignment, feature: 'fill' }),
      {
        formName: revision.name,
        message: body.message,
        dateContext: expect.objectContaining({
          timeZone: 'Asia/Ho_Chi_Minh',
        }) as unknown,
        editableFields: revision.fields.filter(
          ({ key }) => key === 'item' || key === startKey || key === endKey,
        ),
      },
      expect.any(String),
      expect.any(Object),
      2048,
    );
  });

  it('uses the local calendar year for dates given without a year', async () => {
    const clock = jest
      .spyOn(Date, 'now')
      .mockReturnValue(Date.parse('2026-12-31T17:00:00Z'));
    try {
      generate.mockResolvedValueOnce({
        status: 'draft',
        suggestions: [
          { fieldKey: startKey, value: '12/12' },
          { fieldKey: endKey, value: '23/12' },
          { fieldKey: 'item', value: '12/12' },
        ],
      });
      await post()
        .send({
          ...body,
          message: 'Ngày bắt đầu là 12/12, ngày kết thúc là 23/12.',
        })
        .expect(200, {
          data: {
            status: 'draft',
            message:
              'Apro dùng năm 2027 cho ngày chưa ghi năm. Hãy kiểm tra trước khi áp dụng.',
            suggestions: {
              [startKey]: '2027-12-12',
              [endKey]: '2027-12-23',
              item: '12/12',
            },
            missingRequired: ['quantity'],
          },
        });
      expect(generate).toHaveBeenCalledWith(
        expect.objectContaining({
          assignment: actorAssignment,
          feature: 'fill',
        }),
        expect.objectContaining({
          dateContext: {
            today: '2027-01-01',
            timeZone: 'Asia/Ho_Chi_Minh',
          },
        }),
        expect.any(String),
        expect.any(Object),
        2048,
      );
    } finally {
      clock.mockRestore();
    }
  });

  it.each([
    ['2026-12-31T16:59:59Z', '2026-12', 12, '2026'],
    ['2026-12-31T17:00:00Z', '2027-01', 1, '2027'],
  ])(
    'uses the local month and year for day-only dates at %s',
    async (now, prefix, month, year) => {
      const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.parse(now));
      try {
        generate.mockResolvedValueOnce({
          status: 'draft',
          suggestions: [
            { fieldKey: startKey, value: '3' },
            { fieldKey: endKey, value: '07' },
            { fieldKey: 'item', value: '03' },
          ],
        });
        await post()
          .send({ ...body, message: 'Từ ngày 3 đến ngày 7.' })
          .expect(200, {
            data: {
              status: 'draft',
              message: `Apro dùng tháng ${month} cho ngày chưa ghi tháng và năm ${year} cho ngày chưa ghi năm. Hãy kiểm tra trước khi áp dụng.`,
              suggestions: {
                [startKey]: `${prefix}-03`,
                [endKey]: `${prefix}-07`,
                item: '03',
              },
              missingRequired: ['quantity'],
            },
          });
      } finally {
        clock.mockRestore();
      }
    },
  );

  it('uses only the current month when the user specified the year', async () => {
    const clock = jest
      .spyOn(Date, 'now')
      .mockReturnValue(Date.parse('2026-04-10T02:00:00Z'));
    try {
      generate.mockResolvedValueOnce({
        status: 'draft',
        suggestions: [{ fieldKey: startKey, value: '15/2027' }],
      });
      await post()
        .send({ ...body, message: 'Ngày bắt đầu là ngày 15 năm 2027.' })
        .expect(200, {
          data: {
            status: 'draft',
            message:
              'Apro dùng tháng 4 cho ngày chưa ghi tháng. Hãy kiểm tra trước khi áp dụng.',
            suggestions: { [startKey]: '2027-04-15' },
            missingRequired: ['item', 'quantity', endKey],
          },
        });
    } finally {
      clock.mockRestore();
    }
  });

  it.each([
    ['31', '2026-04-10T02:00:00Z'],
    ['29/02', '2026-04-10T02:00:00Z'],
    ['29/02/2027', '2026-04-10T02:00:00Z'],
    ['10/13', '2026-04-10T02:00:00Z'],
  ])('rejects the invalid local date %s', async (value, now) => {
    const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.parse(now));
    try {
      generate.mockResolvedValueOnce({
        status: 'draft',
        suggestions: [
          { fieldKey: startKey, value },
          { fieldKey: 'item', value: 'máy chiếu' },
        ],
      });
      await post()
        .send(body)
        .expect(200, {
          data: {
            status: 'draft',
            message: null,
            suggestions: { item: 'máy chiếu' },
            missingRequired: ['quantity', startKey, endKey],
          },
        });
    } finally {
      clock.mockRestore();
    }
  });

  it('normalizes complete dates written with slashes alongside day-only dates', async () => {
    const clock = jest
      .spyOn(Date, 'now')
      .mockReturnValue(Date.parse('2026-12-10T02:00:00Z'));
    try {
      generate.mockResolvedValueOnce({
        status: 'draft',
        suggestions: [
          { fieldKey: startKey, value: '26' },
          { fieldKey: endKey, value: '2/1/2027' },
        ],
      });
      await post()
        .send({
          ...body,
          message: 'Bắt đầu ngày 26, kết thúc ngày 02/01/2027.',
        })
        .expect(200, {
          data: {
            status: 'draft',
            message:
              'Apro dùng tháng 12 cho ngày chưa ghi tháng và năm 2026 cho ngày chưa ghi năm. Hãy kiểm tra trước khi áp dụng.',
            suggestions: {
              [startKey]: '2026-12-26',
              [endKey]: '2027-01-02',
            },
            missingRequired: ['item', 'quantity'],
          },
        });
    } finally {
      clock.mockRestore();
    }
  });

  it('does not roll the second date into a later month to make the range valid', async () => {
    const clock = jest
      .spyOn(Date, 'now')
      .mockReturnValue(Date.parse('2026-12-10T02:00:00Z'));
    try {
      generate.mockResolvedValueOnce({
        status: 'draft',
        suggestions: [
          { fieldKey: 'item', value: 'máy chiếu' },
          { fieldKey: startKey, value: '29' },
          { fieldKey: endKey, value: '03' },
        ],
      });
      await post()
        .send({ ...body, message: 'Mượn máy chiếu từ ngày 29 đến ngày 3.' })
        .expect(200, {
          data: {
            status: 'draft',
            message: null,
            suggestions: { item: 'máy chiếu' },
            missingRequired: ['quantity', startKey, endKey],
          },
        });
    } finally {
      clock.mockRestore();
    }
  });

  it('preserves explicitly dated values and drops an invalid day and month', async () => {
    generate.mockResolvedValueOnce({
      status: 'draft',
      suggestions: [
        { fieldKey: startKey, value: '31/02' },
        { fieldKey: endKey, value: '2028-02-29' },
      ],
    });
    await post()
      .send(body)
      .expect(200, {
        data: {
          status: 'draft',
          message: null,
          suggestions: { [endKey]: '2028-02-29' },
          missingRequired: ['item', 'quantity', startKey],
        },
      });
  });

  it('computes the return date and rolls an upcoming due date without a year into January', async () => {
    const clock = jest
      .spyOn(Date, 'now')
      .mockReturnValue(Date.parse('2026-12-12T04:00:00Z'));
    try {
      activeRevision = {
        ...revision,
        name: 'Đơn xin nghỉ thai sản',
        fields: [
          ...revision.fields,
          {
            key: 'due_on',
            label: 'Ngày dự sinh',
            type: 'DATE',
            isRequired: true,
            options: [],
          },
        ],
      };
      generate.mockResolvedValueOnce({
        status: 'draft',
        suggestions: [
          {
            fieldKey: endKey,
            value: { fromFieldKey: startKey, amount: 6, unit: 'months' },
          },
          { fieldKey: startKey, value: '2026-12-12' },
          { fieldKey: 'due_on', value: '12/01' },
        ],
      });
      await post()
        .send({
          ...body,
          message:
            'Ngày dự sinh 12/1, ngyaf nghỉ hôm nay, di dlafm lại 6 tháng từ lúc nghỉ.',
        })
        .expect(200, {
          data: {
            status: 'draft',
            message:
              'Apro dùng năm 2027 cho ngày dự sinh vì ngày/tháng này đã qua trong năm 2026. Apro tính ngày theo mốc và thời lượng bạn đã nêu. Hãy kiểm tra trước khi áp dụng.',
            suggestions: {
              [startKey]: '2026-12-12',
              [endKey]: '2027-06-12',
              due_on: '2027-01-12',
            },
            missingRequired: ['item', 'quantity'],
          },
        });
    } finally {
      clock.mockRestore();
    }
  });

  it.each([
    ['2027-01-31', 1, 'months', '2027-02-28'],
    ['2028-01-31', 1, 'months', '2028-02-29'],
    ['2026-12-28', 2, 'weeks', '2027-01-11'],
    ['2026-12-31', 2, 'days', '2027-01-02'],
  ])(
    'adds duration to %s without sending the filled date value to Gemini',
    async (start, amount, unit, end) => {
      generate.mockResolvedValueOnce({
        status: 'draft',
        suggestions: [
          { fieldKey: endKey, value: { fromFieldKey: startKey, amount, unit } },
        ],
      });
      await post()
        .send({ ...body, values: { [startKey]: start } })
        .expect(200, {
          data: {
            status: 'draft',
            message:
              'Apro tính ngày theo mốc và thời lượng bạn đã nêu. Hãy kiểm tra trước khi áp dụng.',
            suggestions: { [endKey]: end },
            missingRequired: ['item', 'quantity'],
          },
        });
      expect(generate).toHaveBeenCalledWith(
        expect.objectContaining({
          assignment: actorAssignment,
          feature: 'fill',
        }),
        {
          formName: revision.name,
          message: body.message,
          editableFields: revision.fields.filter(
            ({ key }) => key !== startKey && key !== 'requester_name',
          ),
          dateContext: {
            today: expect.any(String) as unknown,
            timeZone: 'Asia/Ho_Chi_Minh',
            filledFields: [{ key: startKey, label: 'Từ ngày' }],
          },
        },
        expect.any(String),
        expect.any(Object),
        2048,
      );
    },
  );

  it('drops a relative date without a valid base and preserves other drafts', async () => {
    generate.mockResolvedValueOnce({
      status: 'draft',
      suggestions: [
        {
          fieldKey: endKey,
          value: { fromFieldKey: startKey, amount: 6, unit: 'months' },
        },
        { fieldKey: 'item', value: 'máy chiếu' },
      ],
    });
    await post()
      .send(body)
      .expect(200, {
        data: {
          status: 'draft',
          message: null,
          suggestions: { item: 'máy chiếu' },
          missingRequired: ['quantity', startKey, endKey],
        },
      });
  });

  it('discards a proposed start date that conflicts with an existing end date', async () => {
    generate.mockResolvedValueOnce({
      status: 'draft',
      suggestions: [
        { fieldKey: startKey, value: '2027-01-14' },
        { fieldKey: 'quantity', value: '3' },
        { fieldKey: 'item', value: 'máy chiếu' },
      ],
    });
    await post()
      .send({ ...body, values: { [endKey]: '2027-01-12' } })
      .expect(200, {
        data: {
          status: 'draft',
          message: null,
          suggestions: { item: 'máy chiếu' },
          missingRequired: ['quantity', startKey],
        },
      });
  });
});
