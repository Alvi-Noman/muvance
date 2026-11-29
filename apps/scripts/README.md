# Muvance Script Studio (`scripts.muvance.com`)

Hook testing and video scripts for Muvance strategists: daily angles → daily winners → weekly
video test (same base + outro, only the hook changes) → the winning talking head script → variations
in 61 formats.

Next.js (App Router) · TypeScript · PostgreSQL + Drizzle · Muvance account sign-in ·
Tailwind · Zod · Anthropic SDK · PDFs rendered by headless Chromium with Noto Sans Bengali embedded.

## Run it locally

```sh
cp apps/scripts/.env.example apps/scripts/.env.local   # then fill in ANTHROPIC_API_KEY
npm install
npm run dev -w @muvance/scripts                         # http://localhost:3100
```

No Postgres on your machine? Set `DATABASE_URL=pglite://./.data/pg` for an embedded database.
PDFs use the Chrome or Edge installed on the machine (or set `CHROMIUM_PATH`).

Sign-in is your Muvance account: run the Muvance API (`npm run dev -w @muvance/api`) and the
Accounts app, sign in there, and you land in the shared Muvance workspace. Then click **Load demo
product** on the Today screen.

## Environment variables

| Variable               | What                                                                                               |
| ---------------------- | -------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`         | Postgres connection string (`pglite://…` for local only)                                           |
| `MUVANCE_API_URL`      | The Muvance API, which says whose `muvance_account` cookie it is (`http://api:4000` on the server) |
| `ACCOUNTS_URL`         | The Muvance sign-in page (`https://accounts.muvance.com`)                                          |
| `APP_URL`              | `https://scripts.muvance.com`                                                                      |
| `ANTHROPIC_API_KEY`    | Claude API key. **Server-side only**, never in the browser or the repo                             |
| `ANTHROPIC_MODEL`      | Default `claude-sonnet-5-5`; `claude-opus-5-5` for higher quality (about 2× the cost)              |
| `ANTHROPIC_MODEL_FAST` | Default `claude-haiku-5-5`, for the duplicate-angle check                                          |
| `CHROMIUM_PATH`        | Chromium for PDFs (the Docker image sets it)                                                       |

## Database migrations

Migrations live in `drizzle/` and run automatically when the app starts. By hand:

```sh
npm run db:migrate -w @muvance/scripts      # apply
npm run db:generate -w @muvance/scripts     # after changing src/db/schema.ts
```

## Production (the Muvance VPS)

It ships with the rest of Muvance: CI builds the `muvance-scripts` image, the release deploys it, and
Caddy serves it at `scripts.<SITE_DOMAIN>` with automatic HTTPS. Its Postgres (`scripts-db`) runs next to it
and keeps its data in `/opt/muvance/scripts-db`.

- **DNS:** an `A` record `scripts` → the VPS IP (84.247.161.161).
- **Sign-in:** the Muvance account (one sign-in for every app). Everyone with a Muvance account is in
  the shared Muvance workspace; Muvance owners and admins are its owners. Add people on the Admin
  CRM People page.
- **Secrets:** `deploy.sh` makes the database password once (`runtime/scripts-db.env`, `runtime/scripts-app.env`).
- **Claude API key:** put it on the server, in `/opt/muvance/runtime/scripts.env`:
  ```sh
  echo 'ANTHROPIC_API_KEY=sk-ant-…' > /opt/muvance/runtime/scripts.env && chmod 600 /opt/muvance/runtime/scripts.env
  cd /opt/muvance && docker compose --env-file .env.production -f compose.production.yml up -d scripts
  ```
- **Backups:** not automatic yet. `docker compose … exec scripts-db pg_dump -U scripts scripts > scripts.sql`.

## Costs

Generations are billed to the Claude API key (prepaid credits at platform.claude.com, separate from any
Claude.ai subscription). Every generation is logged with its tokens and cost: see **Settings → AI usage**
for the last 30 days, by kind and by client. Each user can run up to 30 generations a minute.

## How it's built

- `src/lib/prompts/`: one file per prompt (`PROMPT_VERSION`, system prompt, `buildUser`, Zod schema).
  Output is structured JSON (Claude structured outputs), checked with Zod, retried once with the problem
  explained, and logged in `generation_run`.
- `src/lib/generate.ts`: the flows (angles + duplicate check with up to 2 replacement rounds, base, row
  regenerate, intros, variations in parallel).
- `src/lib/formats.ts`: the 61 formats (the spec's 60 plus #61 “What people think we sell vs what we
  actually sell”). `src/lib/recommend.ts`: the “Recommended 5”.
- `src/lib/data/`: every query takes the signed-in workspace and filters on it.
- Tests (`npm test -w @muvance/scripts`): workspace isolation, the duplicate-replacement flow,
  recommendations, the base opening, dates and ad names.
