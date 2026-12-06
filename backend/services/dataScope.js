import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { usersTable, jobs, applications, emailOutbox } from '../models/schema.js';
import { fail } from '../utils/validation.js';

// Historical workspace tags remain quarantined until separately approved data cleanup.
export function requireNormalAccount(account) {
  if (!account?.email_verified || account.demo_workspace_id) fail('This account is not available.', 401);
}
export const accountScope = () => isNull(usersTable.demo_workspace_id);
// Preserve records with deleted actors; exclude explicitly tagged historical actors.
export const actorScope = (connection, column) => or(isNull(column), inArray(column, connection.select({ id: usersTable.id }).from(usersTable).where(accountScope())));
export const jobScope = connection => inArray(jobs.admin_id, connection.select({ id: usersTable.id }).from(usersTable).where(accountScope()));
export const applicationScope = connection => and(
  inArray(applications.student_id, connection.select({ id: usersTable.id }).from(usersTable).where(accountScope())),
  inArray(applications.job_id, connection.select({ id: jobs.id }).from(jobs).where(jobScope(connection))),
);

// Filter before claiming: quarantined/missing recipients and cross-linked events
// stay untouched and cannot block delivery of later eligible messages.
export const emailScope = connection => and(
  inArray(emailOutbox.recipient_id, connection.select({ id: usersTable.id }).from(usersTable).where(and(accountScope(), eq(usersTable.email_verified, true), eq(usersTable.email, emailOutbox.recipient)))),
  or(isNull(emailOutbox.link), inArray(emailOutbox.link, ['login.html', 'dashboard.html']),
    inArray(emailOutbox.link, connection.select({ link: sql`'job.html?id=' || ${jobs.id}` }).from(jobs).where(jobScope(connection))),
    inArray(emailOutbox.link, connection.select({ link: sql`'application.html?id=' || ${applications.id}` }).from(applications).where(and(applicationScope(connection), eq(applications.student_id, emailOutbox.recipient_id)))),
  ),
);
