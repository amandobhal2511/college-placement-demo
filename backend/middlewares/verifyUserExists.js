import db from "../models/drizzle.js";
import { usersTable } from "../models/schema.js";
import { and, isNull, eq } from "drizzle-orm";

export async function verifyUserExists( req , res , next ) {
    try{
        let { email } = req.body;
        email = email.trim().toLowerCase();

        const user = await db
        .select({
            id: usersTable.id,
            name: usersTable.name,
            email: usersTable.email
        })
        .from(usersTable)
        .where(and(eq(usersTable.email, email), isNull(usersTable.demo_workspace_id)));

        if( user.length === 0 ){
            return res.status(404).json({
                success: false,
                message: "User not found",
            });
        }

        req.user = user[0];
        next();
    }
    catch( error ){
        next(error);
    }
}