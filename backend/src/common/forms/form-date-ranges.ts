import { isDateString } from 'class-validator';

type DateField = { key: string; label: string; type: string };

export type FormDateRange = {
  startKey: string;
  endKey: string;
  message: string;
};

const markers = [
  {
    name: 'travel',
    start: /\b(?:ngay di|khoi hanh|xuat phat|departure|depart)\b/,
    end: /\b(?:ngay ve|tro ve|return)\b/,
  },
  {
    name: 'period',
    start: /\b(?:bat dau|start|begin|tu ngay|ngay tu|from)\b/,
    end: /\b(?:ket thuc|end|finish|den ngay|ngay den|until|to)\b/,
  },
];

export function isFormDate(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    isDateString(value, { strict: true })
  );
}

function dateFieldMarker(value: string) {
  const words = value
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replaceAll('đ', 'd')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

  for (const { name, start, end } of markers) {
    const isStart = start.test(words);
    const isEnd = end.test(words);
    if (isStart === isEnd) continue;
    const context = words
      .replace(isStart ? start : end, ' ')
      .replace(/\b(?:ngay|date|thoi gian)\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return {
      group: name + '/' + context,
      side: isStart ? 'start' : 'end',
    } as const;
  }
}

function pairDateFields(
  fields: DateField[],
  source: 'key' | 'label',
): FormDateRange[] {
  const pairs = new Map<string, { start: DateField[]; end: DateField[] }>();
  for (const field of fields) {
    if (field.type !== 'DATE') continue;
    const marker = dateFieldMarker(field[source]);
    if (!marker) continue;

    let pair = pairs.get(marker.group);
    if (!pair) {
      pair = { start: [], end: [] };
      pairs.set(marker.group, pair);
    }
    pair[marker.side].push(field);
  }

  // A pair is usable only when each side identifies one date field.
  return [...pairs.values()].flatMap(({ start, end }) =>
    start.length === 1 && end.length === 1
      ? [
          {
            startKey: start[0].key,
            endKey: end[0].key,
            message:
              '“' + end[0].label + '” phải từ “' + start[0].label + '” trở đi.',
          },
        ]
      : [],
  );
}

export function findFormDateRanges(fields: DateField[]): FormDateRange[] {
  const keyRanges = pairDateFields(fields, 'key');
  const pairedKeys = new Set(
    keyRanges.flatMap(({ startKey, endKey }) => [startKey, endKey]),
  );
  const otherFields = fields.filter(({ key }) => !pairedKeys.has(key));
  return [...keyRanges, ...pairDateFields(otherFields, 'label')];
}

export function validateFormDateRanges(
  fields: DateField[],
  input: Record<string, unknown>,
  ranges = findFormDateRanges(fields),
) {
  return ranges.flatMap(({ startKey, endKey, message }) => {
    const start = Object.hasOwn(input, startKey) ? input[startKey] : undefined;
    const end = Object.hasOwn(input, endKey) ? input[endKey] : undefined;
    return isFormDate(start) && isFormDate(end) && end < start
      ? [{ field: 'values.' + endKey, message }]
      : [];
  });
}

export function validateSubmittedFormDateRanges(
  fields: DateField[],
  data: unknown,
  ranges?: FormDateRange[],
) {
  if (
    !data ||
    typeof data !== 'object' ||
    Array.isArray(data) ||
    !('values' in data)
  )
    return [];
  const { values } = data;
  if (!values || typeof values !== 'object' || Array.isArray(values)) return [];
  return validateFormDateRanges(
    fields,
    values as Record<string, unknown>,
    ranges,
  );
}
