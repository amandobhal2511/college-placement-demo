import nodemailer from 'nodemailer';
import 'dotenv/config';
import { reserveMail } from './mailBudget.js';

export const escapeMail = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export function createMailTransport() {
  if (process.env.DEMO_MODE === 'true') throw new Error('Email delivery is disabled in demo mode.');
  if (process.env.EMAIL_TEST_CAPTURE === 'true' && process.env.NODE_ENV !== 'production') return nodemailer.createTransport({ jsonTransport: true });
  return nodemailer.createTransport({ ...(process.env.SMTP_HOST ? { host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587), secure: process.env.SMTP_SECURE === 'true' } : { service: 'gmail' }), auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }, connectionTimeout: 15000, socketTimeout: 30000 });
}
export async function sendPortalMail({ to, subject, text, link, messageId }) {
  if (process.env.DEMO_MODE === 'true') throw new Error('Email delivery is disabled in demo mode.');
  await reserveMail();
  const name = (process.env.UNIVERSITY_NAME || 'Doon University') + ' Placement Portal';
  const base = process.env.FRONTEND_URL || 'http://localhost:5500';
  const href = link ? new URL('/pages/' + link, base).href : null;
  const transport = createMailTransport();
  let timer;
  try { return await Promise.race([transport.sendMail({ from: { name, address: process.env.SMTP_FROM || process.env.SMTP_USER || 'portal@example.test' }, to, subject, messageId,
    text: text + (href ? '\n\nView in portal: ' + href : ''),
    html: `<div style="font-family:Arial,sans-serif;background:#f2f7f7;padding:28px"><div style="max-width:560px;margin:auto;background:white;border-radius:12px;padding:32px;border:1px solid #dfe8ee"><h2 style="color:#0f766e">${escapeMail(name)}</h2><h3>${escapeMail(subject)}</h3><p style="white-space:pre-line;line-height:1.7">${escapeMail(text)}</p>${href ? `<a style="display:inline-block;background:#0f766e;color:white;padding:12px 20px;border-radius:8px;text-decoration:none" href="${escapeMail(href)}">View in portal</a>` : ''}<p style="font-size:12px;color:#667">This message relates to your university placement account.</p></div></div>` }), new Promise((_, reject) => { timer = setTimeout(() => { transport.close(); reject(Object.assign(new Error('Email service timed out. Please try again.'), { code: 'SMTP_TIMEOUT', status: 503 })); }, 12000); })]); }
  finally { clearTimeout(timer); transport.close(); }
}
