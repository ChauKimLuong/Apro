import type { Actor } from '@/features/auth/types';
import { can } from '@/features/permissions/can';
import { loadRequestRows } from '@/features/requests/api';
import { requestStatuses, type RequestStatus } from '@/features/requests/types';
import type { DashboardData } from './api';

export async function loadAproDashboard(actor: Actor, signal: AbortSignal): Promise<DashboardData> {
  const [mine, inbox] = await Promise.all([
    loadRequestRows(false, actor, signal),
    can(actor, 'REQUEST_APPROVE') ? loadRequestRows(true, actor, signal) : [],
  ]);
  const counts = Object.fromEntries(requestStatuses.map((status) => [status, 0])) as Record<RequestStatus, number>;
  for (const item of mine) counts[item.status]++;
  const now = new Date();
  const byMonth = Array.from({ length: 6 }, (_, index) => {
    const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + index, 1)).toISOString().slice(0, 7);
    return { month, count: mine.filter((row) => row.submitted_at?.startsWith(month)).length };
  });
  const daysSinceMonday = (now.getUTCDay() + 6) % 7;
  const monday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - daysSinceMonday * 86400000;
  const byWeek = Array.from({ length: 6 }, (_, index) => {
    const start = monday - (5 - index) * 604800000;
    return { week: new Date(start).toISOString().slice(0, 10), count: mine.filter((row) => {
      const submitted = Date.parse(row.submitted_at ?? '');
      return submitted >= start && submitted < start + 604800000;
    }).length };
  });
  return {
    mine: counts, total: mine.length, pendingInbox: inbox.length, recent: mine.slice(0, 6),
    personalQueue: mine.filter(({ status }) => ['DRAFT', 'PENDING', 'RETURNED'].includes(status)).slice(0, 3),
    inbox: inbox.slice(0, 3), byMonth, byWeek, averageHours: 0,
    approvalRate: counts.APPROVED + counts.REJECTED
      ? Math.round(100 * counts.APPROVED / (counts.APPROVED + counts.REJECTED)) : 0,
  };
}
