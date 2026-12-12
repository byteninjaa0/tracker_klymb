# Klymb Quest HQ

Gamified mission board for the Klymb team. One shared board for Suyash, Sohail and Sarthak.

- `index.html`: the whole app (team-server mode on).
- `api/state.js`: Vercel function that stores the board in Neon Postgres (`quest_state` table, created automatically).

## Environment variables (Vercel → Settings → Environment Variables)

| Name | What |
| --- | --- |
| `DATABASE_URL` | Neon connection string (added automatically when Neon is connected from Vercel's Storage tab) |
| `QUEST_KEY` | The team access key people type on the unlock screen |

Saves use a revision number, so if two people edit at once the second one is asked to retry instead of overwriting.
