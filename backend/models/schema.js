import {
  pgTable,
  varchar,
  uuid,
  boolean,
  timestamp,
  pgEnum,
  text,
  integer,
  numeric,
  unique,
  check,
  jsonb,
  index,
} from "drizzle-orm/pg-core";

import { sql } from "drizzle-orm";

export const roleEnum = pgEnum("role", ["admin", "user"]);

export const demoWorkspaces = pgTable('demo_workspaces', {
  id: uuid('id').primaryKey().defaultRandom(),
  expires_at: timestamp('expires_at', { withTimezone: true }).notNull(),
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const usersTable = pgTable("users" , {
    id: uuid().primaryKey().defaultRandom(),
    name: varchar().notNull(),
    email: varchar().notNull().unique(),
    password_hash: varchar( { length: 255 } ).notNull(),
    role: roleEnum().notNull().default("user"),
    admin_scope: varchar("admin_scope", { length: 20 }).notNull().default("all"),
    auth_version: integer('auth_version').notNull().default(0),
    demo_workspace_id: uuid('demo_workspace_id').references(() => demoWorkspaces.id, { onDelete: 'cascade' }),
    email_verified: boolean().notNull().default(false),
    created_at: timestamp().defaultNow().notNull(),
    updated_at: timestamp().defaultNow().notNull(),
});


export const refreshTokens = pgTable("refresh_tokens", {

    id: uuid("id")
        .defaultRandom()
        .primaryKey(),

    userId: uuid("user_id")
        .notNull()
        .references(() => usersTable.id, { onDelete: "cascade" }),

    sessionId: uuid("session_id")
        .notNull()
        .defaultRandom(),

    tokenHash: varchar("token_hash", { length: 64 })
        .notNull()
        .unique(),

    expiresAt: timestamp("expires_at", { withTimezone: true })
        .notNull(),

    createdAt: timestamp("created_at", { withTimezone: true })
        .defaultNow()
        .notNull(),
});


export const departments = pgTable("departments", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 150 }).notNull().unique(),
  description: text("description"),
  is_active: boolean("is_active").notNull().default(true),
  created_at: timestamp("created_at").notNull().defaultNow(),
  updated_at: timestamp("updated_at").notNull().defaultNow(),
});


export const courses = pgTable(
  "courses",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    department_id: uuid("department_id")
      .notNull()
      .references(() => departments.id, { onDelete: "restrict" }),

    name: varchar("name", { length: 150 }).notNull(),
    degree_level: varchar("degree_level", { length: 50 }).notNull(),
    duration_years: integer("duration_years"),
    is_active: boolean("is_active").notNull().default(true),
    created_at: timestamp("created_at").notNull().defaultNow(),
    updated_at: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    unique("courses_department_name_unique").on(
      table.department_id,
      table.name,
    ),
  ],
);



export const specializations = pgTable(
  "specializations",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    course_id: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "restrict" }),

    name: varchar("name", { length: 150 }).notNull(),
    description: text("description"),
    is_active: boolean("is_active").notNull().default(true),
    created_at: timestamp("created_at").notNull().defaultNow(),
    updated_at: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    unique("specializations_course_name_unique").on(
      table.course_id,
      table.name,
    ),
  ],
);



export const studentProfiles = pgTable("student_profiles", {
  user_id: uuid("user_id")
    .primaryKey()
    .references(() => usersTable.id, { onDelete: "cascade" }),

  department_id: uuid("department_id")
    .notNull()
    .references(() => departments.id, { onDelete: "restrict" }),

  course_id: uuid("course_id")
    .notNull()
    .references(() => courses.id, { onDelete: "restrict" }),

  specialization_id: uuid("specialization_id")
    .references(() => specializations.id, { onDelete: "restrict" }),

  phone: varchar("phone", { length: 20 }),
  graduation_year: integer("graduation_year"),
  student_roll_no: varchar("student_roll_no", { length: 100 }),
  student_id: varchar("student_id", { length: 100 }),
  github_url: varchar("github_url", { length: 500 }),
  linkedin_url: varchar("linkedin_url", { length: 500 }),
  portfolio_url: varchar("portfolio_url", { length: 500 }),
  resume_url: varchar("resume_url", { length: 500 }),
  verification_status: varchar("verification_status", { length: 20 }).notNull().default("pending"),
  verified_by: uuid("verified_by").references(() => usersTable.id, { onDelete: "set null" }),
  verified_at: timestamp("verified_at", { withTimezone: true }),
  verification_note: text("verification_note"),
  placement_participating: boolean("placement_participating").notNull().default(true),
  job_email_opt_in: boolean("job_email_opt_in").notNull().default(true),

  created_at: timestamp("created_at").notNull().defaultNow(),
  updated_at: timestamp("updated_at").notNull().defaultNow(),
});



