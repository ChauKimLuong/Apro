import { ApiError } from '@/lib/api/errors';

let assignmentId = '';
let assignmentScope = new AbortController();

export function setApiAssignment(id: string) {
  if (id === assignmentId) return;
  assignmentScope.abort();
  assignmentScope = new AbortController();
  assignmentId = id;
}

type Options = { signal?: AbortSignal; unscoped?: boolean };

function notifyLogout(method: string, path: string) {
  if (method === 'POST' && (path === 'auth/logout' || path === 'auth/password')) {
    try {
      localStorage.setItem('apro:logout', String(Date.now()));
    } catch {
      // Session polling remains available if this browser blocks storage.
    }
  }
}
export async function aproFetch(
  path: string,
  method = 'GET',
  body?: unknown,
  { signal, unscoped = false }: Options = {},
) {
  const headers = new Headers();
  const multipart = body instanceof FormData;
  if (body !== undefined && !multipart) headers.set('Content-Type', 'application/json');
  if (!unscoped && assignmentId) headers.set('X-Employee-Assignment-Id', assignmentId);
  const scope = !unscoped ? assignmentScope.signal : undefined;
  const signals = [signal, scope].filter((item): item is AbortSignal => !!item);
  const response = await fetch('/api/' + path, {
    method,
    credentials: 'same-origin',
    headers,
    body: multipart ? body : body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
    signal: signals.length ? AbortSignal.any(signals) : undefined,
  }).catch((error: unknown) => {
    signal?.throwIfAborted();
    scope?.throwIfAborted();
    // A network failure leaves the outcome of a write unknown.
    if (error instanceof TypeError) {
      throw new Error('Không kết nối được với máy chủ. Vui lòng kiểm tra kết nối mạng.', { cause: error });
    }
    throw error;
  });
  scope?.throwIfAborted();
  if (response.ok) {
    notifyLogout(method, path);
    return response;
  }
  const data = await response.json().catch(() => ({}));
  scope?.throwIfAborted();
  if (response.status === 401 && !['auth/login', 'auth/me'].includes(path) &&
      typeof window !== 'undefined') {
    window.dispatchEvent(new Event('flowpilot:session-expired'));
  }
  throw new ApiError(
    Array.isArray(data.message) ? data.message.join(', ') : data.message || 'Có lỗi xảy ra.',
    response.status,
    Array.isArray(data.errors)
      ? Object.fromEntries(data.errors.map(({ field, message }: { field: string; message: string }) => [field.replace(/^values\./, ''), message]))
      : data.errors,
    data.code,
    data.retryAfter,
  );
}

export async function api<T = any>(
  path: string,
  method = 'GET',
  body?: unknown,
  options?: Options,
): Promise<T> {
  const response = await aproFetch(path, method, body, options);
  return response.status === 204 ? undefined as T : response.json();
}
