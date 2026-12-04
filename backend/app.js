import express from 'express';
import { maxResumeBytes } from './middlewares/resumeUpload.js';
import authRouter from './routes/authRoutes.js';
import cors from "cors";
import { errorHandler } from './middlewares/error.middleware.js';
import cookieParser from 'cookie-parser';
import portalRouter from './routes/portalRoutes.js';
import { fileURLToPath } from 'node:url';
import { requestEmailDelivery, scheduledMaintenance } from './services/serverlessTasks.js';
import { redisRequestConnection } from './utils/redis.js';

const app = express();
const trustedOrigins = process.env.FRONTEND_URL ? [new URL(process.env.FRONTEND_URL).origin] : ['http://localhost:5500', 'http://127.0.0.1:5500'];
app.disable('x-powered-by');
// Trust forwarded client addresses only for an explicitly configured proxy chain.
const proxyHops = Number(process.env.TRUST_PROXY_HOPS || 0);
if (!Number.isInteger(proxyHops) || proxyHops < 0 || proxyHops > 5) throw new Error('TRUST_PROXY_HOPS must be an integer from 0 to 5.');
if (proxyHops) app.set('trust proxy', proxyHops);
if (process.env.NODE_ENV === 'production') {
    app.use((req, res, next) => {
        res.set('Strict-Transport-Security', 'max-age=31536000');
        res.set('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'");
        next();
    });
}
app.use((req, res, next) => { res.set('X-Content-Type-Options', 'nosniff'); res.set('Referrer-Policy', 'strict-origin-when-cross-origin'); if (req.path.startsWith('/api') || req.path.startsWith('/auth')) res.set('Cache-Control', 'no-store'); next(); });

app.use(cors({
    origin: trustedOrigins,
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"]
}));

app.use(cookieParser());

app.use(express.json({ limit: process.env.DEMO_MODE === 'true' ? '32kb' : '100kb', inflate: false }));

// Cookie-authenticated mutations must originate from the trusted frontend.
app.use((req, res, next) => {
    const origin = req.get('origin');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && ((origin && !trustedOrigins.includes(origin)) || req.get('sec-fetch-site') === 'cross-site')) {
        return res.status(403).json({ success: false, message: 'Untrusted request origin.' });
    }
    next();
});

app.get('/public/config', (_req, res) => { res.set('Cache-Control', 'no-store'); res.json({ demo: process.env.DEMO_MODE === 'true', simulateResumeStorage: process.env.SIMULATE_RESUME_STORAGE === 'true', maxResumeBytes }); });
app.get('/health', (_req, res) => res.json({ success: true }));
app.use(redisRequestConnection);
app.get('/internal/maintenance', scheduledMaintenance);
app.use(requestEmailDelivery);
app.use(authRouter);
app.use('/api', portalRouter);
if (process.env.NODE_ENV === 'production') {
    app.use(express.static(fileURLToPath(new URL('../frontend/', import.meta.url)), { index: false }));
    app.get('/', (req, res) => res.redirect('/pages/login.html'));
}

app.use(errorHandler);

export default app;
