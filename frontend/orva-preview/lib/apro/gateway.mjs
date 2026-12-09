import { NextResponse } from 'next/server';
import { getRoleContext } from './local-data.mjs';

const assignmentCookie = 'apro_orva_assignment';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class UpstreamError extends Error {
  constructor(response) {
    super('Apro request failed');
    this.response = response;
  }
}

function upstream(path, cookie, assignment, init = {}) {
  const base = new URL(process.env.APRO_PREVIEW_API_URL || 'http://127.0.0.1:3005');
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname)) {
    throw new Error('Apro preview requires a local API.');
  }
  const headers = new Headers();
  if (cookie) headers.set('cookie', cookie);
  if (assignment) headers.set('X-Employee-Assignment-Id', assignment);
  if (init.body) headers.set('Content-Type', 'application/json');
  return fetch(new URL('/' + path, base), {
    ...init, headers, cache: 'no-store', signal: AbortSignal.timeout(12000),
  });
}

async function result(response) {
  if (!response.ok) throw new UpstreamError(response);
  return response.json();
}

function proxyResponse(response) {
  const headers = new Headers({
    'Content-Type': response.headers.get('Content-Type') || 'application/json',
    'Cache-Control': 'no-store',
  });
  for (const cookie of response.headers.getSetCookie()) headers.append('Set-Cookie', cookie);
  return new NextResponse(response.body, { status: response.status, headers });
}

function json(body, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function setAssignment(response, id) {
  const value = id ? encodeURIComponent(id) : '';
  response.headers.append(
    'Set-Cookie',
    assignmentCookie + '=' + value + '; Path=/; SameSite=Strict; HttpOnly' + (id ? '' : '; Max-Age=0'),
  );
}

async function sessionFor(cookie, preferredId, requireSelection = false) {
  const account = await result(await upstream('auth/me', cookie));
  const personalAssignments = account.mustChangePassword ? [] :
    (await result(await upstream('employee-assignments/me', cookie))).data;
  const assignments = personalAssignments.filter(({ canAct }) => canAct);
  const assignmentSummary = (item) => ({
    id: item.id, unitId: item.organizationalUnit.id, unitName: item.organizationalUnit.name,
    positionName: item.position.name, isPrimary: item.isPrimary,
  });
  const preferred = assignments.find(({ id }) => id === preferredId);
  if (requireSelection && !preferred) {
    throw new UpstreamError(json({ message: 'Phân công này hiện không thể thao tác.' }, 403));
  }
  const active = preferred ?? assignments.find(({ isPrimary }) => isPrimary) ?? assignments[0];
  const assignmentId = active?.id ?? '';
  const context = assignmentId
    ? await getRoleContext(account.id, assignmentId)
    : { roles: [], permissions: {} };
  return {
    actor: {
      userId: account.id, fullName: account.fullName, email: account.email, assignmentId,
      unitId: active?.organizationalUnit.id ?? '',
      unitName: active?.organizationalUnit.name ?? '',
      positionName: active?.position.name ?? 'Chưa có phân công',
      ...context,
    },
    assignments: assignments.map(assignmentSummary),
    profileAssignments: personalAssignments.map((item) => ({
      ...assignmentSummary(item),
      type: item.type, startedAt: item.startedAt, endedAt: item.endedAt ?? null,
      managerName: item.manager?.fullName ?? null, canAct: item.canAct,
    })),
    mustChangePassword: account.mustChangePassword,
  };
}

function normalizeRequest(row, actor) {
  return {
    id: row.id, status: row.status === 'NEEDS_REVISION' ? 'RETURNED' : row.status, request_code: null, form_name: row.templateName,
    requester_name: actor.fullName, requester_assignment_id: actor.assignmentId,
    unit_id: actor.unitId, unit_name: actor.unitName, approver_name: null,
    created_at: row.createdAt ?? row.submittedAt ?? '',
    submitted_at: row.submittedAt ?? null,
  };
}

async function requestLists(cookie, actor, includeInbox) {
  if (!actor.assignmentId) return { mine: [], inbox: [] };
  const list = async (path) => (await result(await upstream(path, cookie, actor.assignmentId))).data;
  const [drafts, submitted, tasks] = await Promise.all([
    list('requests/drafts'),
    list('requests/submitted'),
    includeInbox && actor.permissions.REQUEST_APPROVE?.length ? list('approval-tasks/inbox') : [],
  ]);
  return {
    mine: [...drafts, ...submitted].map((row) => normalizeRequest(row, actor))
      .sort((left, right) => right.created_at.localeCompare(left.created_at)),
    inbox: tasks.map((task) => ({
      id: task.taskId, status: 'PENDING', request_code: null, form_name: task.templateName,
      requester_name: task.requesterName, requester_assignment_id: '', unit_id: '',
      unit_name: task.requesterUnitName, approver_name: actor.fullName,
      created_at: task.submittedAt, submitted_at: task.submittedAt,
    })),
  };
}

async function dashboard(cookie, actor) {
  const { mine, inbox } = await requestLists(cookie, actor, true);
  const statuses = { DRAFT: 0, PENDING: 0, RETURNED: 0, APPROVED: 0, REJECTED: 0, CANCELLED: 0 };
  for (const { status } of mine) if (Object.hasOwn(statuses, status)) statuses[status]++;
  const now = new Date();
  const byMonth = Array.from({ length: 6 }, (_, index) => {
    const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + index, 1))
      .toISOString().slice(0, 7);
    return { month, count: mine.filter((item) => item.submitted_at?.startsWith(month)).length };
  });
  const monday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) -
    ((now.getUTCDay() + 6) % 7) * 86_400_000;
  const byWeek = Array.from({ length: 6 }, (_, index) => {
    const start = monday - (5 - index) * 7 * 86_400_000;
    const end = start + 7 * 86_400_000;
    return {
      week: new Date(start).toISOString().slice(0, 10),
      count: mine.filter(({ submitted_at }) => {
        const instant = submitted_at ? Date.parse(submitted_at) : NaN;
        return instant >= start && instant < end;
      }).length,
    };
  });
  return {
    mine: statuses, total: mine.length, pendingInbox: inbox.length, recent: mine.slice(0, 6),
    personalQueue: mine.filter(({ status }) => ['RETURNED', 'DRAFT', 'PENDING'].includes(status)).slice(0, 3),
    inbox: inbox.slice(0, 3), byMonth, byWeek,
    approvalRate: statuses.APPROVED + statuses.REJECTED
      ? Math.round((statuses.APPROVED * 1000) / (statuses.APPROVED + statuses.REJECTED)) / 10
      : null,
  };
}

