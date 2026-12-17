// Widget API gate: CORS for every response, OPTIONS preflight, and a Bearer token (WIDGET_TOKEN).
// The team access key (QUEST_KEY) is not used or accepted here; /api/state keeps its own check.
import { CORS, fail, tokenOk, HttpError } from '../../../lib/board.js';

export async function onRequest({ request, env, next }) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (!env.WIDGET_TOKEN || env.WIDGET_TOKEN.length < 32) return fail(500, 'WIDGET_TOKEN is not configured');
  const m = /^Bearer\s+(\S+)$/i.exec(request.headers.get('Authorization') || '');
  if (!m) return fail(401, 'Missing bearer token');
  if (!(await tokenOk(m[1], env.WIDGET_TOKEN))) return fail(401, 'Invalid token');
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
