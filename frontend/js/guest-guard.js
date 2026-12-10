(() => {
    const card = document.querySelector('.login-card');
    const form = card.querySelector('form');
    const accountLink = card.querySelector('.login-footer a');
    accountLink.setAttribute('href', authPageWithJob(accountLink.getAttribute('href')));
    const connectionError = document.createElement('p');
    connectionError.setAttribute('role', 'alert');
    connectionError.textContent = 'Unable to connect to the portal. Please reload to try again.';

    async function checkSession() {
        card.hidden = true;
        try {
            await window.portalConfigReady;
            const user = await getSessionUser().catch(error => {
                if (error.status === 401) return null;
                throw error;
            });
            if (user) {
                location.replace(destinationAfterAuth(user.role));
                return;
            }
            connectionError.replaceWith(form);
        } catch {
            form.replaceWith(connectionError);
        }
        card.hidden = false;
    }

    document.addEventListener('DOMContentLoaded', checkSession);
    window.addEventListener('pageshow', event => {
        if (event.persisted) void checkSession();
    });
})();
