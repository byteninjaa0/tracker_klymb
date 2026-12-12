# Klymb Quest HQ

Gamified mission board for the Klymb team. One shared board for Suyash, Sohail and Sarthak.

- `index.html`: the whole app (team-server mode on).
- `netlify/functions/state.mjs`: Netlify Function at `/api/state` that stores the board in Neon Postgres (`quest_state` table, created automatically).

## Environment variables (Netlify → Site configuration → Environment variables)

| Name | What |
| --- | --- |
| `NETLIFY_DATABASE_URL` | Neon connection string (added automatically by Netlify DB / the Neon extension; `DATABASE_URL` also works) |
| `QUEST_KEY` | The team access key people type on the unlock screen |

Saves use a revision number, so if two people edit at once the second one is asked to retry instead of overwriting.
