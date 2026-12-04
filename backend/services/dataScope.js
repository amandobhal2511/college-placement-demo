import { eq, inArray, isNull } from 'drizzle-orm';
import { usersTable, jobs } from '../models/schema.js';

// NULL identifies normal accounts; a UUID identifies exactly one demo workspace.
export const accountScope = workspace => workspace ? eq(usersTable.demo_workspace_id, workspace) : isNull(usersTable.demo_workspace_id);
export const jobScope = (connection, workspace = null) => inArray(jobs.admin_id, connection.select({ id: usersTable.id }).from(usersTable).where(accountScope(workspace)));
