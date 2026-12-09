import type { NextRequest } from 'next/server';
import { aproPreviewRoute } from '@/lib/apro/gateway.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function route(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return aproPreviewRoute(request, (await context.params).path);
}

export { route as GET, route as POST, route as PUT, route as PATCH, route as DELETE };