export async function aproPreviewRoute(request, segments) {
  const path = segments.join('/');
  const cookie = request.headers.get('cookie') ?? '';
  const preferred = request.cookies.get(assignmentCookie)?.value;
  const method = request.method;

  try {
    if (path === 'auth/login' && method === 'POST') {
      const response = await upstream(path, '', undefined, { method, body: await request.text() });
      if (!response.ok) return proxyResponse(response);
      const cookies = response.headers.getSetCookie();
      const sessionCookie = cookies.find((value) => value.startsWith('apro_session='))?.split(';')[0];
      if (!sessionCookie) throw new Error('Missing Apro session on login.');
      const session = await sessionFor(sessionCookie);
      const output = json(session);
      for (const value of cookies) output.headers.append('Set-Cookie', value);
      setAssignment(output, session.actor.assignmentId);
      return output;
    }
    if (path === 'auth/me' && method === 'GET') return json(await sessionFor(cookie, preferred));
    if (path === 'auth/assignment' && method === 'POST') {
      const { assignmentId } = await request.json();
      if (typeof assignmentId !== 'string' || !uuid.test(assignmentId)) {
        return json({ message: 'Vui lòng chọn lại phân công.' }, 400);
      }
      const session = await sessionFor(cookie, assignmentId, true);
      const output = json(session);
      setAssignment(output, session.actor.assignmentId);
      return output;
    }
    if (path === 'auth/logout' && method === 'POST') {
      const output = proxyResponse(await upstream(path, cookie, undefined, { method }));
      setAssignment(output, '');
      return output;
    }
    if (method === 'POST' && ['auth/forgot-password', 'auth/reset-password'].includes(path)) {
      return proxyResponse(await upstream(path, '', undefined, { method, body: await request.text() }));
    }

    if (path === 'profile/access' && method === 'GET') {
      return proxyResponse(await upstream('employee-assignments/me/access', cookie));
    }

    if (segments[0] === 'notifications') {
      const explicitAssignment = request.nextUrl.searchParams.get('assignmentId');
      if (explicitAssignment !== null && !uuid.test(explicitAssignment)) {
        return json({ message: 'Vui lòng chọn lại phân công.' }, 400);
      }
      const assignment = explicitAssignment ?? (await sessionFor(cookie, preferred)).actor.assignmentId;

      // NestJS validates the session, the selected assignment, and the recipient.
      if (path === 'notifications' && method === 'GET') {
        if (!assignment) return json([]);
        const { data } = await result(await upstream(path, cookie, assignment));
        return json(data.map((item) => ({
          id: item.id, type: item.type, title: item.title, message: item.message,
          created_at: item.createdAt, read_at: item.readAt, request_id: item.requestId,
          approval_task_id: item.type === 'REQUEST_REVISION_REQUESTED' ? null : item.approvalTaskId,
        })));
      }
      if (segments.length === 3 && segments[2] === 'read' && method === 'POST') {
        const id = segments[1];
        if (id === 'all') {
          const { data } = await result(await upstream('notifications', cookie, assignment));
          for (const notification of data.filter(({ readAt }) => readAt === null)) {
            await result(await upstream('notifications/' + notification.id + '/read', cookie, assignment, { method: 'PATCH' }));
          }
          return json({ message: 'Đã đánh dấu tất cả thông báo là đã đọc.' });
        }
        if (uuid.test(id)) {
          return proxyResponse(await upstream(path, cookie, assignment, { method: 'PATCH' }));
        }
      }
      return json({ message: 'Không tìm thấy thao tác thông báo.' }, 404);
    }

    const { actor } = await sessionFor(cookie, preferred);
    if (path === 'dashboard' && method === 'GET') return json(await dashboard(cookie, actor));
    if (path === 'requests' && method === 'GET') {
      const query = request.nextUrl.searchParams;
      const showInbox = query.get('view') === 'inbox';
      const lists = await requestLists(cookie, actor, showInbox);
      const term = (query.get('q') || query.get('search') || '').trim().toLowerCase();
      const status = query.get('status');
      const page = Math.max(1, Math.floor(Number(query.get('page')) || 1));
      const pageSize = 10;
      const rows = (showInbox ? lists.inbox : lists.mine).filter(
        (row) => (!status || row.status === status) &&
          (!term || (row.form_name + ' ' + row.requester_name).toLowerCase().includes(term)),
      );
      return json({ items: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length, page, pageSize });
    }
    return json({ message: 'API này chưa được nối trong bản thử Apro.' }, 404);
  } catch (failure) {
    if (failure instanceof UpstreamError) return proxyResponse(failure.response);
    console.error('Apro preview gateway:', failure instanceof Error ? failure.name : 'unknown error');
    return json({ message: 'Không thể kết nối với Apro local. Vui lòng thử lại.' }, 502);
  }
}
