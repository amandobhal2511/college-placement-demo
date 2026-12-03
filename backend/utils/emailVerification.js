import redis from "./redis.js";
import { consumeOtp } from './consumeOtp.js';

export async function storeEmailVerificationOtp(userId, otpHash) {
    const key = `email-verification:${userId}`;

    await redis.set(
        key,
        otpHash,
        "EX",
        5 * 60
    );
}

export async function verifyEmailVerificationOtp(userId, otp) {
    return consumeOtp(`email-verification:${userId}`, otp);
}
