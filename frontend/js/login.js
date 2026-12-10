document.addEventListener('DOMContentLoaded', async () => {
    const form = document.getElementById('loginForm');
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
            location.href = destinationAfterAuth(user.role);
        } catch (error) { message.textContent = error.message; }
        finally { button.disabled = false; }
    });
});
