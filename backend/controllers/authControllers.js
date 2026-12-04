import db from '../models/drizzle.js';
import bcrypt from 'bcrypt';
import { generateOTP , hashOTP } from '../utils/otp.js';
import { sendVerificationEmail , sendPasswordResetEmail } from '../services/emailService.js'
import { and, isNull, eq, sql } from 'drizzle-orm';
import { generateAccessToken } from '../utils/jwt.js';
import { createRefreshToken , findRefreshToken , rotateRefreshToken , revokeRefreshToken , revokeAllRefreshTokens } from "../services/refreshTokenService.js";
import { usersTable , refreshTokens } from '../models/schema.js';
import { storePasswordResetOtp , verifyPasswordResetOtp , createPasswordResetSession , getPasswordResetUserId } from '../utils/passwordReset.js';
import { storeEmailVerificationOtp , verifyEmailVerificationOtp } from '../utils/emailVerification.js';
import redis from "../utils/redis.js";
import { queueEmail } from '../services/recruitmentService.js';
import { clearLoginFailures } from '../middlewares/rateLimiter.js';
import { checkDemoAccount } from '../services/demoService.js';

export async function signupController( req , res , next ){
    try{
        let { name , email , password } = req.body;

        email = email.trim().toLowerCase();

        const passwordHash = await bcrypt.hash(password, 10);

        const user = await db
        .insert(usersTable)
        .values({
            name,
            email,
            password_hash: passwordHash,
        })
        .returning({
            id: usersTable.id,
            name: usersTable.name,
            email: usersTable.email,
        });

        const otp = generateOTP();
        const otpHash = await hashOTP(otp);

        await storeEmailVerificationOtp(user[0].id, otpHash);

        let emailSent = true;
        try { await sendVerificationEmail(email, otp); } catch { emailSent = false; }

        return res.status(201).json({
            success: true,
            email_sent: emailSent,
            message: `User with email ${email} registered successfully`,
            user
        })
    }

    catch(error){
        next(error);
    }
}

export async function verifyEmailController(req, res, next) {

    try {

        const { otp } = req.body;

        const userId = req.user.id;

        if (typeof otp !== "string" || !/^\d{6}$/.test(otp)) {
            return res.status(400).json({
                success: false,
                message: "OTP must be a 6-digit code."
            });
        }

        const isOtpValid = await verifyEmailVerificationOtp(userId, otp);

        if (!isOtpValid) {
            return res.status(400).json({
                success: false,
                message: "Invalid or expired OTP."
            });
        }

        await db.transaction(async tx => {
        await tx
            .update(usersTable)
            .set({
                email_verified: true,
                updated_at: new Date()
            })
            .where(eq(usersTable.id, userId));

        await queueEmail(tx, userId, 'welcome:' + userId, 'Welcome to Doon University Placement Portal', 'Your email is verified. Complete your academic profile to explore opportunities.', 'login.html');
        });

        return res.status(200).json({
            success: true,
            message: "Email verified Successfully."
        });

    } catch (error) {

        next(error);

    }
}


export async function resendVerificationOtpController(req, res, next) {

    try {

        const userId = req.user.id;

        const otp = generateOTP();

        const otpHash = await hashOTP(otp);

        await storeEmailVerificationOtp(userId, otpHash);

        await sendVerificationEmail(req.user.email, otp);

        return res.status(200).json({
            success: true,
            message: "A new OTP has been sent to your email."
        });

    } catch (error) {

        next(error);

    }
}


export async function loginController(req, res, next) {
    try {
        let { email, password } = req.body;

        email = email.trim().toLowerCase();

        const user = await db
            .select({
                id: usersTable.id,
                name: usersTable.name,
                passwordHash: usersTable.password_hash,
                role: usersTable.role,
                emailVerified: usersTable.email_verified,
                auth_version: usersTable.auth_version,
            })
            .from(usersTable)
            .where(and(eq(usersTable.email, email), isNull(usersTable.demo_workspace_id)))
            .limit(1);

        if (user.length === 0) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password."
            });
        }

        const currentUser = user[0];

        if (!currentUser.emailVerified) {
            return res.status(403).json({
                success: false,
                message: "Please verify your email before logging in."
            });
        }

        const isPasswordValid = await bcrypt.compare(
            password,
            currentUser.passwordHash
        );

        if (!isPasswordValid) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password."
            });
        }

        // Now password is valid, Generating the access token
        await clearLoginFailures(email);
        const accessToken = generateAccessToken(currentUser.id,currentUser.role,currentUser.auth_version);

        // Generating the refresh token
        const refreshToken = await createRefreshToken(currentUser.id);

        res.cookie("accessToken", accessToken , {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            maxAge: 15 * 60 * 1000
        });

        res.cookie("refreshToken", refreshToken, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            maxAge: 7 * 24 * 60 * 60 * 1000
        });


        return res.status(200).json({
            success: true,
            message: "Login successful.",
            user: {
                id: currentUser.id,
                name: currentUser.name,
                role: currentUser.role,
                email: email
            }
        });

    } catch (error) {
        next(error);
    }
}

