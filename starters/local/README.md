# Fromcode Framework — App Starter

Zero Docker. Zero Postgres. Zero Redis. SQLite + local disk only.

All services run behind a single reverse proxy — one browser tab, one URL:
**`http://localhost:3000`**

---

## Quick start (inside the framework monorepo)

This starter lives at `starters/local/` inside the Fromcode Framework repository and is
for working on the framework itself: its scripts run the framework packages of this checkout
directly, using `npm run --prefix`.

To start a new project instead, use the published scaffolder — Docker is the only requirement:

```bash
npm create @fromcode119@latest my-site
cd my-site && docker compose up -d
```

```bash
# 1. From the framework root, install all workspace dependencies and build the shared packages
npm install
npm run build:packages

# 2. Configure your local environment
cp .env.example .env               # at the framework root
#    Minimum: set JWT_SECRET. SQLite + in-memory cache work with no other changes.

# 3. Start (from this starters/local/ directory)
cd starters/local
npm install        # installs concurrently + http-proxy locally
npm run dev:api-admin
```

Open `http://localhost:3000/admin/setup` → create your admin account → done.

---

## A project wired to this checkout

`npm create @fromcode119@latest my-app -- --local` writes an app like this one into its own folder,
wired to the framework checkout on this machine (`FROMCODE_WORKSPACE_ROOT`, or the checkout the
scaffolder is part of). See [`@fromcode119/create`](../../docs/modules/packages/create.md).

---

## Commands

| Command | URL | Services |
|---|---|---|
| `npm run dev:api-admin` | `:3000` | proxy → api `:4000` + admin `:3001` |
| `npm run dev` | `:3000` | proxy → api `:4000` + admin `:3001` + frontend `:3002` |
| `npm run dev:api` | `:4000` | API only |
| `npm run start:api-admin` | `:3000` | production build + proxy |
| `npm run start` | `:3000` | production build: proxy → api + admin + frontend |
| `npm run start:api` | `:4000` | production API only |

Path routing through the proxy:
- `/api/*` → API (`:4000`)
- `/admin*` → Admin panel (`:3001`)
- `/*` → Frontend (`:3002`) or Admin if no frontend

---

## Environment

Use the `.env` at the framework root.

```env
DB_DIALECT=sqlite
DATABASE_URL=file:../../data/app.db
JWT_SECRET=change-me-min-32-chars
REDIS_URL=                          # blank = in-memory cache
NODE_ENV=development
NEXT_PUBLIC_API_URL=http://localhost:3000
NEXT_PUBLIC_ADMIN_BASE_PATH=/admin
```

See `.env.example` for the full reference.

Keep `.env` local-only. Do not commit `.env`, `.env.backup`, or token values; use placeholder examples and shell-provided environment variables instead.

---

## Adding a plugin

1. Drop a folder into `plugins/` with `manifest.json` + `index.ts`  
2. Restart the API — it auto-discovers plugins on startup  

See `plugins/hello-world/` for a minimal example.  
Test: `GET http://localhost:3000/api/plugins/hello-world/hello`

## Adding a theme

Drop a folder into `themes/` with `theme.json` (no build step for CSS themes).  
See `themes/my-theme/theme.json` for an example.

---

## SQLite data

This starter runs on SQLite for a zero-setup, single-site install. Data is stored at
`data/app.db` under the framework root (gitignored). Delete the file to reset all data and re-run setup.
For multi-site installs use PostgreSQL, as described in the main README.
