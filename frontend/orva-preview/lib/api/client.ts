import { ApiError } from '@/lib/api/errors';
export async function api<T = any>(
  path: string,
  method = 'GET',
  body?: unknown,
  options: { signal?: AbortSignal } = {},
): Promise<T> {
  const response = await fetch('/api/' + path, {
    method,
    credentials: 'same-origin',
    headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' },
    body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
    cache: 'no-store',
    signal: options.signal,
  });
  const data = await response.json().catch(() => ({ message: 'Phản hồi không hợp lệ.' }));
  if (!response.ok) {
    if (
      response.status === 401 &&
      path !== 'auth/login' &&
      path !== 'auth/me' &&
      typeof window !== 'undefined'
    )
      window.dispatchEvent(new Event('flowpilot:session-expired'));
    throw new ApiError(
      Array.isArray(data.message) ? data.message.join(', ') : data.message || 'Có lỗi xảy ra.',
      response.status,
      data.errors,
      data.code,
    );
  }
  return data;
}
