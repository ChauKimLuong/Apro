jest.mock('@nestjs/config', () => ({ ConfigService: class {} }));
import { ConfigService } from '@nestjs/config';
import { DatabaseService } from '../../database/database.service';
import { AiMeter, type Caller } from './ai-meter';

jest.mock('../../database/database.service', () => ({
  DatabaseService: class {},
}));
jest.mock('../../generated/prisma/client', () => ({ Prisma: {} }));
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
  const create = jest.fn().mockResolvedValue({ id: 'call' });
  const update = jest.fn();
  const tx = {
    $executeRaw: jest.fn(),
    aiPolicy: { findUnique: jest.fn().mockResolvedValue(null) },
    employeeAssignment: {
      findFirst: jest.fn().mockResolvedValue({ roleAssignments: [] }),
    },
    aiUsage: { findMany: jest.fn().mockResolvedValue(entries), create, update },
  };
  const db = {
    ...tx,
    $transaction: (fn: (client: typeof tx) => unknown) => fn(tx),
  };
  return {
    meter: new AiMeter(db as unknown as DatabaseService, new ConfigService()),
    create,
    update,
  };
}
describe('AI metering', () => {
  beforeEach(() => {jest.useFakeTimers().setSystemTime(new Date('2026-12-16T01:00:00Z'));});
  afterEach(() => {
    jest.useRealTimers();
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
});
