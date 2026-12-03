import { validEmail } from '../utils/email.js';
export function validateSignup(req, res, next) {
    if (req.body?.role && req.body.role !== 'user') {
        return res.status(400).json({ success: false, message: 'Public signup only creates student accounts.' });
    }
    const { name, email, password } = req.body || {};
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 150 || typeof email !== 'string' || typeof password !== 'string') return res.status(400).json({ success: false, message: 'Enter your name, email and password.' });
    if (!validEmail(email)) return res.status(400).json({ success: false, message: 'Enter a valid email address.' });
    req.body.email = email.trim().toLowerCase();
    req.body.name = name.trim();
    if (Buffer.byteLength(password) > 72) return res.status(400).json({ success: false, message: 'Password must be no more than 72 bytes.' });

    if (!name || !email || !password) {
        return res.status(400).json({
            message: "All fields are required"
        });
    }

    if (password.length < 8) {
        return res.status(400).json({
            message: "Password must be at least 8 characters"
        });
    }

    next();
}
