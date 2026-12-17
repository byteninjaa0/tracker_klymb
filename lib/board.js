// Shared helpers for the widget API: read and write the same board row that /api/state uses.
export const OWNERS = ['Suyash', 'Sohail', 'Sarthak'];
export const AREAS = ['Hackathons', 'Webinars', 'Growth', 'B2B', 'B2C & Community', 'Platform', 'Courses', 'Socials'];
const PR = ['P0', 'P1', 'P2', 'P3'];
const XP = { P0: 40, P1: 25, P2: 15, P3: 8 };

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '86400'
};

export const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS }
});
export const fail = (status, error) => json(status, { error });

export class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }

// Neon's HTTPS SQL endpoint (same protocol as @neondatabase/serverless). NEON_HTTP_ENDPOINT overrides it for local tests.
async function sql(env, query, params = []) {
  if (!env.DATABASE_URL) throw new HttpError(500, 'DATABASE_URL is not configured');
  const endpoint = env.NEON_HTTP_ENDPOINT || 'https://' + new URL(env.DATABASE_URL).hostname.replace(/^[^.]+\./, 'api.') + '/sql';
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Neon-Connection-String': env.DATABASE_URL, 'Neon-Raw-Text-Output': 'true', 'Neon-Array-Mode': 'false' },
    body: JSON.stringify({ query, params: params.map(v => v == null ? null : String(v)) })
  });
  if (!res.ok) throw new HttpError(502, 'Database error');
  return (await res.json()).rows || [];
}

export async function loadBoard(env) {
  const [row] = await sql(env, 'SELECT revision, state FROM quest_state WHERE id = 1');
  if (!row || row.state == null) throw new HttpError(409, 'The board has no data yet. Open the board once first.');
  return { revision: Number(row.revision), state: JSON.parse(row.state) };
}

async function saveBoard(env, revision, state) {
  const rows = await sql(env, 'UPDATE quest_state SET state = $1::jsonb, revision = revision + 1, updated_at = now() WHERE id = 1 AND revision = $2 RETURNING revision', [JSON.stringify(state), revision]);
  return rows.length ? Number(rows[0].revision) : null;
}

// Load, change and save with the board's revision check; retry if a teammate saved in between.
export async function updateBoard(env, change) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const { revision, state } = await loadBoard(env);
    const result = change(state);
    if (await saveBoard(env, revision, state) !== null) return result;
  }
  throw new HttpError(409, 'The board is busy. Try again.');
}

export const widgetOwner = env => OWNERS.includes(env.WIDGET_OWNER) ? env.WIDGET_OWNER : 'Sohail';

export const today = () => {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  return ['year', 'month', 'day'].map(k => p.find(x => x.type === k).value).join('-');
};
const plus = (d, n) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const dow = d => new Date(d + 'T12:00:00Z').getUTCDay();
const isWork = (d, w) => w === 'all' || (w === 'mon-sat' ? dow(d) !== 0 : ![0, 6].includes(dow(d)));
const firstWork = (d, w) => { while (!isWork(d, w)) d = plus(d, 1); return d; };
const nextDue = (d, r, w) => r === 'Weekly' ? plus(d, 7) : r === 'Workdays' ? firstWork(plus(d, 1), w) : plus(d, 1);
const isOpen = t => !['Done', 'Cancelled'].includes(t.status);
const uid = () => crypto.randomUUID();

const completionToday = (state, id, d) => [...state.log].reverse().find(x => x.taskId === id && x.date === d && x.xp > 0 && String(x.kind).startsWith('Verified'));

export function toMission(t, status, origin) {
  const m = { id: t.id, title: t.title, status, priority: t.priority, url: origin + '/#m=' + encodeURIComponent(t.id) };
  if (t.due) m.due = t.due;
  return m;
}

