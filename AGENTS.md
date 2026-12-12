# Project instructions

## Architecture and conventions

- Static HTML/CSS/JavaScript lives in `frontend/{pages,js,css,assets}`; the backend uses JavaScript ES modules on Express 5.
- Routes compose middleware/controllers; controllers coordinate requests; reusable business logic belongs in services/utilities. Keep the existing architecture.
- PostgreSQL uses Drizzle with `pg`. Define schema in `backend/models/schema.js` and preserve SQL migrations/snapshots in `backend/drizzle/`. Schema edits are not applied migrations.
- Use camelCase JavaScript, snake_case database identifiers, UUID keys and explicit constraints. Preserve foreign-key delete behavior.
- Read [README.md](README.md) for current scope and [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for setup and operations. Do not document proposed features as implemented.

## Documentation maintenance

- Before a significant change, read the [knowledge base](README.md#developer-knowledge-base) and the matching [feature flow](docs/FEATURE_FLOWS.md) and [impact guide](docs/CHANGE_IMPACT.md). Identify affected components and dependencies before editing.
- When adding, changing, replacing or removing functionality, review the affected architecture, [diagrams](docs/diagrams/README.md), file map, API contracts, schema, dependency explanations, security controls, deployment instructions, workflows, tests and roadmap. Update the affected references in the same change and remove stale material.
- Keep current behavior, legacy records and proposed work clearly identified. Track configuration names and commands using safe examples. Exclude credentials and private data.
- Verify changed links and Mermaid diagrams where practical, and review the docs against the resulting code and tests. Report which references changed and any checks left unverified. Small edits only need documentation changes where the documented behavior changes. A significant architecture or behavior change is complete when its documentation has been reviewed and brought up to date.

## Git workflow

- `main` is production; `development` is integration. Work on the user-designated feature/cleanup branch.
- Inspect status before editing. Preserve unrelated changes. Do not switch branches, commit, push, merge, rebase, stash, reset or discard work without authorization.
- Use this clean repository; do not import old repository history, dependencies, credentials or private data. Avoid force pushes.
- Keep changes small and reviewable. Cleanup preserves product behavior and appearance; defer uncertain removals or architectural changes.

## Security and application invariants

- Signup accepts valid emails from any provider, normalizes them and requires hashed six-digit OTP verification. Do not add a university-domain gate. Only operator provisioning creates staff.
- Preserve bcrypt passwords, atomic OTP/reset consumption, account authentication versions, hashed rotating refresh tokens and session revocation.
- Protected handlers use `authenticateUser`; role-restricted handlers also use `authorizeRole`. Preserve `loadAccount`, staff job/application scope, manager restrictions and historical-record quarantine.
- Keep access/reset tokens out of browser storage. Preserve production Secure/HttpOnly/SameSite cookies, trusted-origin mutation checks, credentialed CORS and explicit proxy configuration.
- Preserve validation, rate limits and fail-closed Redis handling. Never disable remote TLS verification; the bundled Supabase CA is public and required.
- Keep secrets in ignored environments/provider settings, never source, logs, documentation or responses. Tests/cleanup must not connect to production PostgreSQL, Redis or SMTP.
- Preserve original job/profile/application snapshots, terminal-status rules, explicit reasoned reopening and 409 deletion protection.
- No participation checkbox is required. Opportunity-email preference does not control application-specific messages. Graduation-year criteria apply to eligibility and announcement recipients.
- Keep archive/retention periods disabled unless explicitly configured. Keep `REQUIRE_STUDENT_VERIFICATION=false` until an approved verification workflow exists.
- Reports, Companies & Emails and an in-app feed are not implemented. Legacy fields/tables are not permission to remove schema or stored data.

## Deployment and data operations

- Vercel uses root `index.js`/`vercel.json`, both manifests/lockfiles and the existing backend dependency-build policy. Keep frontend/API on one HTTPS origin.
- Vercel requires `SIMULATE_RESUME_STORAGE=true`: validate then discard PDFs; fictional downloads must remain labelled. Preserve traditional private resume storage.
- Preserve SMTP/OTP, request-driven outbox delivery, authenticated daily maintenance and the shared quota. Do not start untracked work after a serverless response.
- Remove the retired `DEMO_MODE` setting. Both entry points accept absence or literal `false` for compatibility. `/public/config` retains `demo: false`.
- Preserve historical workspace tags and `dataScope.js` normal-account/job/application/outbox filters. Tagged accounts and cross-linked records must stay inaccessible. Do not null tags, delete historical records or change schema/migrations without separate approval. Academic reference data is shared and retained.
- `migrate-deployment.mjs` requires explicit session-pooler `MIGRATION_DATABASE_URL`. Preserve Data API restrictions on every retained table. Review the actual ledger before running a production migration.
- The reviewed `backend/catalogue.json` is operator input excluded from Git and deployment. Catalogue writes require separate authorization and a verified backup. Preserve referenced UUIDs and historical snapshots.
- Build with `backend/scripts/build.mjs`; optional `backend/scripts/export-source.mjs` exports clean source. `.env.deployment.example` documents deployment configuration. Preserve deterministic fictional PDF generation for simulated downloads. Supabase Storage is future work, not implemented.
- `public/` is generated. Recursive cleanup must verify this exact repository directory and reject symlinks/junctions; never delete arbitrary computed paths.

## Verification

- Node 22, pnpm 11.25.0. Install root/backend with `--frozen-lockfile`; do not upgrade unrelated dependencies.
- Local frontend uses port 5500, API 8000. Use the configured `FRONTEND_URL` hostname.
- Run root `pnpm build`; from backend run `pnpm test`, `pnpm test:e2e`, `pnpm test:production`.
- Follow the isolated test commands in [README.md](README.md#verification). Use explicit test database and Redis endpoints on ports 55432 and 56379, Redis DB 15, and an intentionally nonexistent `DOTENV_CONFIG_PATH`. Run suites sequentially with captured mail.
- `VERIFY_BACKUP_RESTORE=1` enables disposable restore checks. Leave `VERIFY_LOCAL_MIGRATION_SOURCE` unset during isolated runs; even nonempty `0` enables its normal-database comparison.
- Review diffs, syntax, asset/import references and deployment exclusions. Do not weaken tests or claim unexecuted checks passed. Preserve operational/security logs.
