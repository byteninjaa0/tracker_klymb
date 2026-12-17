// Public widget API: no auth on /api/widget/* (by request). CORS on every response and OPTIONS preflight.
// The team access key gate stays on /api/state; nothing here reads or accepts it.
// Set WIDGET_API=off in Cloudflare Pages to switch these routes off.
import { CORS, fail, HttpError } from '../../../lib/board.js';

export async function onRequest({ request, env, next }) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (String(env.WIDGET_API || '').toLowerCase() === 'off') return fail(404, 'The widget API is switched off');
  try {
    const res = await next();
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(CORS)) out.headers.set(k, v);
    if (!out.headers.get('Content-Type')?.includes('application/json')) return fail(404, 'Not found');
    return out;
  } catch (e) {
    if (e instanceof HttpError) return fail(e.status, e.message);
    console.error(e);
    return fail(500, 'Server error');
  }
}
