window.sessionReady = (async () => {
    try {
        await window.portalConfigReady;
        const { user } = await apiRequest('/api/me');
        if (user.role !== (document.body.dataset.role || 'user')) {
            location.replace(user.role === 'admin' ? 'admin-dashboard.html' : 'dashboard.html');
            return null;
        }
        return user;
    } catch (error) {
        if (error.status === 401) { location.replace('login.html'); return null; }
        throw error;
    }
})();
window.sessionReady.catch(() => {});
