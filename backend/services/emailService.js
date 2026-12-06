import { sendPortalMail } from './mailTransport.js';
export const sendVerificationEmail = (email, otp) => sendPortalMail({ to: email, subject: 'Verify your Doon University email', text: `Your verification code is ${otp}. This code expires in 5 minutes. Do not share it with anyone.` });
export const sendPasswordResetEmail = (email, otp) => sendPortalMail({ to: email, subject: 'Reset your placement portal password', text: `Your password reset code is ${otp}. This code expires in 5 minutes. If you did not request this, ignore this email.` });
