import { NextRequest, NextResponse } from 'next/server';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
async function readBody(req: NextRequest) {
  let body: Uint8Array | undefined;
  if (!['GET', 'HEAD'].includes(req.method) && req.body) {
    const reader = req.body.getReader(),
      chunks: Uint8Array[] = [],
      limit = 11 * 1024 * 1024;
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel();
        return NextResponse.json(
          { message: 'Nội dung vượt giới hạn cho phép.' },
          { status: 413 },
        );
      }
      chunks.push(value);
    }
    body = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      body.set(chunk, offset);
      offset += chunk.byteLength;
    }
  }
  return body;
}
async function proxy(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  if (path.some((segment) => segment === '.' || segment === '..')) {
    return NextResponse.json({ message: 'Đường dẫn API không hợp lệ.' }, { status: 400 });
  }
  const url =
    (process.env.APRO_API_URL || 'http://127.0.0.1:3002').replace(/\/+$/, '') +
    '/' +
    path.map(encodeURIComponent).join('/') +
    req.nextUrl.search;
  const headers = new Headers();
  for (const h of ['content-type', 'user-agent', 'cookie', 'x-employee-assignment-id']) {
    const v = req.headers.get(h);
    if (v) headers.set(h, v);
  }
  try {
    const body = await readBody(req);
    if (body instanceof NextResponse) return body;
    const upstream = await fetch(url, {
      method: req.method,
      headers,
      body: body as BodyInit | undefined,
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.any([req.signal, AbortSignal.timeout(path.some(x=>['ai-draft','ai-fill'].includes(x))?130000:15000)]),
    });
    const result = new NextResponse(upstream.body, {
      status: upstream.status,
      headers: {
        'Content-Type': upstream.headers.get('content-type') || 'application/json',
        'Cache-Control': 'no-store',
      },
    });
    for (const cookie of upstream.headers.getSetCookie())
      result.headers.append('Set-Cookie', cookie);
    for (const name of ['content-disposition', 'x-content-type-options', 'x-request-id']) {
      const value = upstream.headers.get(name);
      if (value) result.headers.set(name, value);
    }
    return result;
  } catch {
    return NextResponse.json(
      { message: 'Không kết nối được máy chủ. Vui lòng thử lại sau.' },
      { status: 503 },
    );
  }
}
export { proxy as GET, proxy as HEAD, proxy as POST, proxy as PUT, proxy as PATCH, proxy as DELETE };
