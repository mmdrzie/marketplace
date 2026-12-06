# Deployment

## Topology

Supabase gives us PostgreSQL (with a connection pooler) and object storage. It
does **not** run this API: the backend is a Node 20 Hono app that connects to
Postgres over TCP with `pg`. Run it on Vercel Functions (the repo is already
wired for that) or on any Node host.

```text
browser ──> Next.js (Vercel) ──> Hono API (Vercel Function / Render / VPS)
                                     │
                                     ├─> Supabase Postgres  (Supavisor :6543)
                                     ├─> Supabase Storage   (S3-compatible)
                                     └─> voice-stt          (separate Python host)
```

The Persian speech-to-text sidecar (`voice-stt/`) is a long-running Python
process and **cannot run on Vercel Functions**. Deploy it separately and set
`STT_SERVICE_URL` on the API; see
[`voice-stt-deployment.md`](./voice-stt-deployment.md). Without it, the browser
shows "سرویس تشخیص صدا در دسترس نیست" and typed chat still works normally.

Supabase Edge Functions are a poor fit here: the code uses long-lived pools,
`pg` over raw TCP, Node built-ins and native AWS SDK modules. Keep the API on
Node and use Supabase for data and files.

## Local development

1. Start infrastructure: `docker compose up -d` (Postgres on 5432).
2. Install deps: `npm install` at the repo root.
3. Copy env: `backend/.env.example` → `backend/.env`.
4. Migrate: `cd backend && npm run migrate`.
5. Run backend `npm run dev:backend`, frontend `npm run dev:frontend`.

TLS is inferred from the database host, so the local database works without
`DB_SSL`, while Supabase turns it on automatically.

## Supabase setup

### 1. Project

Create the project in the region closest to the API host, then note the
database password. Everything below lives in the dashboard:

- **Project Settings → Database** — connection strings
- **Project Settings → API** — project URL, anon key (frontend-safe)
- **Project Settings → Storage → S3 connection** — access key, secret, region
- **Database → Extensions** — enable `pg_trgm` if it is not already installed

### 2. Connection strings

| Use | Host / port | Why |
| --- | --- | --- |
| API runtime (`DATABASE_URL`) | `aws-0-<region>.pooler.supabase.com:6543` | Transaction pooler, IPv4, multiplexes many serverless instances |
| Migrations (`DIRECT_URL`) | `aws-0-<region>.pooler.supabase.com:5432` | Session pooler; advisory locks and DDL need a stable session |
| Direct alternative | `db.<project-ref>.supabase.co:5432` | IPv6-only on newer projects; avoid on IPv4-only hosts |

Pooler usernames are `postgres.<project-ref>`. Copy the full URI from the
dashboard; it already contains the password.

> `npm run migrate` refuses nothing but warns loudly when it sees port 6543.
> Always point `DIRECT_URL` at 5432.

### 3. Backend environment

Set these on the API host (Vercel/Render/Railway), never in the frontend:

```dotenv
NODE_ENV=production
PORT=4000
FRONTEND_URL=https://marketplace.example,https://www.marketplace.example
DATABASE_URL=postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres
DIRECT_URL=postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres
DB_POOL_MIN=0
DB_POOL_MAX=3
JWT_SECRET=<64+ random characters>
REFRESH_COOKIE_SAMESITE=None
REFRESH_COOKIE_SECURE=true

STORAGE_PROVIDER=s3
S3_ACCESS_KEY=<from Storage → S3 connection>
S3_SECRET_KEY=<from Storage → S3 connection>
S3_BUCKET=marketplace-images
S3_REGION=<region shown in the dashboard>
S3_ENDPOINT=https://<project-ref>.storage.supabase.co/storage/v1/s3
S3_PUBLIC_URL=https://<project-ref>.supabase.co/storage/v1/object/public/marketplace-images

# Persian speech-to-text sidecar (see voice-stt-deployment.md)
STT_SERVICE_URL=https://<stt-host>
STT_MAX_BYTES=8000000
STT_TIMEOUT_MS=60000
STT_SHARED_SECRET=<random secret, same on the STT host>
```

`DB_POOL_MAX` is per instance. On serverless start at 3 and keep
`instances × DB_POOL_MAX` under the project's pool size. The old default of 10
is only sensible for a single long-lived Node process.

### 4. Migrations and seeds

Migrations use `DIRECT_URL`, take an advisory lock and are idempotent:

```bash
cd backend
npm run migrate          # applies 001…056
```

`056_supabase_lockdown.sql` removes the default PostgREST access that Supabase
grants to the `anon` and `authenticated` roles. This API authenticates every
request itself and connects as the database owner, so the public anon key must
not be able to reach application tables. The migration is a no-op on plain
PostgreSQL and leaves `service_role` untouched.

Verify from the SQL editor (should return zero rows):

```sql
select table_schema, table_name, privilege_type
from information_schema.role_table_grants
where grantee in ('anon', 'authenticated')
  and table_schema = 'public';
```

Optional demo data: `node scripts/seed-demo-listings.mjs`,
`node scripts/seed-content-hub.mjs`, `node scripts/seed-market-demo.mjs`
(each has `--remove`).

### 5. Storage

