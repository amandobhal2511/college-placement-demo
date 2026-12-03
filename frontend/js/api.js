const API_BASE_URL = ['localhost', '127.0.0.1'].includes(location.hostname) && location.port === '5500' ? `${location.protocol}//${location.hostname}:8000` : location.origin;
let refreshRequest;
for (const key of ['accessToken', 'passwordResetToken', 'user']) localStorage.removeItem(key);
async function apiResponse(endpoint, options = {}, retry = true) {
    const stop = window.PortalUI?.start() || (() => {});
    let response;
    try { response = await fetch(API_BASE_URL + endpoint, {
        ...options, credentials: 'include',
        headers: { ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }), ...options.headers }
    }); } finally { stop(); }
    if (response.status === 401 && retry && !['/auth/login', '/auth/refresh'].includes(endpoint)) {
        if (!refreshRequest) refreshRequest = apiRequest('/auth/refresh', { method: 'POST' }, false).finally(() => { refreshRequest = null; });
        await refreshRequest;
        return apiResponse(endpoint, options, false);
    }
    if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw Object.assign(new Error(data.message || data.error || `Request failed (${response.status}).`), { status: response.status });
    }
    return response;
}
async function apiRequest(endpoint, options = {}, retry = true) { return (await apiResponse(endpoint, options, retry)).json(); }
const post = (endpoint, body) => apiRequest(endpoint, { method: 'POST', ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
window.portalConfigReady = apiRequest('/public/config', {}, false).then(config => {
    window.portalConfig = config;
    if (config.demo) {
        document.documentElement.dataset.demo = 'true';
        const stylesheet = document.createElement('link'); stylesheet.rel = 'stylesheet'; stylesheet.href = '/css/demo.css';
        if (location.pathname.includes('/frontend/')) stylesheet.href = '../css/demo.css';
        document.head.append(stylesheet);
        const mount = () => {
            const banner = document.createElement('aside'); banner.className = 'demo-banner'; banner.setAttribute('aria-label', 'Portfolio demo');
            banner.innerHTML = '<div><strong>Portfolio demo</strong><p>Fictional data only. No real recruitment, resume uploads or emails. Your private demo expires in 24 hours; please do not enter personal information.</p></div><div class="demo-actions"><a href="login.html">Switch role</a><button type="button" id="resetDemo">Reset my demo</button></div>';
            (document.querySelector('.main-inner') || document.querySelector('.login-card') || document.body).prepend(banner);
            banner.querySelector('#resetDemo').onclick = async event => {
                const button = event.currentTarget;
                const confirmed = await window.PortalUI?.confirm({ title: 'Reset your demo?', message: 'This removes only your demo jobs, applications and changes, then restores the sample data. Other visitors are unaffected.', confirmText: 'Reset demo', danger: true });
                if (!confirmed) return;
                button.disabled = true;
                try { await post('/auth/demo', { role: document.body.dataset.role === 'admin' ? 'teacher' : 'student', reset: true }); location.href = document.body.dataset.role === 'admin' ? 'admin-dashboard.html' : 'dashboard.html'; }
                catch (error) { banner.querySelector('p').textContent = error.message; button.disabled = false; }
            };
            if (/\/(signup|forgot-password|verify-email|verify-reset-otp|reset-password)\.html$/.test(location.pathname)) location.replace('login.html');
        };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true }); else mount();
    }
    return config;
});
window.portalConfigReady.catch(() => {});
window.emailOutcome = (normalText, demoText = 'Saved in this demo. No email was sent.') => window.portalConfig?.demo ? demoText : normalText;
window.authApi = {
    signup: body => post('/auth/signup', body),
    verifyEmail: (email, otp) => post('/auth/verify-email', { email, otp }),
    resendOtp: email => post('/auth/resendOTP', { email }),
    login: body => post('/auth/login', body),
    forgotPassword: email => post('/auth/forgot-password', { email }),
    verifyResetOtp: (email, otp) => post('/auth/verify-reset-otp', { email, otp }),
    resetPassword: body => post('/auth/reset-password', body),
    refreshToken: () => post('/auth/refresh'),
    logout: () => post('/auth/logout'),
    logoutAll: () => post('/auth/logout-all')
};
