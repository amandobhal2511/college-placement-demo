import { accountScope } from '../services/dataScope.js';
import cron from "node-cron";

import db from "../models/drizzle.js";

import { usersTable } from "../models/schema.js";

import { lt, and, eq } from "drizzle-orm";

cron.schedule("0 2 * * *", async () => {

    try {

        // Delete unverified users older than 48 hours
        const userCutoff = new Date(
            Date.now() - 48 * 60 * 60 * 1000
        );

        const deletedUsers = await db
            .delete(usersTable)
            .where(
                and(
                    accountScope(),
                    eq(usersTable.email_verified, false),
                    lt(usersTable.created_at, userCutoff)
                )
            )
            .returning({
                id: usersTable.id
            });

        console.log(
            `Unverified user cleanup completed. Deleted ${deletedUsers.length} users.`
        );

    } catch (error) {
        console.error("Cleanup job failed:", error);
    }
});