// Today's missions for one person: open ones due today or earlier, then ones finished today.
export function missionsToday(state, who, origin) {
  const d = today(), seen = new Set();
  const rank = t => ['In progress', 'Review'].includes(t.status) ? 0 : t.status === 'Blocked' ? 3 : t.due < d ? 1 : 2;
  const todo = state.tasks.filter(t => t.owner === who && isOpen(t) && t.due && t.due <= d)
    .sort((a, b) => rank(a) - rank(b) || PR.indexOf(a.priority) - PR.indexOf(b.priority) || a.due.localeCompare(b.due) || a.title.localeCompare(b.title))
    .map(t => { seen.add(t.id); return toMission(t, 'todo', origin); });
  const done = [];
  for (const x of [...state.log].reverse()) {
    if (x.owner !== who || x.date !== d || !(x.xp > 0) || !String(x.kind).startsWith('Verified') || seen.has(x.taskId)) continue;
    const t = state.tasks.find(k => k.id === x.taskId);
    if (!t) continue;
    seen.add(t.id);
    done.push({ ...toMission(t, 'done', origin), due: x.due || t.due || undefined });
  }
  return [...todo, ...done].slice(0, 100);
}

export function createMission(state, who, title) {
  const d = today();
  const t = { id: uid(), title, area: 'Growth', owner: who, priority: 'P2', repeat: 'Once', due: d, status: 'Ready',
    gate: 'Added from the phone widget. Edit this to say what done looks like.', note: '', dependency: '', evidence: '', campaign: '', campaignId: '' };
  state.tasks.push(t);
  return t;
}

// Mark done: same XP and log as the board's "I finished it". Mark todo: undo today's completion.
export function setStatus(state, id, who, status) {
  const t = state.tasks.find(k => k.id === id);
  if (!t) throw new HttpError(404, 'Mission not found');
  if (t.owner !== who) throw new HttpError(403, 'This mission belongs to someone else');
  const d = today();
  if (status === 'done') {
    if (t.status === 'Done') return { t, status: 'done' };
    if (t.status === 'Cancelled') throw new HttpError(409, 'This mission was cancelled');
    const c0 = t.repeat !== 'Once' && completionToday(state, id, d);
    if (c0 && t.due > d) return { t, status: 'done', due: c0.due };
    if (t.status === 'Blocked') throw new HttpError(409, 'This mission is marked stuck. Unstick it on the board first.');
    if (!t.due) throw new HttpError(409, 'Give this mission a date on the board first');
    if (t.repeat !== 'Once' && t.due > d) throw new HttpError(409, 'This repeating mission is not due until ' + t.due);
    const was = t.due, onTime = t.due >= d, xp = (XP[t.priority] || 0) + (onTime ? 5 : 0);
    state.xp[t.owner] = (state.xp[t.owner] || 0) + xp;
    state.log.push({ id: uid(), taskId: t.id, title: t.title, owner: t.owner, kind: 'Verified' + (onTime ? ' · on time' : ' · late'), detail: 'Marked done from the phone widget', xp, date: d, due: t.due });
    if (t.repeat !== 'Once') Object.assign(t, { status: 'Ready', due: nextDue(t.due, t.repeat, state.workweek || 'mon-fri'), note: '', evidence: 'Marked done from the phone widget', transfer: null });
    else Object.assign(t, { status: 'Done', evidence: 'Marked done from the phone widget', transfer: null });
    return { t, status: 'done', due: was };
  }
  // status === 'todo'
  const c = completionToday(state, id, d);
  if (!c) {
    if (t.status === 'Done') throw new HttpError(409, 'This mission was finished on an earlier day and can only be reopened on the board');
    if (!isOpen(t)) throw new HttpError(409, 'This mission was cancelled');
    return { t, status: 'todo' };
  }
  state.xp[t.owner] = Math.max(0, (state.xp[t.owner] || 0) - c.xp);
  state.log = state.log.filter(x => x.id !== c.id);
  Object.assign(t, { status: 'Ready', due: c.due || t.due, evidence: '' });
  return { t, status: 'todo' };
}

// Constant-time comparison of SHA-256 digests.
export async function tokenOk(given, expected) {
  if (!given || !expected) return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(given)), crypto.subtle.digest('SHA-256', enc.encode(expected))]);
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0; for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}