export const companies = pgTable("companies", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 200 }).notNull().unique(),
  website: text("website"),
  description: text("description"),
  contact_email: text("contact_email"),
  verified_at: timestamp("verified_at", { withTimezone: true }),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const jobs = pgTable("jobs", {
  id: uuid("id").primaryKey().defaultRandom(),

  admin_id: uuid("admin_id")
    .notNull()
    .references(() => usersTable.id, { onDelete: "restrict" }),

  title: varchar("title", { length: 200 }).notNull(),
  company_name: varchar("company_name", { length: 200 }).notNull(),
  company_id: uuid("company_id").references(() => companies.id, { onDelete: "restrict" }),
  description: text("description").notNull(),
  location: varchar("location", { length: 200 }),
  job_type: varchar("job_type", { length: 50 }).notNull(),
  work_mode: varchar("work_mode", { length: 50 }).notNull(),

  salary_min: numeric("salary_min", { precision: 12, scale: 2 }),
  salary_max: numeric("salary_max", { precision: 12, scale: 2 }),

  application_deadline: timestamp("application_deadline", {
    withTimezone: true,
  }),

  status: varchar("status", { length: 30 }).notNull().default("draft"),
  application_questions: jsonb("application_questions").notNull().default([]),
  details: jsonb("details").notNull().default({}),
  close_reason: text("close_reason"),
  completed_at: timestamp("completed_at", { withTimezone: true }),
  archived_at: timestamp("archived_at", { withTimezone: true }),

  created_at: timestamp("created_at").notNull().defaultNow(),
  updated_at: timestamp("updated_at").notNull().defaultNow(),
}, table => [index("jobs_admin_status_idx").on(table.admin_id, table.status)]);




export const jobEligibility = pgTable(
  "job_eligibility",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    job_id: uuid("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),

    department_id: uuid("department_id")
      .references(() => departments.id, { onDelete: "restrict" }),

    course_id: uuid("course_id")
      .references(() => courses.id, { onDelete: "restrict" }),

    specialization_id: uuid("specialization_id")
      .references(() => specializations.id, { onDelete: "restrict" }),
  },
  (table) => [
    check(
      "job_eligibility_has_criterion",
      sql`
        ${table.department_id} IS NOT NULL
        OR ${table.course_id} IS NOT NULL
        OR ${table.specialization_id} IS NOT NULL
      `,
    ),
  ],
);




export const applications = pgTable(
  "applications",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    student_id: uuid("student_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "restrict" }),

    job_id: uuid("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "restrict" }),

    resume_url: varchar("resume_url", { length: 500 }),
    cover_letter: text("cover_letter"),
    profile_snapshot: jsonb("profile_snapshot"),
    question_answers: jsonb("question_answers"),
    job_snapshot: jsonb("job_snapshot"),
    documents_removed_at: timestamp("documents_removed_at", { withTimezone: true }),
    reporting_year: integer("reporting_year"),
    reporting_department: varchar("reporting_department", { length: 150 }),
    resume_storage_key: varchar("resume_storage_key", { length: 64 }).unique(),
    resume_filename: varchar("resume_filename", { length: 255 }),
    resume_size: integer("resume_size"),
    resume_kind: varchar('resume_kind', { length: 20 }).notNull().default('uploaded'),

    status: varchar("status", { length: 30 })
      .notNull()
      .default("pending"),

    applied_at: timestamp("applied_at", {
      withTimezone: true,
    }).notNull().defaultNow(),

    updated_at: timestamp("updated_at", {
      withTimezone: true,
    }).notNull().defaultNow(),
  },
  (table) => [
    unique("applications_student_job_unique").on(
      table.student_id,
      table.job_id,
    ),
    index("applications_job_status_idx").on(table.job_id, table.status),
  ],
);



export const savedJobs = pgTable(
  "saved_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    student_id: uuid("student_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),

    job_id: uuid("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),

    created_at: timestamp("created_at")
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("saved_jobs_student_job_unique").on(
      table.student_id,
      table.job_id,
    ),
  ],
);



