// Shared board storage for Klymb Quest HQ (Netlify Function + Neon Postgres).
// GET  /api/state                     -> { revision, state }  (state is null until the first save)
// PUT  /api/state {revision, state}   -> { revision }         (409 if a teammate saved first)
// Every request needs the header  X-Quest-Key: <QUEST_KEY>
import { neon } from '@neondatabase/serverless';
import { timingSafeEqual, createHash } from 'node:crypto';

export const config = { path: '/api/state' };

const MAX_BYTES = 2_000_000;
let ready = null;

const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
});

function db() {
  const url = process.env.NETLIFY_DATABASE_URL || process.env.DATABASE_URL;
  if (!url) throw new Error('No database URL configured');
  return neon(url);
}

async function ensureTable(sql) {
  if (!ready) {
    ready = (async () => {
      await sql`CREATE TABLE IF NOT EXISTS quest_state (
        id INT PRIMARY KEY,
        revision INT NOT NULL DEFAULT 0,
        state JSONB,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`;
      await sql`INSERT INTO quest_state (id, revision, state) VALUES (1, 0, NULL) ON CONFLICT (id) DO NOTHING`;
    })().catch(e => { ready = null; throw e; });
  }
  return ready;
}

function keyOk(given) {
  const expected = process.env.QUEST_KEY;
  if (!expected || !given) return false;
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

const looksValid = s => s && typeof s === 'object' && s.version === 1 && Array.isArray(s.tasks) &&
  Array.isArray(s.log) && Array.isArray(s.campaigns) && s.xp && typeof s.xp === 'object' && s.brief && typeof s.brief === 'object';

export default async (req) => {
  if (!process.env.QUEST_KEY) return json(500, { error: 'QUEST_KEY is not configured' });
  if (!keyOk(req.headers.get('x-quest-key'))) return json(401, { error: 'Invalid access key' });
  try {
    const sql = db();
    await ensureTable(sql);
    if (req.method === 'GET') {
      const [row] = await sql`SELECT revision, state FROM quest_state WHERE id = 1`;
      return json(200, { revision: row.revision, state: row.state });
    }
    if (req.method === 'PUT') {
      const text = await req.text();
      if (text.length > MAX_BYTES) return json(413, { error: 'State too large' });
      let body; try { body = JSON.parse(text); } catch { return json(400, { error: 'Bad JSON' }); }
      const { revision, state } = body || {};
      if (!Number.isInteger(revision) || !looksValid(state)) return json(400, { error: 'Invalid state' });
      const rows = await sql`UPDATE quest_state
        SET state = ${JSON.stringify(state)}::jsonb, revision = revision + 1, updated_at = now()
        WHERE id = 1 AND revision = ${revision}
        RETURNING revision`;
      if (!rows.length) return json(409, { error: 'Revision conflict' });
      return json(200, { revision: rows[0].revision });
    }
    return json(405, { error: 'Method not allowed' });
  } catch (e) {
    console.error(e);
    return json(500, { error: 'Server error' });
  }
};
