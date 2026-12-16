import { deadline, defaults, parsePolicy } from './workday';
it('keeps continuous time unless enabled and respects Vietnam weekends and holidays', () => {
  const friday = new Date('2026-12-11T09:30Z');
  expect(deadline(friday, 60, defaults).toISOString()).toBe(
    '2026-12-11T10:30:00.000Z',
  );
  const p = { ...defaults, business: true, holidays: ['2026-12-14'] };
  expect(deadline(friday, 60, p).toISOString()).toBe(
    '2026-12-15T01:30:00.000Z',
  );
  expect(
    deadline(friday, 60, { ...p, makeup: ['2026-12-12'] }).toISOString(),
  ).toBe('2026-12-12T01:30:00.000Z');
  expect(() => parsePolicy({ ...p, end: 8 })).toThrow();
});
