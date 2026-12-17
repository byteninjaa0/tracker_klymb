// GET  /api/widget/missions  -> today's missions for the widget owner
// POST /api/widget/missions  {title} -> new mission (todo, due today)
import { json, fail, loadBoard, updateBoard, missionsToday, createMission, toMission, widgetOwner } from '../../../../lib/board.js';

export async function onRequest({ request, env }) {
  const who = widgetOwner(env), origin = new URL(request.url).origin;
  if (request.method === 'GET') {
    const { state } = await loadBoard(env);
    return json(200, missionsToday(state, who, origin));
  }
  if (request.method === 'POST') {
    let body;
    try { body = await request.json(); } catch { return fail(400, 'Body must be JSON: {"title": "..."}'); }
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    if (!title) return fail(400, 'title is required');
    if (title.length > 140) return fail(400, 'title must be 140 characters or fewer');
    const t = await updateBoard(env, state => ({ ...createMission(state, who, title) }));
    return json(201, toMission(t, 'todo', origin));
  }
  return fail(405, 'Method not allowed');
}
