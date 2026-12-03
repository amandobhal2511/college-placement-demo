document.addEventListener('DOMContentLoaded', () => {
    const resetForm = document.getElementById('resetPasswordForm');
    const statusMessage = document.getElementById('statusMessage');
    const resetContent = document.getElementById('resetContent');
    const successState = document.getElementById('successState');
    const passwordToggles = document.querySelectorAll('.password-toggle');

    // 1. Password Visibility Toggles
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

    // 2. Form Submission & Validation
    if (resetForm) {
        resetForm.addEventListener('submit', async (e) => {
            e.preventDefault();

            const newPassword = document.getElementById('newPassword').value;
            const confirmPassword = document.getElementById('confirmPassword').value;
            const email = localStorage.getItem('verifiedResetEmail');

            if (!email) {
                await PortalUI.alert('Your session has expired or you have not verified your OTP. Please start the process again.');
                window.location.href = 'forgot-password.html';
                return;
            }

            // Client-side Match Validation
            if (newPassword !== confirmPassword) {
                showStatus('error', 'Passwords do not match');
                document.getElementById('confirmPassword').focus();
                return;
            }

            try {
                // MUST send both password and confirmPassword to pass validateResetPassword middleware
                const response = await authApi.resetPassword({
                    password: newPassword,
                    confirmPassword: confirmPassword
                });

                if (response.success) {
                    transitionToSuccess();
                    localStorage.removeItem('verifiedResetEmail');
                    localStorage.removeItem('passwordResetToken');
                }
            } catch (error) {
                showStatus('error', error.message);
            }
        });
    }

    function transitionToSuccess() {
        resetContent.style.display = 'none';
        successState.style.display = 'block';
    }

    function showStatus(type, message) {
        if (!statusMessage) return;

        statusMessage.textContent = message;
        statusMessage.className = `status-message ${type}`;
        statusMessage.style.display = 'block';

        if (type === 'error') {
            setTimeout(() => {
                statusMessage.style.display = 'none';
            }, 5000);
        }
    }
});
