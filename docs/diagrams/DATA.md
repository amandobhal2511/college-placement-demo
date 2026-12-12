# Data diagrams

## Master ER diagram

A relationship line identifies the parent, dependent row, and FK delete action. PK and FK markings show structural keys. UK markings show single-column uniqueness; composite unique keys and defaults are in the [database reference](../DATABASE.md).

```mermaid
erDiagram
    DEMO_WORKSPACES |o--o{ USERS : "tag cascade"
    USERS ||--o{ REFRESH_TOKENS : "owner cascade"
    USERS ||--o| STUDENT_PROFILES : "owner cascade"
    USERS |o--o{ STUDENT_PROFILES : "verifier set null"
    DEPARTMENTS ||--o{ COURSES : "parent restrict"
    COURSES ||--o{ SPECIALIZATIONS : "parent restrict"
    DEPARTMENTS ||--o{ STUDENT_PROFILES : "department restrict"
    COURSES ||--o{ STUDENT_PROFILES : "course restrict"
    SPECIALIZATIONS |o--o{ STUDENT_PROFILES : "specialization restrict"
    USERS ||--o{ JOBS : "admin restrict"
    COMPANIES |o--o{ JOBS : "directory restrict"
    JOBS ||--o{ JOB_ELIGIBILITY : "rules cascade"
    DEPARTMENTS |o--o{ JOB_ELIGIBILITY : "department restrict"
    COURSES |o--o{ JOB_ELIGIBILITY : "course restrict"
    SPECIALIZATIONS |o--o{ JOB_ELIGIBILITY : "specialization restrict"
    JOBS ||--o{ APPLICATIONS : "posting restrict"
    USERS ||--o{ APPLICATIONS : "student restrict"
    JOBS ||--o{ SAVED_JOBS : "posting cascade"
    USERS ||--o{ SAVED_JOBS : "student cascade"
    JOBS ||--o{ APPLICATION_DRAFTS : "posting cascade"
    USERS ||--o{ APPLICATION_DRAFTS : "student cascade"
    APPLICATIONS ||--o{ APPLICATION_STATUS_HISTORY : "history cascade"
    USERS ||--o{ APPLICATION_STATUS_HISTORY : "actor restrict"
    APPLICATIONS ||--o{ INTERNAL_NOTES : "notes cascade"
    USERS |o--o{ INTERNAL_NOTES : "author set null"
    APPLICATIONS ||--o{ INTERVIEWS : "rounds cascade"
    USERS |o--o{ AUDIT_EVENTS : "actor set null"
    USERS |o--o{ EMAIL_OUTBOX : "recipient set null"
    USERS ||--o{ NOTIFICATIONS : "owner cascade"
    JOBS |o--o{ NOTIFICATIONS : "posting set null"
    APPLICATIONS |o--o{ NOTIFICATIONS : "application set null"
    DEMO_WORKSPACES {
        uuid id PK
        timestamptz expires_at
    }
    USERS {
        uuid id PK
        varchar email UK
        role role
        int auth_version
        uuid demo_workspace_id FK
    }
    REFRESH_TOKENS {
        uuid id PK
        uuid user_id FK
        uuid session_id
        varchar token_hash UK
    }
    DEPARTMENTS {
        uuid id PK
        varchar name UK
    }
    COURSES {
        uuid id PK
        uuid department_id FK
        varchar name
    }
    SPECIALIZATIONS {
        uuid id PK
        uuid course_id FK
        varchar name
    }
    STUDENT_PROFILES {
        uuid user_id PK,FK
        uuid department_id FK
        uuid course_id FK
        uuid specialization_id FK
        uuid verified_by FK
        int graduation_year
    }
    COMPANIES {
        uuid id PK
        varchar name UK
    }
    JOBS {
        uuid id PK
        uuid admin_id FK
        uuid company_id FK
        varchar status
        jsonb application_questions
        timestamptz application_deadline
    }
    JOB_ELIGIBILITY {
        uuid id PK
        uuid job_id FK
        uuid department_id FK
        uuid course_id FK
        uuid specialization_id FK
    }
    APPLICATIONS {
        uuid id PK
        uuid student_id FK
        uuid job_id FK
        varchar status
        jsonb profile_snapshot
        jsonb question_answers
        jsonb job_snapshot
        varchar resume_storage_key UK
    }
    APPLICATION_STATUS_HISTORY {
        uuid id PK
        uuid application_id FK
        uuid changed_by FK
        varchar new_status
    }
    APPLICATION_DRAFTS {
        uuid id PK
        uuid student_id FK
        uuid job_id FK
        jsonb answers
    }
    SAVED_JOBS {
        uuid id PK
        uuid student_id FK
        uuid job_id FK
    }
    INTERNAL_NOTES {
        uuid id PK
        uuid application_id FK
        uuid author_id FK
    }
    INTERVIEWS {
        uuid id PK
        uuid application_id FK
        timestamptz starts_at
        varchar status
    }
    AUDIT_EVENTS {
        uuid id PK
        uuid actor_id FK
        uuid entity_id
    }
    EMAIL_OUTBOX {
        uuid id PK
        uuid recipient_id FK
        varchar event_key UK
        varchar status
    }
    NOTIFICATIONS {
        uuid id PK
        uuid user_id FK
        uuid related_job_id FK
        uuid related_application_id FK
    }
```

The application and draft tables use unique student/job pairs, as does saved jobs. Courses and specializations use parent-scoped unique names. Retained companies, notifications and demo workspace records are part of the schema. The [database reference](../DATABASE.md) explains which runtime paths still use them.

## Resume storage

```mermaid
flowchart TD
    Pick["Select one PDF"] --> Multipart["Authenticated multipart submission"]
    Multipart --> Validate["Multer caps, file type, signature and pdf-lib load"]
    Validate --> Mode{"Simulation enabled?"}
    Mode -->|yes| Drop["Zero and discard bytes; mark simulated"]
    Mode -->|no| Disk["Write private UUID-named PDF"]
    Drop --> Metadata["Application metadata and snapshots"]
    Disk --> Metadata
    Metadata --> Request["Owner or scoped staff requests download"]
    Request --> Gate{"Authorized, file recorded and not removed?"}
    Gate -->|no| Deny["404 or auth error"]
    Gate -->|yes| Attachment["Private PDF attachment; sample for simulated or legacy sample"]
    Metadata --> Retention["Manager document removal after configured review"]
    Retention --> Revoke["Mark removed and clear submitted documents"]
    Revoke --> Cleanup["Attempt unlink; traditional worker retries retained keys"]
```

A public fictional sample exists in the build. It contains no applicant upload. The current Vercel mode discards actual PDF bytes. [Resume feature and retention](../FEATURE_FLOWS.md#application-submission-and-resumes)
