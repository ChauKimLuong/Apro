import { defaults } from '../workday';
import { findFormDateRanges, isFormDate } from './form-date-ranges';

export const leaveDaysKey = '@leaveDays';

export type LeaveDaysConfig = {
  startFieldKey: string;
  endFieldKey: string;
  method: 'WEEKDAYS';
};

export function readLeaveDaysConfig(
  value: unknown,
): LeaveDaysConfig | undefined {
  if (!value || typeof value !== 'object') return;
  if (
    'startFieldKey' in value &&
    typeof value.startFieldKey === 'string' &&
    'endFieldKey' in value &&
    typeof value.endFieldKey === 'string' &&
    value.startFieldKey !== value.endFieldKey &&
    'method' in value &&
    value.method === 'WEEKDAYS'
  ) {
    const { startFieldKey, endFieldKey, method } = value;
    return { startFieldKey, endFieldKey, method };
  }
}

type DateField = Parameters<typeof findFormDateRanges>[0][number];

export function formDateRanges(fields: DateField[], config?: LeaveDaysConfig) {
  const ranges = findFormDateRanges(fields);
  if (!config) return ranges;
  const start = fields.find(({ key }) => key === config.startFieldKey);
  const end = fields.find(({ key }) => key === config.endFieldKey);
  if (!start || !end) return ranges;
  const configuredKeys = new Set([start.key, end.key]);
  const otherRanges = ranges.filter(
    ({ startKey, endKey }) =>
      !configuredKeys.has(startKey) && !configuredKeys.has(endKey),
  );
  return [
    ...otherRanges,
    {
      startKey: start.key,
      endKey: end.key,
      message: `“${end.label}” phải từ “${start.label}” trở đi.`,
    },
  ];
}

export function countLeaveDays(
  start: unknown,
  end: unknown,
  calendar = defaults,
): number | undefined {
  if (!isFormDate(start) || !isFormDate(end) || end < start) return;

  // Work in UTC so each date advances by one calendar day.
  const first = new Date(start + 'T00:00:00Z');
  const last = Date.parse(end + 'T00:00:00Z');
  const days = (last - first.getTime()) / 86_400_000 + 1;
  let total = Math.floor(days / 7) * 5;
  for (let offset = 0; offset < days % 7; offset++) {
    const weekday = (first.getUTCDay() + offset) % 7;
    if (weekday >= 1 && weekday <= 5) total++;
  }
  for (const d of calendar.holidays)
    if (d >= start && d <= end && new Date(d).getUTCDay() % 6 !== 0) total--;
  for (const d of calendar.makeup)
    if (d >= start && d <= end && new Date(d).getUTCDay() % 6 === 0) total++;
  return total;
}

export function submittedLeaveDays(
  config: LeaveDaysConfig | undefined,
  values: Record<string, unknown>,
  calendar = defaults,
) {
  if (!config) return {};
  const leaveDays = countLeaveDays(
    values[config.startFieldKey],
    values[config.endFieldKey],
    calendar,
  );
  if (leaveDays === undefined)
    throw new Error('Missing valid leave dates in submission');
  return { computed: { leaveDays } };
}