1. Create a bucket named `marketplace-images` and mark it **public** (the API
   returns public object URLs; private buckets would need signed reads).
2. Copy the S3 access key/secret and region from the dashboard.
3. Set `S3_ENDPOINT` and `S3_PUBLIC_URL` as above. `S3_PUBLIC_URL` matters
   because Supabase serves objects from `/storage/v1/object/public/<bucket>`,
   not from the `/storage/v1/s3` API path.
4. Browser uploads go straight to the S3 endpoint with a presigned `PUT`. The
   signature covers `Content-Type`, so the client must send the same MIME type
   it asked the API to sign.
5. `next.config.ts` already allows `*.supabase.co` for `next/image`.

If the browser PUT fails the preflight, allow the frontend origin in the
bucket's CORS configuration and retry; the request must include `PUT` and the
`Content-Type` header.

### 6. Security

- Run `056` before exposing the site; then confirm the `anon` query above is empty.
- Never ship `SUPABASE_SERVICE_ROLE_KEY`, `JWT_SECRET` or the DB password to the
  client. Only `NEXT_PUBLIC_*` values are public.
- Keep `JWT_SECRET` at 64+ random characters; the server refuses < 32.
- Use the pooler password from the dashboard, rotate it if it ever lands in a
  log, and keep `.env` out of git (already ignored).
- Supabase Auth is **not** used; sessions are the project's own JWT + refresh
  cookie (ADR-013). Do not create Supabase users for the same accounts.

### 7. Deploy the API

#### Vercel (already configured)

`backend/vercel.json` builds `api/index.ts` with `@vercel/node` and rewrites
every path to it.

1. New Vercel project → Root Directory `backend`.
2. Add the environment variables from step 3.
3. Deploy; the API answers on `/api/v1/...` and `/api/v2/...`.
4. Point `NEXT_PUBLIC_API_URL` at the project origin (no `/api/v1` suffix).

Known Vercel limitation: `src/index.ts` starts the outbox worker, but the
serverless entry (`api/index.ts`) does not. If transactional email/notifications
must run there, host the worker as a small always-on process (same image,
`npm start`) or add a cron-triggered endpoint later.

#### Node host (Render, Railway, Fly, VPS)

```bash
npm ci
npm run build -w backend     # tsup → backend/dist/{app,index}.js
npm start -w backend         # node dist/index.js
```

Health check: `GET /api/v1/health/ready` (returns 503 until the database is
reachable). Run migrations separately in CI or a release step; do not run them
from every replica at boot.

### 8. Frontend

```dotenv
NEXT_PUBLIC_API_URL=https://api.marketplace.example
API_INTERNAL_URL=https://api.marketplace.example
NEXT_PUBLIC_SITE_URL=https://marketplace.example
```

Cross-site cookies: production defaults to `SameSite=None; Secure`, and the
refresh cookie path is `/api/v1/auth`, so the API domain must be HTTPS and must
be listed in the backend's `FRONTEND_URL` (CORS + CSRF origin check). Google
OAuth redirects must use `https://api.marketplace.example/api/v1/auth/google/callback`.

### 9. Verify after deploy

```bash
curl -s https://api.marketplace.example/api/v1/health/ready
# {"status":"ready","db":"connected"}

curl -s https://api.marketplace.example/api/v1/health
```

Then log in, upload an avatar, and confirm the returned URL starts with
`https://<ref>.supabase.co/storage/v1/object/public/marketplace-images/`.

## Operations

- **Backups**: enable the plan's daily backups; PITR is a paid add-on. Test a
  restore into a staging project instead of trusting the dashboard badge.
- **Migrations in CI**: run `npm run migrate` with `DIRECT_URL` from a trusted
  runner; keep the advisory lock (it prevents two deploys racing).
- **Logs/metrics**: Supabase → Reports for connections, slow queries and disk.
  `pg_stat_statements` is available if enabled.
- **Rate limiting** lives in process memory, so each serverless instance keeps
  its own counters. Move it to Redis/Upstash if strict limits are required.
- **Connection exhaustion** is the usual serverless failure: if you see
  `remaining connection slots are reserved`, lower `DB_POOL_MAX`, make sure the
  runtime URL uses port 6543, and check for leaked clients (transactions must
  always `release()`).

## Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `password authentication failed` | Using the direct host user with the pooler, or stale password | Copy the URI from the dashboard; pooler user is `postgres.<ref>` |
| `Tenant or user not found` | Wrong project ref in the pooler username | Re-copy the connection string |
| `no pg_hba.conf entry … no encryption` | TLS not enabled | Set `DB_SSL=true` |
| `remaining connection slots are reserved` | Too many pools | Use 6543, lower `DB_POOL_MAX`, one pool per process |
| Migrations hang or skip | Pointing `DIRECT_URL` at 6543 | Use the session pooler on 5432 |
| `operator class "gin_trgm_ops" does not exist` | `pg_trgm` installed only in `extensions` | The runner adds `extensions` to `search_path`; re-run migrations |
| Upload PUT returns 403 `SignatureDoesNotMatch` | `Content-Type` differs from the signed value | Send the same MIME type the API signed |
| `anon` can read tables | `056` not applied | Run migrations and re-check the grant query |
