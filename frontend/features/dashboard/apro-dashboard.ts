import type { Actor } from '@/features/auth/types';
import { can } from '@/features/permissions/can';
import { displayStatus, loadRequestRows } from '@/features/requests/api';
import { requestStatuses, type RequestStatus } from '@/features/requests/types';
import type { DashboardData } from './api';

export async function loadAproDashboard(actor: Actor, signal: AbortSignal): Promise<DashboardData> {
  const [mine, inbox] = await Promise.all([
    loadRequestRows(false, actor, signal),
    can(actor, 'INBOX_VIEW') ? loadRequestRows(true, actor, signal) : [],
  ]);
  const counts = Object.fromEntries([...requestStatuses, 'BLOCKED'].map((status) => [status, 0])) as Record<
    RequestStatus | 'BLOCKED',
    number
  >;
  for (const item of mine) counts[displayStatus(item)]++;
  const durations = mine.flatMap((row) => {
    if (!row.submitted_at || !row.decidedAt || !['APPROVED', 'REJECTED'].includes(row.status)) return [];
    const hours = (Date.parse(row.decidedAt) - Date.parse(row.submitted_at)) / 3600000;
    return Number.isFinite(hours) && hours >= 0 ? [hours] : [];
  });
  // Group submissions by the same local calendar used by the date filters.
  const localDay = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const now = new Date(localDay(new Date()));
  const days = mine.flatMap((row) => {
    if (!row.submitted_at) return [];
    const day = localDay(new Date(row.submitted_at));
    return Number.isFinite(day) ? [day] : [];
  });
  const byMonth = Array.from({ length: 6 }, (_, index) => {
    const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + index, 1))
      .toISOString()
      .slice(0, 7);
    return { month, count: days.filter((day) => new Date(day).toISOString().startsWith(month)).length };
  });
  const daysSinceMonday = (now.getUTCDay() + 6) % 7;
  const monday =
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - daysSinceMonday * 86400000;
  const byWeek = Array.from({ length: 6 }, (_, index) => {
    const start = monday - (5 - index) * 604800000;
    return {
      week: new Date(start).toISOString().slice(0, 10),
      count: days.filter((submitted) => {
        return submitted >= start && submitted < start + 604800000;
      }).length,
    };
  });
  return {
    mine: counts,
    total: mine.length,
    pendingInbox: inbox.length,
    recent: mine.slice(0, 6),
    personalQueue: mine
      .filter(({ status }) => ['DRAFT', 'PENDING', 'RETURNED'].includes(status))
      .slice(0, 3),
    inbox: inbox.slice(0, 3),
    byMonth,
    byWeek,
    averageHours: durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : 0,
    completedSamples: durations.length,
    overdueInbox: inbox.filter((item) => item.dueAt && Date.parse(item.dueAt) <= Date.now()).length,
    approvalRate:
      counts.APPROVED + counts.REJECTED
        ? Math.round((100 * counts.APPROVED) / (counts.APPROVED + counts.REJECTED))
        : 0,
  };
}
