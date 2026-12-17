# Klymb Quest HQ

Gamified mission board for the Klymb team. One shared board for Suyash, Sohail and Sarthak.

- `public/index.html`: the whole app (team-server mode on).
- `functions/api/state.js`: Cloudflare Pages Function at `/api/state` that stores the board in Neon Postgres (`quest_state` table, created automatically).

## Phone app (PWA)

Quest HQ is an installable web app: open https://klymb-quest.pages.dev in Chrome on Android and tap **Install** (on the Today screen or in Me), or use Chrome's ⋮ menu → **Add to Home screen / Install app**. Files: `public/manifest.webmanifest`, `public/sw.js` (network-first pages, offline shell, never caches `/api/*`), `public/icons/`.

## Deploy (Cloudflare Pages)

- Framework preset: None · Build command: *(empty)* · Build output directory: `public`
- Variables and Secrets (as **Secret**): `DATABASE_URL` = Neon connection string.
- The board is **open: no access key**. Anyone with the link can view and edit it. To bring the unlock screen back, set `REQUIRE_KEY=on` (and keep `QUEST_KEY` as the key), then redeploy.

## Handing off missions

Open a mission → **📨 Send to…** → pick a teammate (optional message). It stays with the sender until the teammate taps **Accept** on their Today screen; then it moves to their path. **Decline** sends it back. Creating a new mission for someone else sends them a request the same way.

## Widget API (`/api/widget/*`)

Public JSON API for a phone widget: **no auth** on these routes, so anyone with the address can read and change the widget owner's missions due today. The board itself is also open now (see Deploy). CORS is open (`*`), no cookies. Set `WIDGET_API=off` in Cloudflare Pages to switch it off.

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| GET | `/api/widget/missions` | | Today's missions for the widget owner: open ones due today or earlier, then ones finished today |
| POST | `/api/widget/missions` | `{"title": "..."}` | 201 + the new mission (P2, due today, area Growth) |
| PATCH | `/api/widget/missions/:id` | `{"status": "done" \| "todo"}` | The mission. `done` awards XP like the board; `todo` undoes a completion from today |

Mission shape: `{id, title, status: "todo"|"done", priority, due, url}`. Errors are `{"error": "..."}` with 400/403/404/405/409/500.

Settings in Cloudflare Pages: `WIDGET_OWNER` (optional: Suyash, Sohail or Sarthak; default Sohail), `WIDGET_API=off` to disable. Titles are limited to 200 characters. `/#m=<id>` opens a mission in the app.

Saves use a revision number, so if two people edit at once the second one is asked to retry instead of overwriting.
