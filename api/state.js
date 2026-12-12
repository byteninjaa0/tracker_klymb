// Shared board storage for Klymb Quest HQ.
// GET  /api/state            -> { revision, state }   (state is null until the first save)
// PUT  /api/state {revision, state} -> { revision }    (409 if someone else saved first)
// Every request needs the header  X-Quest-Key: <QUEST_KEY>
import { neon } from '@neondatabase/serverless';
import { timingSafeEqual, createHash } from 'node:crypto';

const MAX_BYTES = 2_000_000;
let ready = null;

function db() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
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
  if (!expected || typeof given !== 'string' || !given) return false;
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

function looksValid(s) {
  return s && typeof s === 'object' && s.version === 1 && Array.isArray(s.tasks) && Array.isArray(s.log) &&
    Array.isArray(s.campaigns) && s.xp && typeof s.xp === 'object' && s.brief && typeof s.brief === 'object';
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!process.env.QUEST_KEY) return res.status(500).json({ error: 'QUEST_KEY is not configured' });
  if (!keyOk(req.headers['x-quest-key'])) return res.status(401).json({ error: 'Invalid access key' });

  try {
    const sql = db();
    await ensureTable(sql);

    if (req.method === 'GET') {
      const [row] = await sql`SELECT revision, state FROM quest_state WHERE id = 1`;
      return res.status(200).json({ revision: row.revision, state: row.state });
    }

    if (req.method === 'PUT') {
      let body = req.body;
      if (typeof body === 'string') { try { body = JSON.parse(body); } catch { return res.status(400).json({ error: 'Bad JSON' }); } }
      const { revision, state } = body || {};
      if (!Number.isInteger(revision) || !looksValid(state)) return res.status(400).json({ error: 'Invalid state' });
      const json = JSON.stringify(state);
      if (json.length > MAX_BYTES) return res.status(413).json({ error: 'State too large' });
      const rows = await sql`UPDATE quest_state
        SET state = ${json}::jsonb, revision = revision + 1, updated_at = now()
        WHERE id = 1 AND revision = ${revision}
        RETURNING revision`;
      if (!rows.length) return res.status(409).json({ error: 'Revision conflict' });
      return res.status(200).json({ revision: rows[0].revision });
    }

    res.setHeader('Allow', 'GET, PUT');
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Server error' });
  }
}
