document.addEventListener('DOMContentLoaded', async () => {
    const form = document.getElementById('loginForm');
    form.hidden = true; form.style.display = 'none';
    try {
        const config = await window.portalConfigReady;
        if (config.demo) {
            document.querySelector('.login-header h1').textContent = 'Explore the placement portal';
            document.querySelector('.login-header p').textContent = 'Try both roles in your own private demo.';
            document.querySelector('.login-footer').hidden = true;
            const entrance = document.createElement('section'); entrance.className = 'demo-entrance';
            entrance.innerHTML = '<h2>Choose a role</h2><button class="login-submit" data-demo-role="student">Explore as student</button><p>Discover jobs, try a sample application and track decisions.</p><button class="login-submit" data-demo-role="teacher">Explore as teacher</button><p>Create opportunities, review the sample applicant and schedule an interview.</p><p role="status" id="demoLoginStatus"></p>';
            form.after(entrance);
            entrance.querySelectorAll('[data-demo-role]').forEach(button => button.addEventListener('click', async () => {
                entrance.querySelectorAll('button').forEach(b => { if (b !== button) b.disabled = true; });
                const status = entrance.querySelector('[role=status]'); status.textContent = 'Preparing your demo...';
                try {
                    const { user } = await PortalUI.busy(button, () => post('/auth/demo', { role: button.dataset.demoRole }));
                    location.href = user.role === 'admin' ? 'admin-dashboard.html' : 'dashboard.html';
                } catch (error) { status.textContent = error.message; entrance.querySelectorAll('button').forEach(b => b.disabled = false); }
            }));
            return;
        }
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
