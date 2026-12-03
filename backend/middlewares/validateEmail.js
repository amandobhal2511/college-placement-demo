import { validEmail } from '../utils/email.js';

export function validateEmail(req, res, next) {
  if (!validEmail(req.body?.email)) return res.status(400).json({ success: false, message: 'Enter a valid email address.' });
  req.body.email = req.body.email.trim().toLowerCase();
  next();
}

export function validateOtp(req, res, next) {
  if (typeof req.body?.otp !== 'string' || !/^\d{6}$/.test(req.body.otp)) return res.status(400).json({ success: false, message: 'Enter the six-digit code from your email.' });
  next();
}
