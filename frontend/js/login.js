document.addEventListener('DOMContentLoaded', async () => {
    const form = document.getElementById('loginForm');
    form.hidden = true; form.style.display = 'none';
    try {
        await window.portalConfigReady;
        form.hidden = false; form.style.display = '';
    } catch { const error = document.createElement('p'); error.setAttribute('role', 'alert'); error.textContent = 'Unable to connect to the portal. Please reload to try again.'; form.after(error); return; }
    const password = document.getElementById('password');
    document.getElementById('togglePassword')?.addEventListener('click', event => {
        password.type = password.type === 'password' ? 'text' : 'password';
        event.currentTarget.querySelector('.toggle-text').textContent = password.type === 'password' ? 'Show' : 'Hide';
    });
    const message = document.createElement('p');
    message.setAttribute('role', 'status');
    form.append(message);
    form.addEventListener('submit', async event => {
        event.preventDefault();
        const button = form.querySelector('[type=submit]');
        button.disabled = true;
        message.textContent = 'Signing in…';
        try {
            const { user } = await authApi.login({ email: document.getElementById('email').value, password: password.value });
            location.href = user.role === 'admin' ? 'admin-dashboard.html' : 'dashboard.html';
        } catch (error) { message.textContent = error.message; }
        finally { button.disabled = false; }
    });
});
