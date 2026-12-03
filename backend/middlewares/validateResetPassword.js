export function validateResetPassword(req, res, next) {

    const { password, confirmPassword } = req.body || {};

    if (typeof password !== 'string' || typeof confirmPassword !== 'string' || !password || !confirmPassword) {
        return res.status(400).json({
            message: "Password and confirm password are required"
        });
    }

    if (password.length < 8 || Buffer.byteLength(password) > 72) {
        return res.status(400).json({
            message: "Password must be at least 8 characters and no more than 72 bytes."
        });
    }

    if (password !== confirmPassword) {
        return res.status(400).json({
            message: "Passwords do not match"
        });
    }

    next();
}
