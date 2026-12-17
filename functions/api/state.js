// Shared board storage for Klymb Quest HQ (Cloudflare Pages Function + Neon Postgres).
// GET  /api/state                     -> { revision, state }  (state is null until the first save)
// PUT  /api/state {revision, state}   -> { revision }         (409 if a teammate saved first)
// Open by default (no key). With REQUIRE_KEY=on, every request needs the header  X-Quest-Key: <QUEST_KEY>
// Environment variables (Pages → Settings → Variables and Secrets): DATABASE_URL; optional REQUIRE_KEY, QUEST_KEY

const MAX_BYTES = 2_000_000;
let ready = null;

// Minimal client for Neon's HTTPS SQL endpoint (same protocol as @neondatabase/serverless), so no npm packages are needed.
function neon(connectionString, override) {
  const host = new URL(connectionString).hostname.replace(/^[^.]+\./, 'api.');
  const endpoint = override || 'https://' + host + '/sql';
  return async (strings, ...values) => {
    let query = strings[0];
    for (let i = 0; i < values.length; i++) query += '$' + (i + 1) + strings[i + 1];
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Neon-Connection-String': connectionString, 'Neon-Raw-Text-Output': 'true', 'Neon-Array-Mode': 'false' },
      body: JSON.stringify({ query, params: values.map(v => v == null ? null : String(v)) })
    });
    if (!res.ok) throw new Error('Neon ' + res.status + ': ' + (await res.text()).slice(0, 300));
    return (await res.json()).rows || [];
  };
}

const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
});

async function sha(s) { return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))); }
async function keyOk(given, expected) {
  if (!given || !expected) return false;
  const a = await sha(given), b = await sha(expected);
  let diff = 0; for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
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

const looksValid = s => s && typeof s === 'object' && s.version === 1 && Array.isArray(s.tasks) &&
  Array.isArray(s.log) && Array.isArray(s.campaigns) && s.xp && typeof s.xp === 'object' && s.brief && typeof s.brief === 'object';

export async function onRequest({ request, env }) {
  if (!env.DATABASE_URL) return json(500, { error: 'DATABASE_URL is not configured' });
  // The board is open (no access key) by request. Set REQUIRE_KEY=on in Cloudflare Pages to bring the QUEST_KEY gate back.
  if (String(env.REQUIRE_KEY || '').toLowerCase() === 'on') {
    if (!env.QUEST_KEY) return json(500, { error: 'QUEST_KEY is not configured' });
    if (!(await keyOk(request.headers.get('x-quest-key'), env.QUEST_KEY))) return json(401, { error: 'Invalid access key' });
  }
  try {
    const sql = neon(env.DATABASE_URL, env.NEON_HTTP_ENDPOINT);
    await ensureTable(sql);
    if (request.method === 'GET') {
      const [row] = await sql`SELECT revision, state FROM quest_state WHERE id = 1`;
      return json(200, { revision: Number(row.revision), state: row.state == null ? null : JSON.parse(row.state) });
    }
    if (request.method === 'PUT') {
      const text = await request.text();
      if (text.length > MAX_BYTES) return json(413, { error: 'State too large' });
      let body; try { body = JSON.parse(text); } catch { return json(400, { error: 'Bad JSON' }); }
      const { revision, state } = body || {};
      if (!Number.isInteger(revision) || !looksValid(state)) return json(400, { error: 'Invalid state' });
      const rows = await sql`UPDATE quest_state
        SET state = ${JSON.stringify(state)}::jsonb, revision = revision + 1, updated_at = now()
        WHERE id = 1 AND revision = ${revision}
        RETURNING revision`;
      if (!rows.length) return json(409, { error: 'Revision conflict' });
      return json(200, { revision: Number(rows[0].revision) });
    }
    return json(405, { error: 'Method not allowed' });
  } catch (e) {
    console.error(e);
    return json(500, { error: 'Server error' });
  }
}
