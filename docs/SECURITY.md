# Security architecture and controls

Read the [trust-boundary diagram](diagrams/SYSTEM.md#security-boundaries), [auth diagrams](diagrams/AUTHENTICATION.md) and [API contract](API_REFERENCE.md) together. These are implemented controls from the inspected source. Hosting policy and access grants still require operational verification.

## Identity and session

| Control | Mechanism and consumers | Risk if changed or removed |
| --- | --- | --- |
| Signup and mailbox verification | [Signup validator](../backend/middlewares/validateSignup.js) accepts valid email from any provider and only a student role. [Auth controllers](../backend/controllers/authControllers.js) use bcrypt cost 10 and normalized lookup. Crypto creates six-digit OTPs, bcrypt hashes them, Redis stores them for five minutes. [Atomic consume](../backend/utils/consumeOtp.js) checks the bcrypt match and deletes only the matching stored hash. | Mailbox ownership proves control of the address. It does not prove enrolment. Reusing a code or relaxing uniqueness weakens account activation. The separate staff provisioner uses bcrypt cost 12. |
| Access | [JWT utility](../backend/utils/jwt.js) creates a 15-minute HS256 access token. [Authentication](../backend/middlewares/authMiddleware.js) verifies configured algorithms, reloads account, checks verified/normal state and `auth_version`, and takes role from the account. | Relying on decoded role or a browser flag would bypass the account revocation check. |
| Refresh | [Refresh service](../backend/services/refreshTokenService.js) uses opaque random tokens, hashes at rest, runs seven-day rolling expiry on successful rotation and compares old hash on update. Retired/historical users fail checks. The frontend serializes refresh work within each tab and coordinates cross-tab with Web Locks when available. | If lookup/rotation is weakened, replay becomes possible. No Web Locks falls back to an in-tab guard; concurrent tabs can race against atomic rotation. |
| Logout and password recovery | Single-device logout revokes the presented refresh token and clears cookies. Global logout and password reset increment the account version and revoke all refresh rows. Reset OTP is five minutes, single-use Redis session ten minutes; a locked DB version check rejects stale resets. | Current-device logout is cookie and refresh revocation; version invalidation applies to logout-all and reset. Removing it leaves prior access usable until expiry. |
| Cookies | Auth and recovery cookies are HttpOnly, SameSite=Lax, Secure in production. The API accepts bearer access only as fallback when the cookie is absent. Client removes legacy token/user storage keys and keeps only account email hints for OTP flows. | Changing cookie policy affects both local split-origin requests and same-origin deployment. Keep tokens, reset credentials and hashes out of browser JS and logs. |
| Direct job links | [API client](../frontend/js/api.js) accepts exactly one UUID, carries only that identifier through account pages, and generates a same-site job path for students. Protected API still checks access. Admin login preserves role-based dashboard. | Accepting arbitrary URLs would turn authentication into an open redirect. A share link is not an access grant. |

## Authorization and HTTP boundaries

- [Portal route order](../backend/routes/portalRoutes.js) authenticates, loads the account and checks historical resource and staff ownership scope, then applies role or manager requirements. Students own their profile, application, draft, and saved-job records. Staff with `assigned` see their jobs; `all` managers can use broader scope and retention tools. Missing or out-of-scope direct records commonly return 404. Preserve these checks for both collections and direct IDs.
- [Data scope](../backend/services/dataScope.js) excludes tagged accounts, their postings, cross-linked applications and affected mail from normal operations. Related actors and recipients are checked, including outbox link ownership. Legacy tags remain stored. See [historical regression tests](../backend/tests/historicalData.test.js).
- [HTTP configuration](../backend/app.js) parses one trusted frontend origin from `FRONTEND_URL` or uses the two documented localhost origins. Credentialed CORS allows the listed methods/headers. Mutations reject an untrusted supplied Origin or `Sec-Fetch-Site: cross-site`. Requests without an Origin are not rejected solely for its absence. CORS/crud route scope are separate controls.
- `TRUST_PROXY_HOPS` is explicitly an integer 0–5. Set it to the real proxy chain. Too few or too many hops distort client IP-based limits. Production uses HSTS and CSP (same-origin scripts and connections, restrictions on frames, base URI and objects, permitted Google Fonts and inline styles). The app disables `X-Powered-By` and applies referrer, no-sniff and auth/API no-store headers. [Vercel headers](../vercel.json) cover static responses too.
- Request body, UUID, status, query, question, academic hierarchy, and date rules are enforced server-side. [Upload middleware](../backend/middlewares/resumeUpload.js) accepts one bounded PDF with multipart caps. [Storage validation](../backend/services/resumeStorageService.js) checks extension/MIME, signature/EOF and parses a nonempty unencrypted PDF. It does not provide malware scanning. Storage uses random keys outside the frontend. Resume download checks owner/staff scope and retention mark, strips internal keys in JSON, and returns a private attachment.

## Rate limits and Redis failure

[Rate limiter](../backend/middlewares/rateLimiter.js) hashes identities, atomically increments/sets expiry with Lua, and replies 429 with `Retry-After` when over limit. All windows below are 600 seconds.

| Bucket | Limit and identity | Applies to |
| --- | --- | --- |
| Shared auth IP | 100/IP | Signup, email verify/resend, forgot password and reset OTP verification before per-route checks |
| Signup | 20/IP | After signup validation |
| Verification and resend | 5 / 3 per user | Separate buckets after account lookup |
| Login | 300/IP and 10 per normalized email | After input validation. Successful login clears only account attempts. |
| Recovery request and OTP verify | 3 / 5 per normalized email | Separate buckets |
| Refresh and password reset | 300 / 30 per IP | Separate buckets |

Redis also backs OTP hashes, reset sessions and SMTP quota. Its bounded client does not replay an ambiguous write or consumption. On Redis unavailability, dependent calls fail closed with sanitized 503 and retry hint, while unrelated static/health paths may succeed. [Redis client](../backend/utils/redis.js) · [Tests](../backend/tests/redisConnection.test.js)

## Storage, configuration and errors

[Connection options](../backend/utils/databaseOptions.js) require TLS verification for remote PostgreSQL and strip conflicting URL overrides. [Deployment migration](../backend/scripts/migrate-deployment.mjs) revokes unprivileged Data API access to covered tables and sequences. The app uses a trusted server-side database role. Operator grants, backup controls and live policy must be verified separately.

[Startup policy](../backend/services/universityPolicy.js) requires HTTPS frontend origin, configured DB/Redis/JWT/SMTP, enabled real mail, no test capture, and Vercel simulation plus cron secret. [Error middleware](../backend/middlewares/error.middleware.js) emits generic 500s and minimal name/code logs; common database integrity conflicts become 409. Review process logs before sharing, especially operator and cleanup output. Avoid dumping request bodies, cookies, SMTP config, DB URLs or PII.

## Audit and monitoring

[Audit helper](../backend/services/recruitmentService.js) writes `audit_events` with actor, action, entity and details. Recorded events include job create/update/publish/close/cancel/complete/archive/delete/duplicate, automatic deadline closure and archive, application status/reopen, private-note creation, interview updates, staff resume downloads, applicant export intent, and document-removal decisions. Status history separately records submission and transitions. Several status and audit writes share their business transaction.

Applicant CSV audit records a job-level request. It does not prove a download or record the exact selected fields/rows. There is no general security event dashboard, account suspension/ban workflow, or recruiter role. Available signals include sanitized server errors, Redis failure classes, worker failures, stored outbox attempts/error categories and audit/history data. Treat audit detail and email bodies as restricted. See [retention](DATABASE.md), [roadmap](ROADMAP.md) and [security regressions](../backend/tests/security.test.js).
