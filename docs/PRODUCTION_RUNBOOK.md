# Production Runbook — Marketplace / Team Decision

> مسیر کوتاه و قابل‌اجرا برای اولین deploy. جزئیات معماری در `docs/DEPLOYMENT.md` است.

## 0. قبل از هر چیز (امنیت)

1. رمز PostgreSQL/Supabase را rotate کنید و `DATABASE_URL`/`DIRECT_URL` را به‌روز کنید.
2. کلید `sb_secret_*` سوپابیس را rotate کنید؛ فقط publishable/anon در کلاینت.
3. تاریخچه git را با `git filter-repo`/BFG پاک و force-push کنید (رمز قبلی در history است).
4. `JWT_SECRET` جدید با حداقل ۶۴ کاراکتر بسازید.

## 0.5 گیت‌های قبل از deploy

```bash
# backend
cd backend
npm run typecheck && npm run lint && npm test && npm run build

# frontend
cd ../nextjs-frontend
npm run typecheck && npm run lint
npx vitest run
npm run build
npx playwright test --project=chromium

# هیچ آسیب‌پذیری در dependencyهای production نباشد
cd ..
npm audit --omit=dev
```

انتظار: lint با ۰ error (warningها بدهی شناخته‌شده‌اند)، تست‌ها و E2E سبز، و `npm audit --omit=dev` برابر ۰.

## 1. Environment

### Backend

```dotenv
NODE_ENV=production
PORT=4000
FRONTEND_URL=https://marketplace.example,https://www.marketplace.example
DATABASE_URL=postgresql://postgres.<ref>:<pass>@aws-0-<region>.pooler.supabase.com:6543/postgres
DIRECT_URL=postgresql://postgres.<ref>:<pass>@aws-0-<region>.pooler.supabase.com:5432/postgres
DB_POOL_MIN=0
DB_POOL_MAX=3
JWT_SECRET=<64+ random chars>

EMAIL_PROVIDER=smtp
SMTP_HOST=...
SMTP_PORT=587
SMTP_USER=...
SMTP_PASS=...
EMAIL_FROM=noreply@marketplace.example

SMS_PROVIDER=kavenegar
KAVENEGAR_API_KEY=...
KAVENEGAR_SENDER=...

STORAGE_PROVIDER=s3
S3_ACCESS_KEY=...
S3_SECRET_KEY=...
S3_BUCKET=marketplace-images
S3_REGION=...
S3_ENDPOINT=https://<ref>.storage.supabase.co/storage/v1/s3
S3_PUBLIC_URL=https://<ref>.supabase.co/storage/v1/object/public/marketplace-images
S3_FORCE_PATH_STYLE=true

GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_REDIRECT_URI=https://api.marketplace.example/api/v1/auth/google/callback

PAYMENT_PROVIDER=zarinpal
ZARINPAL_MERCHANT_ID=...
ZARINPAL_CALLBACK_URL=https://api.marketplace.example/api/v1/payments/verify

VAPID_PUBLIC_KEY=...
VAPID_PRIVATE_KEY=...
VAPID_SUBJECT=mailto:info@marketplace.example

STT_SERVICE_URL=https://<stt-host>
STT_SHARED_SECRET=...
STT_TIMEOUT_MS=60000

CRON_SECRET=<random 32+ chars>
```

Generate VAPID keys:

```bash
npx web-push generate-vapid-keys
```

### Frontend

```dotenv
NEXT_PUBLIC_API_URL=https://api.marketplace.example
API_INTERNAL_URL=https://api.marketplace.example
NEXT_PUBLIC_SITE_URL=https://marketplace.example
```

## 2. Database

```bash
cd backend
npm ci
npm run migrate          # 001..060
```

Then:

```bash
ADMIN_EMAIL=admin@marketplace.example ADMIN_PASSWORD='strong-secret' node scripts/create-admin.mjs
node scripts/disable-dev-seeds.mjs --yes
```

Optional (staging only): demo listing/content seed scripts.

## 3. Deploy

### Recommended: Node always-on (Render/Railway/VPS)

```bash
npm ci
npm run build -w backend
npm start -w backend
```

- Worker/outbox automatically starts with the API.
- Health: `GET /api/v1/health/ready` (must be 200 with DB connected).
- Set `DB_POOL_MAX=3` per instance.

### Vercel Functions

- Root Directory `backend`, build command `npm run build`, entry `api/index.ts`.
- Worker does not start. Configure an external cron (1–5 min):

```http
GET https://api.marketplace.example/api/v1/cron/outbox
Authorization: Bearer <CRON_SECRET>
```

### Frontend (Vercel)

- Root Directory `nextjs-frontend`, framework Next.js.
- Build `npm run build`; start `npm run start`.
- Ensure `NEXT_PUBLIC_API_URL`, `API_INTERNAL_URL`, `NEXT_PUBLIC_SITE_URL`.

## 4. Post-deploy smoke

```bash
curl -s https://api.marketplace.example/api/v1/health/ready
curl -s https://api.marketplace.example/api/v1/health

# admin login and:
# - create a draft listing, submit it, approve it
# - upload an image (S3 presigned)
# - send a chat message and receive a notification
# - deposit (Zarinpal) and verify callback
# - check /admin/users, /admin/settings, /admin/reports
# - check /notifications/vapid-public-key
```

## 5. Monitoring / backups

- Supabase: daily backups/PITR + connection/slow-query dashboards.
- Error tracking: Sentry (or equivalent) connected to backend/frontend.
- Alerts: `/health/ready` non-200, 5xx rate, outbox backlog, DB connections.
- Keep `CRON_SECRET`, VAPID keys, DB and SMTP credentials in the host secret manager only.

## 6. Rollback

- Frontend/Backend: redeploy the previous Vercel/Render deployment.
- Database: migrations are forward-only; restore from backup/PITR if a migration must be undone.
- Never run destructive migrations during peak hours without a verified backup.
