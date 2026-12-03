import express from 'express';
import portal from './backend/app.js';
import { validateProduction } from './backend/services/universityPolicy.js';

// Vercel's Express entry point: no listener, timers, SMTP worker or disk uploads.
validateProduction();
const app = express();
app.disable('x-powered-by');
app.use(portal);
export default app;
