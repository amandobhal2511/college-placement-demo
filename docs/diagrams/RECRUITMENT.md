# Recruitment diagrams

## Job management and sharing

```mermaid
flowchart TD
    Staff["Scoped coordinator"] --> Editor["Job editor"]
    Editor --> Fields["Details, deadline, academic groups, graduation years and questions"]
    Fields --> Preview["Optional validation and matching count"]
    Fields --> Draft["Save draft"]
    Draft --> Pub{"Publish with future deadline?"}
    Pub -->|yes| Visible["Published and discoverable before cutoff"]
    Pub -->|no| Fix["Keep draft and correct input"]
    Visible --> Share["Copy link or open WhatsApp draft using saved data"]
    Share --> Open["Student opens authenticated job detail"]
    Visible --> Edit["Scoped edit, reason if students applied"]
    Edit --> History["Audit and applicant email, original submissions retained"]
    Visible --> Close["Close manually or by deadline worker"]
    Close --> Keep["Existing applications and history remain"]
    Visible --> Delete{"Any application exists?"}
    Draft --> Delete
    Delete -->|yes| Conflict["409, offer close"]
    Delete -->|no| Remove["Audit and delete confirmed job"]
```

A deadline immediately blocks submissions. Published UUIDs grant no additional permissions. If the editor has unsaved changes, sharing uses the saved version. [Job feature](../FEATURE_FLOWS.md#jobs-eligibility-and-sharing)

## Job states

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> published: Publish with future deadline
    published --> closed: Coordinator or deadline maintenance
    closed --> published: Future deadline required
    published --> cancelled: Reasoned cancellation
    closed --> cancelled: Reasoned cancellation
    closed --> completed: All normal applicants have final outcomes
    completed --> archived: Staff or configured automatic archive
    cancelled --> archived: Staff archive
```

The diagram covers dedicated action transitions; API creation can also accept a validated published or closed initial state. Duplicate creates a separate draft with no deadline or applicants. Request-time expiry may precede persisted closure. [Job controllers](../../backend/controllers/jobControllers.js)

## Application submission

```mermaid
sequenceDiagram
    actor Student
    participant Page as Dashboard, job and apply screens
    participant API as Protected application API
    participant PG as PostgreSQL
    participant Disk as Private disk
    Student->>Page: Complete profile and discover eligible jobs
    Page->>API: Load job, saved profile and optional draft
    API-->>Page: Profile summary, questions, eligibility and draft
    opt Draft
        Page->>API: Save private answers and optional cover letter
    end
    Student->>Page: Select resume, answer questions, confirm submit
    Page->>API: Multipart request with version hints
    API->>API: Validate upload format and size
    API->>PG: Lock job, reject duplicate, recheck cutoff, rules and versions
    API->>API: Validate configured answers and create snapshots
    opt Real private storage
        API->>Disk: Persist PDF with random key
    end
    API->>PG: Insert application, initial history and receipt event, clear draft
    PG-->>API: Commit
    API-->>Page: 201 with application ID
    Page-->>Student: Open application tracking
```

Disk write has compensating removal on rollback. The simulated branch discards bytes. [Application contract](../API_REFERENCE.md#applications-resumes-and-recruitment)

## Applicant review

```mermaid
flowchart LR
    Staff["Scoped staff"] --> Review["Fetch job applicants"]
    Review --> Filter["Search name or email, stage, department and year"]
    Filter --> Detail["Review answers, snapshot, history and resume"]
    Filter --> Export["Audit export then generate filtered CSV in browser"]
    Detail --> Private["Private note"]
    Detail --> Interview["Schedule or update interview"]
    Detail --> Stage["Single or atomic bulk status change"]
    Stage --> History["Application status history and audit"]
    Interview --> History
    History --> Mail["Outbox and student updates"]
    Stage --> Student["Student can respond to offer or withdraw at allowed stages"]
```

Filter/pagination run in the staff browser. Bulk transitions validate every selected applicant before writing. [Recruitment workflow](../FEATURE_FLOWS.md#recruitment-review-and-outcomes)

## Application states

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> under_review
    pending --> shortlisted
    pending --> interview
    pending --> selected
    pending --> rejected
    under_review --> shortlisted
    under_review --> interview
    under_review --> selected
    under_review --> rejected
    shortlisted --> interview
    shortlisted --> selected
    shortlisted --> rejected
    interview --> selected
    interview --> rejected
    selected --> rejected
    selected --> offer_issued
    offer_issued --> offer_accepted
    offer_issued --> offer_declined
    offer_accepted --> joined
    offer_accepted --> offer_declined
    rejected --> under_review: Explicit scoped reopening with reason
```

In addition to the ordinary status transitions shown, students can withdraw from non-final stages except `offer_accepted`. Job cancellation marks non-final applications `cancelled`, including any unresolved accepted offer, and preserves final outcomes. Terminal states are `rejected`, `withdrawn`, `offer_declined`, `joined` and `cancelled`; the separate reopening action applies only to rejection while the job is published or closed. Scheduling can set `interview` from pending, under review, shortlisted or interview. [Transition service](../../backend/services/recruitmentService.js) · [Exceptions](../../backend/controllers/recruitmentControllers.js)
