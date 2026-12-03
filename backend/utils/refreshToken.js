import crypto from "crypto";
import { eq } from "drizzle-orm";

export function generateRefreshToken() {
    return crypto.randomBytes(64).toString("hex");
}

export function hashRefreshToken(token) {
    return crypto
        .createHash("sha256")
        .update(token)
        .digest("hex");
}

export async function findRefreshToken(token) {
    const tokenHash = hashRefreshToken(token);

    const result = await db
        .select({
            id: refreshTokens.id,
            userId: refreshTokens.userId,
            expiresAt: refreshTokens.expiresAt,
        })
        .from(refreshTokens)
        .where(eq(refreshTokens.tokenHash, tokenHash))
        .limit(1);

    return result[0] ?? null;
}