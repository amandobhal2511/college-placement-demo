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
        // Finish the rejected response before a refresh or navigation replaces it.
        await response.text();
        if (!refreshRequest) refreshRequest = refreshAccess().finally(() => { refreshRequest = null; });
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
function refreshAccess() {
    const rotate = () => apiRequest('/auth/refresh', { method: 'POST' }, false);
    const locks = navigator.locks;
    if (!locks) return rotate();
    const lockName = 'placement-session-refresh';
    return locks.request(lockName, { ifAvailable: true }, lock => {
        if (lock) return rotate();
        // Another tab may have updated the shared cookies while this request waited.
        return locks.request(lockName, async () => {
            try { await apiRequest('/api/me', {}, false); }
            catch (error) {
                if (error.status !== 401) throw error;
                await rotate();
            }
        });
    });
}
async function getSessionUser() { return (await apiRequest('/api/me')).user; }
function dashboardForRole(role) { return role === 'admin' ? 'admin-dashboard.html' : 'dashboard.html'; }
function requestedJobId(parameter = 'job') {
    const values = new URLSearchParams(location.search).getAll(parameter);
    return values.length === 1 && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(values[0]) ? values[0] : null;
}
function jobPageUrl(jobId) {
    const url = new URL('job.html', location.href);
    url.searchParams.set('id', jobId);
    return url;
}
function authPageWithJob(page, jobId = requestedJobId()) {
    return jobId ? page + '?job=' + jobId : page;
}
function destinationAfterAuth(role) {
    const jobId = requestedJobId();
    return role === 'user' && jobId ? jobPageUrl(jobId).href : dashboardForRole(role);
}
const post = (endpoint, body) => apiRequest(endpoint, { method: 'POST', ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
window.portalConfigReady = apiRequest('/public/config', {}, false).then(config => {
    window.portalConfig = config;
    return config;
});
window.portalConfigReady.catch(() => {});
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
