// PATCH /api/widget/missions/:id  {status: "done" | "todo"} -> the updated mission
import { json, fail, updateBoard, setStatus, toMission, widgetOwner } from '../../../../lib/board.js';

export async function onRequest({ request, env, params }) {
  if (request.method !== 'PATCH') return fail(405, 'Method not allowed');
  const id = String(params.id || '');
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) return fail(400, 'Invalid mission id');
  let body;
  try { body = await request.json(); } catch { return fail(400, 'Body must be JSON: {"status": "done" | "todo"}'); }
  if (!['done', 'todo'].includes(body?.status)) return fail(400, 'status must be "done" or "todo"');
  const who = widgetOwner(env), origin = new URL(request.url).origin;
  const r = await updateBoard(env, state => { const x = setStatus(state, id, who, body.status); return { t: { ...x.t }, status: x.status, due: x.due }; });
  const m = toMission(r.t, r.status, origin);
  if (r.due) m.due = r.due;
  return json(200, m);
}
