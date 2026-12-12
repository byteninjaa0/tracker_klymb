# Klymb Quest HQ

Gamified mission board for the Klymb team. One shared board for Suyash, Sohail and Sarthak.

- `public/index.html`: the whole app (team-server mode on).
- `functions/api/state.js`: Cloudflare Pages Function at `/api/state` that stores the board in Neon Postgres (`quest_state` table, created automatically).

## Deploy (Cloudflare Pages)

- Framework preset: None · Build command: *(empty)* · Build output directory: `public`
- Variables and Secrets (as **Secret**): `DATABASE_URL` = Neon connection string, `QUEST_KEY` = the team access key people type on the unlock screen.

Saves use a revision number, so if two people edit at once the second one is asked to retry instead of overwriting.
