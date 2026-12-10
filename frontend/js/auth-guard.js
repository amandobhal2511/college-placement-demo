window.sessionReady = (async () => {
    try {
        await window.portalConfigReady;
        const user = await getSessionUser();
        if (user.role !== (document.body.dataset.role || 'user')) {
            location.replace(dashboardForRole(user.role));
            return null;
        }
        return user;
    } catch (error) {
        if (error.status === 401) {
            const jobId = location.pathname.endsWith('/job.html') ? requestedJobId('id') : null;
            location.replace(authPageWithJob('login.html', jobId));
            return null;
        }
        throw error;
    }
})();
window.sessionReady.catch(() => {});