export async function refreshTokenController(req, res, next) {
    try {

        const refreshToken = req.cookies.refreshToken;

        if (!refreshToken) {
            return res.status(401).json({
                success: false,
                message: "Invalid or expired refresh token"
            });
        }

        const tokenRecord = await findRefreshToken(refreshToken);

        if (!tokenRecord) {
            return res.status(401).json({
                success: false,
                message: "Invalid or expired refresh token"
            });
        }

        if (new Date() > tokenRecord.expiresAt) {
            return res.status(401).json({
                success: false,
                message: "Invalid or expired refresh token"
            });
        }

        await checkDemoAccount(tokenRecord);

        const rotationResult = await rotateRefreshToken(
            refreshToken,
            tokenRecord
        );

        if (!rotationResult) {
            return res.status(401).json({
                success: false,
                message: "Invalid or expired refresh token"
            });
        }

        const accessToken = generateAccessToken(
            tokenRecord.userId,
            tokenRecord.role,
            tokenRecord.auth_version
        );

        res.cookie("accessToken", accessToken, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            maxAge: 15 * 60 * 1000
        });

        res.cookie("refreshToken", rotationResult.refreshToken, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            maxAge: 7 * 24 * 60 * 60 * 1000
        });

        return res.status(200).json({
            success: true,
            message: "Token refreshed successfully."
        });

    } catch (error) {
        next(error);
    }
}

export async function forgotPasswordController(req, res, next) {
    try {
        let { email } = req.body;

        email = email.trim().toLowerCase();

        const user = await db
            .select({
                id: usersTable.id,
                emailVerified: usersTable.email_verified
            })
            .from(usersTable)
            .where(and(eq(usersTable.email, email), isNull(usersTable.demo_workspace_id)))
            .limit(1);

        const genericResponse = {
            success: true,
            message: "If an account exists for this email, a reset code has been sent."
        };

        if (user.length === 0 || !user[0].emailVerified) {
            return res.status(200).json(genericResponse);
        }

        const otp = generateOTP();

        const otpHash = await hashOTP(otp);

        await storePasswordResetOtp(
            user[0].id,
            otpHash
        );

        await sendPasswordResetEmail(
            email,
            otp
        );

        return res.status(200).json(genericResponse);

    } catch (error) {
        next(error);
    }
}


export async function verifyPasswordResetOtpController(req, res, next) {
    try {
        let { email, otp } = req.body;

        email = email.trim().toLowerCase();

        const user = await db
            .select({
                id: usersTable.id,
                emailVerified: usersTable.email_verified
            })
            .from(usersTable)
            .where(and(eq(usersTable.email, email), isNull(usersTable.demo_workspace_id)))
            .limit(1);

        if (
            user.length === 0 ||
            !user[0].emailVerified
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid or expired reset code."
            });
        }

        const isValid = await verifyPasswordResetOtp(
            user[0].id,
            otp
        );

        if (!isValid) {
            return res.status(400).json({
                success: false,
                message: "Invalid or expired reset code."
            });
        }

        const resetToken = await createPasswordResetSession( user[0].id );

        res.cookie("passwordResetToken", resetToken, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            maxAge: 10 * 60 * 1000
        });

        return res.status(200).json({
            success: true,
            message: "Reset code verified successfully."
        });

    } catch (error) {
        next(error);
    }
}

export async function resetPasswordController(req, res, next) {
    try {
        const resetToken = req.cookies.passwordResetToken;

        if (!resetToken) {
            return res.status(400).json({
                success: false,
                message: "Password reset session is missing or expired."
            });
        }

        const resetSession = await getPasswordResetUserId(resetToken);

        if (!resetSession) {
            return res.status(400).json({
                success: false,
                message: "Password reset session is missing or expired."
            });
        }

        const { password } = req.body;

        const passwordHash = await bcrypt.hash(password, 10);

        await db.transaction(async tx => {
        const [current] = await tx.select().from(usersTable).where(eq(usersTable.id, resetSession.userId)).for('update');
        if (!current || current.auth_version !== resetSession.version) throw Object.assign(new Error('Password reset session is missing or expired.'), { status: 400 });
        await tx
            .update(usersTable)
            .set({
                password_hash: passwordHash,
                auth_version: sql`${usersTable.auth_version} + 1`,
                updated_at: new Date()
            })
            .where(eq(usersTable.id, resetSession.userId));
        await tx.delete(refreshTokens).where(eq(refreshTokens.userId, resetSession.userId));
        });

        res.clearCookie("passwordResetToken");

        return res.status(200).json({
            success: true,
            message: "Password reset successfully."
        });
    } catch (error) {
        next(error);
    }
}





const authCookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax"
};

function clearAuthCookies(res) {
    res.clearCookie("accessToken", authCookieOptions);
    res.clearCookie("refreshToken", authCookieOptions);
}

export async function logoutController(req, res, next) {
    try {
        const refreshToken = req.cookies.refreshToken;

        if (refreshToken) {
            await revokeRefreshToken(refreshToken);
        }

        clearAuthCookies(res);

        return res.status(200).json({
            success: true,
            message: "Logged out from this device."
        });
    } catch (error) {
        next(error);
    }
}

export async function logoutAllController(req, res, next) {
    try {
        await db.transaction(async tx => {
            await tx.update(usersTable).set({ auth_version: sql`${usersTable.auth_version} + 1` }).where(eq(usersTable.id, req.user.id));
            await tx.delete(refreshTokens).where(eq(refreshTokens.userId, req.user.id));
        });

        clearAuthCookies(res);

        return res.status(200).json({
            success: true,
            message: "Logged out from all devices."
        });
    } catch (error) {
        next(error);
    }
}
