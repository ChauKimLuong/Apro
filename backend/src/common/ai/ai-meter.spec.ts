import { expect } from '@jest/globals';
jest.mock('@nestjs/config', () => ({
  ConfigService: class {
    get = jest.fn();
  },
}));
import { ConfigService } from '@nestjs/config';
import { DatabaseService } from '../../database/database.service';
import { AiMeter, type Caller } from './ai-meter';

jest.mock('../../database/database.service', () => ({
  DatabaseService: class {},
}));
jest.mock('../../generated/prisma/client', () => ({
  Prisma: { TransactionIsolationLevel: { RepeatableRead: 'RepeatableRead' } },
}));
const caller: Caller = {
  assignment: 'assignment',
  user: 'user',
  feature: 'form',
};
function setup(
  entries: {
    started: Date;
    feature: string;
    total: number;
    status: string;
  }[] = [],
) {
  const create = jest
    .fn<
      Promise<{ id: string }>,
      [{ data: { cost: number | null; status: string } }]
    >()
    .mockResolvedValue({ id: 'call' });
  const update = jest.fn<void, [{ data: unknown }]>();
  const tx = {
    $executeRaw: jest.fn(),
    $queryRaw: jest
      .fn<Promise<unknown[]>, [TemplateStringsArray, ...unknown[]]>()
      .mockResolvedValue([]),
    aiPolicy: {
      findUnique: jest.fn().mockResolvedValue(null),
      upsert: jest.fn(),
    },
    user: {
      count: jest.fn().mockResolvedValue(1),
      findMany: jest.fn().mockResolvedValue([]),
    },
    systemRole: {
      count: jest.fn().mockResolvedValue(1),
      findMany: jest.fn().mockResolvedValue([]),
    },
    auditLog: { create: jest.fn() },
    aiFeedback: { groupBy: jest.fn().mockResolvedValue([]) },
    employeeAssignment: {
      findFirst: jest.fn().mockResolvedValue({ roleAssignments: [] }),
    },
    aiUsage: {
      aggregate: jest.fn().mockResolvedValue({ _sum: { cost: 0 } }),
      count: jest
        .fn<Promise<number>, [{ where: Record<string, unknown> }]>()
        .mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue(entries),
      create,
      update,
    },
  };
  const db = {
    ...tx,
    $transaction: (fn: (client: typeof tx) => unknown) => fn(tx),
  };
  return {
    tx,
    meter: new AiMeter(db as unknown as DatabaseService, new ConfigService()),
    create,
    update,
  };
}
describe('AI metering', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-16T01:00:00Z'));
  });
  afterEach(() => {
    jest.useRealTimers();
  });
  it('reserves monthly cost before contacting the provider and prevents overspend', async () => {
    const { tx, meter, create } = setup();
    const base = await meter['policy'](tx as never);
    tx.aiPolicy.findUnique.mockResolvedValue({
      revision: 1,
      settings: {
        ...base.settings,
        strict: true,
        budget: 1,
        inputPrice: 1,
        outputPrice: 2,
      },
    });
    const ticket = await meter.reserve(caller, 'demo', 128);
    expect(ticket.reserved).toBe((128 + 8192 * 2) / 1000000);
    expect(create.mock.calls[0][0].data.cost).toBe(ticket.reserved);
    tx.aiUsage.aggregate.mockResolvedValue({ _sum: { cost: 0.999 } });
    await expect(meter.reserve(caller, 'demo', 128)).rejects.toMatchObject({
      status: 429,
    });
    expect(create.mock.calls[1][0].data.cost).toBeNull();
  });
  const previous = {
    started: new Date('2026-12-16T00:59:45Z'),
    feature: 'form',
    total: 100,
    status: 'OK',
  };
  it('logs a denial and waits for the oldest counted call to expire', async () => {
    const { meter, create } = setup([previous, previous, previous]);
    await expect(meter.reserve(caller, 'demo')).rejects.toMatchObject({
      response: expect.objectContaining({ retryAfter: 45 }),
    });
    expect(create.mock.calls[0][0].data.status).toBe('LIMIT');
  });
  it('combines both features for the daily token threshold', async () => {
    const { meter } = setup([{ ...previous, total: 50000, feature: 'fill' }]);
    await expect(meter.reserve(caller, 'demo')).rejects.toMatchObject({
      status: 429,
    });
  });
  it('resets the token threshold at Vietnam midnight', async () => {
    const { meter } = setup([
      { ...previous, started: new Date('2026-12-15T16:59:59Z'), total: 50000 },
    ]);
    await expect(meter.reserve(caller, 'demo')).resolves.toMatchObject({
      cap: 8192,
    });
  });
  it('does not start another generation while one is running', async () => {
    const { meter } = setup([
      { ...previous, status: 'PENDING', feature: 'fill' },
    ]);
    await expect(meter.reserve(caller, 'demo')).rejects.toMatchObject({
      status: 429,
    });
  });
  it('saves provider totals and the cost at the prices applicable to this call', async () => {
    const { meter, update } = setup();
    const ticket = await meter.reserve(caller, 'demo');
    await meter.finish({ ...ticket, input: 1, output: 2 }, 'OK', 75, {
      promptTokenCount: 100,
      candidatesTokenCount: 10,
      thoughtsTokenCount: 5,
      totalTokenCount: 115,
    });
    expect(update.mock.calls[0][0].data).toEqual({
      status: 'OK',
      duration: 75,
      input: 100,
      output: 15,
      total: 115,
      cost: 130 / 1e6,
    });
  });
  it('filters the log count and rows together before paging', async () => {
    const { tx, meter } = setup();
    tx.aiUsage.count.mockResolvedValue(12);

    const result = await meter.logs(7, 4, 'form', 'OK', 'NV_01');

    expect(result).toEqual({ logs: [], total: 12, page: 2, pageSize: 10 });
    const [filter] = tx.aiUsage.count.mock.calls[0];
    expect(filter.where).toMatchObject({
      feature: 'form',
      status: 'OK',
      started: {
        gte: new Date('2026-12-09T17:00:00Z'),
        lt: new Date('2026-12-16T17:00:00Z'),
      },
      OR: expect.arrayContaining([
        {
          assignment: {
            user: {
              employeeCode: { contains: 'NV\\_01', mode: 'insensitive' },
            },
          },
        },
      ]),
    });
    expect(tx.aiUsage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: filter.where,
        skip: 10,
        take: 10,
      }),
    );
  });
  it('uses the same custom limits for AI usage, feedback and logs while keeping the monthly budget', async () => {
    const { tx, meter } = setup();
    const from = new Date('2026-11-29T17:00:00Z');
    const to = new Date('2026-12-02T17:00:00Z');
    await meter.report({ from, to }, 1);
    await meter.logs({ from, to }, 1, '', '', '');
    const [, lowerBound, upperBound] = tx.$queryRaw.mock.calls[0];
    expect([lowerBound, upperBound]).toEqual([from, to]);
    expect(tx.aiUsage.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ started: { gte: from, lt: to } }),
      }),
    );
    expect(tx.aiFeedback.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { createdAt: { gte: from, lt: to } },
      }),
    );
    expect(tx.aiUsage.aggregate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { started: { gte: new Date('2026-11-30T17:00:00Z') } },
      }),
    );
  });
  it('saves overrides for both employees and roles through the policy endpoint', async () => {
    const { tx, meter } = setup();
    const current = await meter['policy'](tx as never);
    const limits = {
      enabled: true,
      limit: 4,
      minutes: 1,
      daily: 20,
      tokens: 1000,
      until: '',
    };
    const overrides = [
      { ...limits, kind: 'user', id: '5b11dbbb-da1e-49fa-8a6f-77b172d6b0b9' },
      { ...limits, kind: 'role', id: '72f7cdb6-0718-4bb3-9b37-458b40f14171' },
    ];

    await expect(
      meter.save(caller.assignment, {
        revision: current.revision,
        settings: { ...current.settings, overrides },
      }),
    ).resolves.toEqual({ revision: 1 });

    expect(tx.aiPolicy.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({
          settings: expect.objectContaining({ overrides }),
        }),
      }),
    );
    expect(tx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ eventType: 'AI_SETTINGS_CHANGED' }),
      }),
    );
  });
});
