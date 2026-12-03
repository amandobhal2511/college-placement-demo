import { validEmail } from '../utils/email.js';
export function validateLogin(req, res, next) {
    const { email, password } = req.body || {};

    if (!validEmail(email) || typeof password !== 'string' || !password || Buffer.byteLength(password) > 72) {
        return res.status(400).json({
            message: "Enter a valid email address and password."
        });
    }

    req.body.email = email.trim().toLowerCase();

    if (password.length < 8) {
        return res.status(400).json({
            message: "Invalid Email or Password"
        });
    }

    next();
}
