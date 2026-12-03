import { validateEmail, validateOtp } from '../middlewares/validateEmail.js';
import express from 'express';
import { signupController, verifyEmailController, resendVerificationOtpController, loginController , refreshTokenController , forgotPasswordController , verifyPasswordResetOtpController , resetPasswordController , logoutController, logoutAllController } from '../controllers/authControllers.js';
import { userAlreadyExisting, authenticateUser, authorizeRole } from '../middlewares/authMiddleware.js';
import { validateSignup } from '../middlewares/validateSignup.js'
import { verifyUserExists } from '../middlewares/verifyUserExists.js';
import { resendOtpRateLimiter , verifyOtpRateLimiter , signupRateLimiter , loginRateLimiter , forgotPasswordRateLimiter , verifyResetOtpRateLimiter } from '../middlewares/rateLimiter.js';
import { validateLogin } from '../middlewares/validateLogin.js';
import { verify } from 'node:crypto';
import { validateResetPassword } from '../middlewares/validateResetPassword.js';
import { loginIpRateLimiter, authIpRateLimiter, refreshRateLimiter, resetRateLimiter, demoEntryRateLimiter } from '../middlewares/rateLimiter.js';
import { enterDemo, isDemo } from '../services/demoService.js';

const authRouter = express.Router();
authRouter.post('/auth/demo', demoEntryRateLimiter, enterDemo);
authRouter.use('/auth', (req, res, next) => {
    if (isDemo() && !['/refresh', '/logout', '/logout-all', '/test', '/admin-test'].includes(req.path)) return res.status(403).json({ success: false, message: 'This is a portfolio demo. Use the student or teacher demo; registration and real email are disabled.' });
    next();
});
authRouter.use(['/auth/signup', '/auth/verify-email', '/auth/resendOTP', '/auth/forgot-password', '/auth/verify-reset-otp'], authIpRateLimiter);

authRouter.post('/auth/signup' , validateSignup , signupRateLimiter , userAlreadyExisting , signupController );
authRouter.post('/auth/verify-email' , validateEmail, validateOtp, verifyUserExists , verifyOtpRateLimiter , verifyEmailController );
authRouter.post('/auth/resendOTP' , validateEmail, verifyUserExists , resendOtpRateLimiter , resendVerificationOtpController );
authRouter.post("/auth/login", validateLogin , loginIpRateLimiter, loginRateLimiter , loginController );
authRouter.post("/auth/refresh", refreshRateLimiter, refreshTokenController);
authRouter.post("/auth/forgot-password", validateEmail, forgotPasswordRateLimiter , forgotPasswordController);
authRouter.post("/auth/verify-reset-otp", validateEmail, validateOtp, verifyResetOtpRateLimiter , verifyPasswordResetOtpController)
authRouter.post("/auth/reset-password", resetRateLimiter, validateResetPassword , resetPasswordController);
authRouter.post("/auth/logout", authenticateUser, logoutController);
authRouter.post("/auth/logout-all", authenticateUser, logoutAllController);




// Test Routes
authRouter.get(
    "/auth/test",
    authenticateUser,(req, res) => {
        return res.status(200).json({
            success: true,
            message: "You are authenticated.",
            user: req.user
        });
    }
);
authRouter.get(
    "/auth/admin-test",
    authenticateUser,
    authorizeRole("admin"),
    (req, res) => {
        res.status(200).json({
            success: true,
            message: "Admin access granted.",
            user: req.user
        });
    }
);

export default authRouter;
