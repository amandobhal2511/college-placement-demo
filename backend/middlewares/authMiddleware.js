import db from '../models/drizzle.js';
import { eq } from 'drizzle-orm';
import { usersTable } from '../models/schema.js';
import { verifyAccessToken } from '../utils/jwt.js';
import { checkDemoAccount } from '../services/demoService.js';

export async function userAlreadyExisting( req , res , next ){
    try{
        const {email} = req.body;
        const result = await db
        .select()
        .from(usersTable)
        .where(eq( usersTable.email , email ));

        if( result.length > 0 ){
            return res.status(409).json({error: `User with email ${email} is already Registered`});
        }
        next();
    }
    catch(error){
        next(error);
    }

}

export async function authenticateUser(req, res, next) {
    try {
        // Check for token in cookies OR Authorization header
        const token = req.cookies.accessToken || (req.headers.authorization && req.headers.authorization.split(' ')[1]);

        if (!token) {
            return res.status(401).json({
                success: false,
                message: "You are not Authenticated"
            });
        }

        const decoded = verifyAccessToken(token);
        const [account] = await db.select().from(usersTable).where(eq(usersTable.id, decoded.sub));
        if (!account?.email_verified || account.auth_version !== (decoded.version ?? 0)) throw new Error('Session revoked');
        await checkDemoAccount(account);

        req.user = {
            id: decoded.sub,
            role: account.role
        };

        next();

    } catch (error) {
        return res.status(401).json({
            success: false,
            message: "Invalid or expired access token."
        });
    }
}

export function authorizeRole(...allowedRoles) {
    return (req, res, next) => {
        if (!req.user || !allowedRoles.includes(req.user.role)) {
            return res.status(403).json({
                success: false,
                message: "You do not have permission to perform this action."
            });
        }

        next();
    };
}
