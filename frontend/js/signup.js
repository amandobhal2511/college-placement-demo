document.addEventListener('DOMContentLoaded', () => {
    const signupForm = document.getElementById('signupForm');
    const passwordToggles = document.querySelectorAll('.password-toggle');
    const passwordError = document.getElementById('passwordError');

    // Password Visibility Toggles
    passwordToggles.forEach(button => {
        button.addEventListener('click', () => {
            const targetId = button.getAttribute('data-target');
            const input = document.getElementById(targetId);
            const toggleText = button.querySelector('.toggle-text');

            if (input) {
                const type = input.getAttribute('type') === 'password' ? 'text' : 'password';
                input.setAttribute('type', type);
                toggleText.textContent = type === 'password' ? 'Show' : 'Hide';
            }
        });
    });

    // Form Submission
    if (signupForm) {
        signupForm.addEventListener('submit', async (e) => {
            e.preventDefault();

            const password = document.getElementById('password').value;
            const confirmPassword = document.getElementById('confirmPassword').value;

            // Client-side Password Match Validation
            if (password !== confirmPassword) {
                passwordError.style.display = 'block';
                document.getElementById('confirmPassword').focus();
                return;
            }

            passwordError.style.display = 'none';

            // Client-side validation is for UX only
            const fullName = document.getElementById('fullName').value;
            const email = document.getElementById('email').value;

            if (fullName && email && password) {
                try {
                    const response = await authApi.signup({
                        name: fullName,
                        email,
                        password
                    });

                    if (response.success) {
                        await PortalUI.alert(response.email_sent === false ? 'Your account was created, but the verification email could not be sent. On the next screen, use Resend code to try again.' : 'Registration successful! Please verify your email.');
                        // Store email in localStorage for the verification page
                        localStorage.setItem('signupEmail', email);
                        window.location.href = authPageWithJob('verify-email.html');
                    }
                } catch (error) {
                    await PortalUI.alert(error.message);
                }
            }
        });
    }
});
