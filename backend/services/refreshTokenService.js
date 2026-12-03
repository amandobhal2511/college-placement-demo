import db from "../models/drizzle.js";
import { refreshTokens , usersTable  } from "../models/schema.js";
import { eq , and } from "drizzle-orm";
import { generateRefreshToken , hashRefreshToken} from "../utils/refreshToken.js";

export async function createRefreshToken(userId) {
    const refreshToken = generateRefreshToken();

    const tokenHash = hashRefreshToken(refreshToken);

    const expiresAt = new Date(
        Date.now() + 7 * 24 * 60 * 60 * 1000
    );

    await db
        .insert(refreshTokens)
        .values({
            userId,
            tokenHash,
            expiresAt
        });

    return refreshToken;
}

export async function findRefreshToken(token) {
    const tokenHash = hashRefreshToken(token);

    const result = await db
        .select({
            id: refreshTokens.id,
            userId: refreshTokens.userId,
            sessionId: refreshTokens.sessionId,
            role: usersTable.role,
            auth_version: usersTable.auth_version,
            demo_workspace_id: usersTable.demo_workspace_id,
            expiresAt: refreshTokens.expiresAt,
        })
        .from(refreshTokens)
        .innerJoin(
            usersTable,
            eq(refreshTokens.userId, usersTable.id)
        )
        .where(eq(refreshTokens.tokenHash, tokenHash))
        .limit(1);

    return result[0] ?? null;
}

export async function rotateRefreshToken(token, tokenRecord) {

    const newRefreshToken = generateRefreshToken();

    const newTokenHash = hashRefreshToken(newRefreshToken);

    const newExpiresAt = new Date(
        Date.now() + 7 * 24 * 60 * 60 * 1000
    );

    const oldTokenHash = hashRefreshToken(token);

    const result = await db
        .update(refreshTokens)
        .set({
            tokenHash: newTokenHash,
            expiresAt: newExpiresAt
        })
        .where(
            and(
                eq(refreshTokens.id, tokenRecord.id),
                eq(refreshTokens.tokenHash, oldTokenHash)
            )
        )
        .returning({
            id: refreshTokens.id,
            userId: refreshTokens.userId,
            sessionId: refreshTokens.sessionId,
            expiresAt: refreshTokens.expiresAt
        });

    if (result.length === 0) {
        return null;
    }

    return {
        refreshToken: newRefreshToken,
        tokenRecord: result[0]
    };
}

export async function revokeAllRefreshTokens(userId) {
    await db
        .delete(refreshTokens)
        .where(eq(refreshTokens.userId, userId));
}


export async function revokeRefreshToken(token) {
    const tokenHash = hashRefreshToken(token);

    await db
        .delete(refreshTokens)
        .where(eq(refreshTokens.tokenHash, tokenHash));
}
