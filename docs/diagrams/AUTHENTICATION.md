# Authentication diagrams

## Signup and email verification

```mermaid
sequenceDiagram
    actor Student
    participant UI as Signup and verify pages
    participant API as Auth router and controller
    participant PG as PostgreSQL
    participant Redis
    participant Mail as SMTP or capture
    Student->>UI: Enter name, email and password
    UI->>API: Signup
    API->>Redis: Check signup and shared IP limits
    API->>PG: Insert unverified user with bcrypt hash
    API->>Redis: Store bcrypt OTP hash for five minutes
    API->>Mail: Attempt OTP delivery
    API-->>UI: 201 and email_sent
    Student->>UI: Enter code or request a resend
    UI->>API: Verify email
    API->>PG: Resolve normal account
    API->>Redis: Limits and atomic matching OTP consume
    alt Valid code
        API->>PG: Mark email verified and enqueue welcome in transaction
        API-->>UI: Continue to login with validated job ID if present
    else Invalid, expired or consumed
        API-->>UI: Report failure
    end
```

A resend replaces the previous hash. A successful signup can report failed mail delivery without rolling back the account. [Authentication reference](../API_REFERENCE.md#authentication)

## Login, refresh and multiple tabs

```mermaid
sequenceDiagram
    actor User
    participant Tab as Browser tab
    participant API as Express auth and API
    participant Redis
    participant PG as PostgreSQL
    User->>Tab: Enter credentials
    Tab->>API: Login
    API->>Redis: Check IP and account rate limits
    API->>PG: Find normal verified account
    API->>API: Compare bcrypt password
    API->>Redis: Clear account failure budget on success
    API->>PG: Store hashed refresh token
    API-->>Tab: Access JWT and refresh cookie
    Tab->>API: Protected request with access cookie
    API->>PG: Verify account version and role
    alt Valid access
        API-->>Tab: Scoped response
    else Access rejected with 401
        Tab->>Tab: Drain 401 and coordinate refresh, Web Locks if supported
        Tab->>API: Refresh POST with opaque cookie
        API->>Redis: Check refresh rate limit
        API->>PG: Check account and unexpired hash, compare and rotate
        alt Valid refresh
            API-->>Tab: New cookies
            Tab->>API: Retry original request once
        else Missing, expired, revoked or lost rotation
            API-->>Tab: 401
        end
    end
```

In-tab work shares one promise. A waiting tab in a supporting browser can recheck `/api/me` under the lock and reuse the new cookies. Other network/Redis failures surface separately from invalid sessions. [Browser API](../../frontend/js/api.js) · [Security](../SECURITY.md)

## Protected, guest and shared job routing

```mermaid
flowchart TD
    Public["Public landing"] --> Auth["Optional sign-in or signup"]
    Shared["Open job detail URL"] --> Guard["Protected guard calls /api/me"]
    Guard --> Session{"Session valid after possible refresh?"}
    Session -->|student| Detail["Job detail API checks visibility and eligibility"]
    Session -->|admin| Admin["Admin dashboard"]
    Session -->|401| Login["Login carries one valid job UUID"]
    Session -->|other failure| Error["Connection or page error"]
    Login --> Signup["Optional signup and OTP verification"]
    Signup --> Login
    Auth --> Guest["Guest guard holds form during session probe"]
    Login --> Guest
    Guest -->|already signed in or successful login| Role{"Role and validated job ID"}
    Guest -->|401| Form["Show normal account form"]
    Form --> Role
    Role -->|student with valid UUID| Detail
    Role -->|student without UUID| Student["Student dashboard"]
    Role -->|admin| Admin
```

The account pages accept a job UUID and reconstruct the destination. They never follow a caller-supplied redirect URL. [Job sharing and login](../FEATURE_FLOWS.md#jobs-eligibility-and-sharing)

## Recovery and revocation

```mermaid
sequenceDiagram
    actor User
    participant API as Auth controller
    participant PG as PostgreSQL
    participant Redis
    participant Mail as SMTP
    User->>API: Forgot password
    API->>PG: Look up verified normal account
    opt Known verified account
        API->>Redis: Store reset OTP hash
        API->>Mail: Await reset email
    end
    API-->>User: Generic response after normal handling
    User->>API: Verify reset OTP
    API->>Redis: Consume matching code, create versioned ten-minute session
    API-->>User: HttpOnly reset cookie
    User->>API: Submit matching new passwords
    API->>Redis: Consume reset session
    API->>PG: Lock account and check version, update bcrypt hash and revoke sessions
    API-->>User: Clear reset cookie
    opt Signed-in logout
        User->>API: Logout or logout-all
        API->>PG: Revoke presented refresh or increment version and remove all
        API-->>User: Clear auth cookies
    end
```

Single-device logout and global version revocation have different scope. [Security](../SECURITY.md#identity-and-session)
