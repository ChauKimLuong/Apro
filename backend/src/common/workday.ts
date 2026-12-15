import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
export const defaults = {
  holidays: [] as string[],
  makeup: [] as string[],
  start: 8,
  end: 17,
  business: false,
  quota: 0,
  retention: 0,
};
export type Policy = typeof defaults;
export async function policy(tx: Prisma.TransactionClient) {
  const row = await tx.workplaceSetting.findUnique({ where: { id: 1 } });
  return { ...defaults, ...(row?.settings as Partial<Policy>) };
}
export function parsePolicy(p: Policy) {
  const dates = (a: string[]) =>
    Array.isArray(a) &&
    a.length <= 500 &&
    a.every(
      (d) =>
        typeof d === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(d) &&
        Number.isFinite(Date.parse(d)) &&
        new Date(d).toISOString().slice(0, 10) === d,
    ) &&
    new Set(a).size === a.length;
  if (
    !p ||
    !dates(p.holidays) ||
    !dates(p.makeup) ||
    p.makeup.some((d) => p.holidays.includes(d)) ||
    typeof p.business !== 'boolean' ||
    ![p.start, p.end, p.quota, p.retention].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    ) ||
    p.start >= p.end ||
    p.end > 24 ||
    p.quota > 10000000 ||
    p.retention > 36500
  )
    throw new BadRequestException(
      'Kiểm tra ngày trùng, giờ làm việc và hạn mức.',
    );
  return Object.fromEntries(
    Object.keys(defaults).map((k) => [k, p[k as keyof Policy]]),
  ) as Policy;
}
export function deadline(at: Date, minutes: number, p: Policy) {
  if (!p.business) return new Date(+at + minutes * 60000);
  const zone = 7 * 3600000;
  let cursor = +at + zone,
    left = minutes * 60000;
  while (left > 0) {
    const day = Math.floor(cursor / 86400000) * 86400000,
      date = new Date(day),
      key = date.toISOString().slice(0, 10);
    if (
      p.makeup.includes(key) ||
      (!p.holidays.includes(key) && date.getUTCDay() % 6 !== 0)
    ) {
      cursor = Math.max(cursor, day + p.start * 3600000);
      const available = Math.max(0, day + p.end * 3600000 - cursor);
      if (left <= available) return new Date(cursor + left - zone);
      left -= available;
    }
    cursor = day + 86400000;
  }
  return at;
}