export const notifications = pgTable("notifications", {
  id: uuid("id").primaryKey().defaultRandom(),

  user_id: uuid("user_id")
    .notNull()
    .references(() => usersTable.id, { onDelete: "cascade" }),

  title: varchar("title", { length: 200 }).notNull(),
  message: text("message").notNull(),

  type: varchar("type", { length: 50 }).notNull(),

  related_job_id: uuid("related_job_id")
    .references(() => jobs.id, { onDelete: "set null" }),

  related_application_id: uuid("related_application_id")
    .references(() => applications.id, { onDelete: "set null" }),

  is_read: boolean("is_read").notNull().default(false),

  created_at: timestamp("created_at", {
    withTimezone: true,
  }).notNull().defaultNow(),
});



export const applicationStatusHistory = pgTable(
  "application_status_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    application_id: uuid("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),

    changed_by: uuid("changed_by")
      .notNull()
      .references(() => usersTable.id, { onDelete: "restrict" }),

    old_status: varchar("old_status", { length: 30 }),
    new_status: varchar("new_status", { length: 30 }).notNull(),

    note: text("note"),

    created_at: timestamp("created_at", {
      withTimezone: true,
    }).notNull().defaultNow(),
  },
);

export const applicationDrafts = pgTable('application_drafts', {
  id: uuid('id').primaryKey().defaultRandom(),
  student_id: uuid('student_id').notNull().references(() => usersTable.id, { onDelete: 'cascade' }),
  job_id: uuid('job_id').notNull().references(() => jobs.id, { onDelete: 'cascade' }),
  answers: jsonb('answers').notNull().default({}),
  cover_letter: text('cover_letter'),
  updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, table => [unique('draft_student_job_unique').on(table.student_id, table.job_id)]);

export const internalNotes = pgTable('internal_notes', {
  id: uuid('id').primaryKey().defaultRandom(),
  application_id: uuid('application_id').notNull().references(() => applications.id, { onDelete: 'cascade' }),
  author_id: uuid('author_id').references(() => usersTable.id, { onDelete: 'set null' }),
  note: text('note').notNull(),
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const interviews = pgTable('interviews', {
  id: uuid('id').primaryKey().defaultRandom(),
  application_id: uuid('application_id').notNull().references(() => applications.id, { onDelete: 'cascade' }),
  title: varchar('title', { length: 200 }).notNull(),
  starts_at: timestamp('starts_at', { withTimezone: true }).notNull(),
  duration_minutes: integer('duration_minutes').notNull().default(30),
  location: text('location').notNull(),
  status: varchar('status', { length: 30 }).notNull().default('scheduled'),
  updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, table => [index("interviews_status_time_idx").on(table.status, table.starts_at)]);

export const auditEvents = pgTable('audit_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  actor_id: uuid('actor_id').references(() => usersTable.id, { onDelete: 'set null' }),
  action: varchar('action', { length: 80 }).notNull(),
  entity_id: uuid('entity_id'),
  details: jsonb('details').notNull().default({}),
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const emailOutbox = pgTable('email_outbox', {
  id: uuid('id').primaryKey().defaultRandom(),
  event_key: varchar('event_key', { length: 250 }).notNull().unique(),
  recipient_id: uuid('recipient_id').references(() => usersTable.id, { onDelete: 'set null' }),
  recipient: text('recipient').notNull(),
  subject: text('subject').notNull(),
  body: text('body').notNull(),
  link: text('link'),
  status: varchar('status', { length: 20 }).notNull().default('pending'),
  attempts: integer('attempts').notNull().default(0),
  available_at: timestamp('available_at', { withTimezone: true }).notNull().defaultNow(),
  locked_at: timestamp('locked_at', { withTimezone: true }),
  sent_at: timestamp('sent_at', { withTimezone: true }),
  last_error: varchar('last_error', { length: 100 }),
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, table => [index("email_outbox_delivery_idx").on(table.status, table.available_at)]);
