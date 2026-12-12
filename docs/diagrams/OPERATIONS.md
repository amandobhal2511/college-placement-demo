# Operations diagrams

## Email outbox and delivery

```mermaid
flowchart LR
    Auth["Signup, verification resend, recovery"] --> Direct["Await direct OTP send"]
    Business["Verification, publish/update, submission, status, interview and reminders"] --> Outbox["Transactional PostgreSQL outbox"]
    Local["Traditional recurring worker"] --> Claim["Claim scoped pending or stale item"]
    Vercel["Vercel JSON wrapper and daily maintenance"] --> Claim
    Outbox --> Claim
    Claim --> Mail["Escaped template and quota reservation"]
    Direct --> Mail
    Mail --> Transport{"Development test capture?"}
    Transport -->|yes| Capture["Nodemailer JSON transport"]
    Transport -->|no| SMTP["SMTP transport and timeout"]
    SMTP --> Success["On acceptance mark queued item sent"]
    SMTP --> Retry["On error retry with backoff or mark failed"]
    Capture --> Success
    Retry --> Outbox
```

Direct OTP flows do not use the outbox. Quota exhaustion delays queued mail without exhausting ordinary retry attempts. [Email event matrix](../FEATURE_FLOWS.md#email-audit-and-maintenance)

## Local development

```mermaid
flowchart LR
    Browser --> Static["pnpm frontend on port 5500"]
    Browser -->|"credentialed requests"| Node["pnpm start on API port 8000"]
    subgraph Docker["Development Compose"]
        PG["PostgreSQL with persisted volume"]
        Redis["Redis TCP"]
    end
    Node --> PG
    Node --> Redis
    Node --> Files["Private PDF directory or optional simulation"]
    Node --> Capture["Development capture or configured SMTP"]
    Node --> Timer["Recruitment minute tick and 02:00 cleanup"]
    Operator["Migration, catalogue and provisioning tools"] --> PG
```

Test Compose uses distinct loopback ports, disposable data, and captured mail. [Local setup](../DEPLOYMENT.md#local-setup-and-operator-commands)

## Current production design

```mermaid
flowchart LR
    Repo["GitHub release branch"] --> Build["Vercel install and build commands"]
    Repo --> CI["GitHub Actions verification"]
    Build --> Public["public static pages and assets"]
    Build --> App["Express function entry"]
    Browser --> Public
    Browser --> App
    Cron["Vercel daily cron"] -->|"authorized maintenance"| App
    Config["Provider-side runtime configuration"] --> App
    App --> PG["PostgreSQL runtime pooler"]
    App --> Redis["Redis TCP service"]
    App --> SMTP["SMTP delivery"]
    App --> Sample["PDF validation and simulated download"]
    Operator["Separate migration access"] --> PG
```

Provider project scopes, domains, branch linkage and plan limits need dashboard verification. The release configuration uses simulation and serverless request/cron work. [Production and operations](../DEPLOYMENT.md#vercel-architecture-and-configuration)

## Proposed university-owned deployment

```mermaid
flowchart LR
    Repo["Proposed private institutional repo"] --> Ops["Proposed controlled SSH or CI release"]
    Ops --> Node["Reuse traditional Node server and frontend build"]
    Users --> Proxy["Proposed HTTPS reverse proxy"]
    Proxy --> Node
    Node --> PG["Proposed university PostgreSQL"]
    Node --> Redis["Proposed private Redis"]
    Node --> Volume["Proposed durable private volume"]
    Node --> SMTP["Proposed approved SMTP"]
    Node --> Worker["Reuse traditional workers"]
    Backup["Proposed backup, restore and monitoring ownership"] --> PG
    Backup --> Volume
    Backup --> Node
```

This is a proposal. Network, TLS, access, backups, monitoring and capacity need university approval and operational ownership. [On-premises proposal](../DEPLOYMENT.md#proposed-university-owned-hosting)
