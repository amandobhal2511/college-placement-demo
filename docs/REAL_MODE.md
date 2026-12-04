# Normal mode operations

These instructions apply only when `DEMO_MODE=false`. Vercel supports normal portfolio mode with SIMULATE_RESUME_STORAGE=true, real Gmail SMTP and bounded request/daily-cron email processing. See [DEPLOYMENT.md](../DEPLOYMENT.md). The traditional hosting instructions below retain persistent private resumes and a continuous worker. Actual university deployment still needs a separate operational review.

## Local setup

Run these commands in PowerShell from the repository root. Docker Desktop must be running if using the supplied database services.

```powershell
cd backend
pnpm install
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
docker compose up -d
```

Edit the ignored `backend/.env` with local configuration before continuing:

| Setting | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection URL, using credentials matching your local service. |
| `REDIS_URL` | Redis connection URL. |
| `JWT_SECRET` | A randomly generated secret; production requires at least 32 characters. |
| `FRONTEND_URL` | `http://localhost:5500` for the included local frontend server. |
| `SMTP_USER`, `SMTP_PASS` | SMTP credentials. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | Custom SMTP server settings; without a host the transport uses the existing Gmail configuration. |
| `SMTP_FROM` | Approved sender address; required in production. |
| `EMAIL_DELIVERY_ENABLED` | `true` sends queued welcome/recruitment email; `false` explicitly pauses it. If omitted in development, configured SMTP enables it. |
| `EMAIL_TEST_CAPTURE` | `true` captures mail locally instead of sending it in non-production tests. Captured OTPs are not sent to your inbox. |
| `RESUME_STORAGE_DIR` | Optional private storage path; defaults to `backend/private/resumes/`. |
| `ARCHIVE_AFTER_DAYS`, `RETENTION_REVIEW_DAYS` | Both default to `0` (disabled). See the handoff before configuring them. |
| `TRUST_PROXY_HOPS` | `0` locally. For deployment, configure the exact trusted proxy chain as described below. |

There is no student-domain allowlist. An old `STUDENT_EMAIL_DOMAINS` value is no longer used. Keep `REQUIRE_STUDENT_VERIFICATION=false` for the current pilot workflow; there is no staff profile-approval screen. New-job emails always require a complete eligible profile, including the graduation-year rule, verified email and the opportunity-email preference. The former `JOB_EMAIL_AUDIENCE` override is unused.

Apply migrations, then import an operator-reviewed academic catalogue:

```powershell
pnpm migrate
pnpm import:academics .\catalogue.json
```

The catalogue is a JSON array in this shape. Replace the example with the departments/courses available to testers:

```json
[
  {
    "name": "Example department",
    "courses": [
      { "name": "Example course", "degree_level": "Bachelor", "specializations": [] }
    ]
  }
]
```

The import preserves existing records. Without academic catalogue entries, students cannot complete the required profile selections.

To create staff accounts, supply `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD` and `ADMIN_SCOPE` securely in the operator environment, then run `pnpm provision:admin`. Use a password of at least 12 characters and no more than 72 bytes. `ADMIN_SCOPE=assigned` is the default; use `all` for a placement manager. Public signup cannot create staff accounts, and provisioning refuses to overwrite an existing account.

Start the backend:

```powershell
pnpm start
```

In another terminal, from `backend/`:

```powershell
pnpm frontend
```

Open [the local portal](http://localhost:5500/pages/index.html). The API runs on port 8000 by default. Use the same frontend hostname as `FRONTEND_URL`; otherwise credentialed requests can be rejected. No frontend build is required.

## Running normal production mode

Serve frontend and API on one HTTPS origin using `backend/server/server.js`. Set SMTP credentials, `EMAIL_DELIVERY_ENABLED=true`, `EMAIL_TEST_CAPTURE=false`, database/Redis URLs and a strong JWT secret. Configure the exact trusted proxy chain, durable private resume storage and backups. The API immediately enforces deadlines; the worker updates closed statuses and handles queued mail. Automatic archive and retention review remain disabled unless explicitly configured.

Normal signup accepts any valid email provider and requires verification. OTPs are consumed atomically; password reset and logout-all revoke prior access tokens through an account version. Failed login budgets apply per account, with a separate IP budget. Authentication and API authorization remain on the server.

For consistent backups, stop all API/worker processes, set `BACKUP_OFFLINE_CONFIRMED=true`, and run `pnpm backup`. Keep the database dump and private-resume directory together. Restore into a clean database before restarting.
