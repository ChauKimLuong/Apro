import { api } from '@/lib/api/client';
import {
  requestStatuses,
  type RequestStatus,
  type RequestSummary,
} from '@/features/requests/types';

export type DashboardData = {
  mine: Record<RequestStatus, number> & { BLOCKED?: number };
  total: number;
  pendingInbox: number;
  recent: RequestSummary[];
  personalQueue: RequestSummary[];
  inbox: RequestSummary[];
  byMonth: { month: string; count: number }[];
  byWeek?: { week: string; count: number }[];
  averageHours: number;
  completedSamples?:number;
  overdueInbox?:number;
  approvalRate: number;
};
const invalid = () => new Error('Dữ liệu tổng quan không hợp lệ. Vui lòng thử lại.');
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid();
  return value as Record<string, unknown>;
}
function text(value: unknown): string {
  if (typeof value !== 'string') throw invalid();
  return value;
}
function nullableText(value: unknown): string | null {
  return value === null ? null : text(value);
}
function date(value: unknown): string {
  const result = text(value);
  if (!Number.isFinite(Date.parse(result))) throw invalid();
  return result;
}
function number(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw invalid();
  return value;
}
function rows(value: unknown): RequestSummary[] {
  if (!Array.isArray(value)) throw invalid();
  return value.map((item) => {
    const row = object(item);
    const status = requestStatuses.find((status) => status === row.status);
    if (!status) throw invalid();
    return {
      id: text(row.id),
      status,
      request_code: nullableText(row.request_code),
      form_name: (text(row.form_name)).toLocaleUpperCase('vi'),
      requester_name: text(row.requester_name),
      requester_assignment_id: text(row.requester_assignment_id),
      unit_id: text(row.unit_id),
      unit_name: text(row.unit_name),
      approver_name: nullableText(row.approver_name),
      created_at: date(row.created_at),
      submitted_at: row.submitted_at === null ? null : date(row.submitted_at),
    };
  });
}
export async function loadDashboard(
  path: string,
  signal: AbortSignal,
  includePersonalQueue = true,
): Promise<DashboardData> {
  const data = object(await api<unknown>(path, 'GET', undefined, { signal }));
  const mine = object(data.mine);
  const counts = {} as Record<RequestStatus, number>;
  for (const status of requestStatuses) counts[status] = number(mine[status]);
  if (!Array.isArray(data.byMonth)) throw invalid();
  const byMonth = data.byMonth.map((item) => {
    const row = object(item);
    return { month: text(row.month), count: number(row.count) };
  });
  let byWeek: DashboardData['byWeek'];
  if (data.byWeek !== undefined) {
    if (!Array.isArray(data.byWeek)) throw invalid();
    byWeek = data.byWeek.map((item) => {
      const row = object(item);
      return { week: text(row.week), count: number(row.count) };
    });
  }
  let personalQueue: RequestSummary[] = [];
  if (data.personalQueue !== undefined) personalQueue = rows(data.personalQueue);
  else if (includePersonalQueue) {
    // Filter before limiting: recent can omit the user's unfinished requests.
    const groups = await Promise.all(
      ['DRAFT', 'PENDING', 'RETURNED'].map(async (status) => {
        const response = object(
          await api<unknown>(
            'requests?' + new URLSearchParams({ view: 'mine', status, page: '1' }),
            'GET',
            undefined,
            { signal },
          ),
        );
        return rows(response.items);
      }),
    );
    personalQueue = groups
      .flat()
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id))
      .slice(0, 3);
  }
  return {
    mine: counts,
    total: number(data.total),
    pendingInbox: number(data.pendingInbox),
    averageHours: number(data.averageHours),
    approvalRate: number(data.approvalRate),
    recent: rows(data.recent),
    inbox: rows(data.inbox),
    personalQueue,
    byMonth,
    byWeek,
  };
}
