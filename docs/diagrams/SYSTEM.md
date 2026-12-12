# System diagrams

## System overview

```mermaid
flowchart LR
    V["Public visitor"] --> UI
    S["Student"] --> UI
    A["Coordinator or manager"] --> UI
    subgraph Browser["Browser and public assets"]
        UI["HTML, scripts and styles"]
        Showcase["Static placement showcase"]
        UI --> Showcase
    end
    subgraph Host["Express runtime"]
        API["App and route middleware"] --> C["Controllers"] --> W["Domain and integration services"]
        BG["Maintenance and outbox delivery"] --> W
    end
    UI -->|"credentialed HTTP"| API
    W --> P["PostgreSQL"]
    W --> R["Redis"]
    W --> M["SMTP or dev capture"]
    W -->|"real PDF only in traditional mode"| D["Private storage"]
    subgraph Dev["Local or traditional"]
        DevEntry["Node entry and recurring workers"]
    end
    subgraph Prod["Vercel"]
        ProdEntry["Same-origin static and Express entry"]
        Cron["Authenticated daily cron"]
    end
    DevEntry --> API
    DevEntry --> BG
    ProdEntry --> UI
    ProdEntry --> API
    Cron --> BG
```

The local frontend entry is separate on port 5500. The production build and app share an origin. Vercel has no private disk PDF persistence in the current configuration. [Architecture](../ARCHITECTURE.md) · [Deployment](OPERATIONS.md)

## Frontend architecture

```mermaid
flowchart LR
    Root["Public landing"] --> Static["Showcase, portraits, logos and CSS"]
    Root --> Login["Login and signup"]
    Login --> Guest["Guest guard"]
    Recovery["OTP and password recovery screens"] --> Client
    Students["Student pages"] --> Protected["Protected guard"]
    Staff["Staff pages"] --> Protected
    Protected --> Session["Session readiness and role"]
    Guest --> Session
    Session --> Client["API client and retry"]
    Students --> Shared["Portal page helpers"]
    Staff --> Shared
    Shared --> Client
    Shared --> UI["Dialogs, feedback and loaders"]
    Login --> UI
    Client --> API["Express API"]
    Shared --> Nav["Navigation, filters and browser URL state"]
```

Auth guards select a destination and gate data rendering. Initial authorization is always determined by the API. [Browser architecture](../ARCHITECTURE.md#browser-architecture)

## Backend request lifecycle

```mermaid
flowchart TD
    Req["Browser HTTP request"] --> H["Proxy trust, security and cache headers"]
    H --> Parsers["CORS, cookies, bounded JSON"]
    Parsers --> Origin{"Unsafe request with untrusted origin or cross-site marker?"}
    Origin -->|yes| Reject["403"]
    Origin -->|no| Public{"Health or public config?"}
    Public -->|yes| Send["Return minimal JSON"]
    Public -->|no| Redis["Request-scoped Redis context on Vercel"]
    Redis --> Cron{"Maintenance route?"}
    Cron -->|yes| Token["Verify cron bearer secret, run tasks"]
    Cron -->|no| Wrapper["Conditional Vercel JSON outbox wrapper"]
    Wrapper --> Pattern{"Matched route"}
    Pattern -->|auth| Auth["Route validators, account lookup and endpoint rate limits"]
    Pattern -->|portal| Gate["Authenticate, load account, filter scope, enforce role"]
    Gate --> Upload["Multipart validation only for apply"]
    Auth --> C["Controller"]
    Upload --> C
    C --> Service["Validation, domain services and transactions"]
    Service --> Data["PostgreSQL, Redis, storage or SMTP"]
    Data --> Reply["JSON or authorized PDF attachment"]
    Pattern -->|production static| Static["Serve frontend or root"]
    Pattern -->|unknown API| Unknown["404 JSON"]
    Parsers -.-> Errors["Express error handler"]
    Auth -.-> Errors
    Token -.-> Errors
    C -.-> Errors
```

The auth limiter order differs by route. App middleware and production headers remain relevant to the full HTTP flow. [API](../API_REFERENCE.md) · [Security](../SECURITY.md)

## Security boundaries

```mermaid
flowchart LR
    subgraph Untrusted["Untrusted browser boundary"]
        Visitor["Public client"]
        Student["Student client"]
        Staff["Staff client"]
    end
    Student --> HTTP["TLS, cookies, Origin and CORS"]
    Staff --> HTTP
    Visitor --> HTTP
    subgraph Server["Application boundary"]
        HTTP --> Verify["JWT and live account"]
        Verify --> Scope["Role, assignment, ownership and historical scope"]
        Scope --> Validate["Domain validation"]
        Validate --> Audit["Audit and status history"]
        Validate --> Download["Private attachment or simulated PDF"]
    end
    Validate --> DB["Private DB connection"]
    Validate --> Redis["Rate/OTP/reset/quota store"]
    Download --> Disk["Private PDF volume"]
    Validate --> Mail["SMTP sender boundary"]
```

Session checks do not replace resource ownership checks. Stdout/error logs and business audit are separate. [Security controls](../SECURITY.md)

## Technology dependency map

```mermaid
flowchart LR
    Node["Node and Express"] --> API["Routes, middleware and workers"]
    HTML["HTML, CSS, JS"] --> Browse["Browser workflows"]
    PG["PostgreSQL, pg and Drizzle"] --> Persistence["Snapshots, transactions, scopes and lifecycle"]
    Redis["Redis and ioredis"] --> OTP["OTP hashes and reset sessions"]
    Redis --> Limits["Auth rates and shared mail budget"]
    Crypto["bcrypt, JWT and crypto"] --> Identity["Credentials and sessions"]
    Mail["Nodemailer and SMTP"] --> Notify["OTP and outbox mail"]
    PDF["Multer and pdf-lib"] --> Files["Upload checks and sample PDF"]
    Compose["Docker Compose"] --> Local["Loopback test and development data services"]
    Runner["Node test runner and Playwright"] --> CI["GitHub Actions verification"]
    Vercel --> API
    Vercel --> Browse
```

See the [technology and failure matrix](../ARCHITECTURE.md#technology-and-dependency-map).
