document.addEventListener('DOMContentLoaded', () => {
    const forgotPasswordForm = document.getElementById('forgotPasswordForm');
    const statusMessage = document.getElementById('statusMessage');

    if (forgotPasswordForm) {
        forgotPasswordForm.addEventListener('submit', async (e) => {
            e.preventDefault();

            const email = document.getElementById('email').value;

            if (email) {
                try {
                    await authApi.forgotPassword(email);

                    // Security-First Response:
                    // Even if the backend errors out because user doesn't exist,
                    // we usually show a generic success message to prevent email enumeration.
                    showStatus('success', "If an account exists with this email, password reset instructions have been sent.");

                    // Store email for the verification step
                    localStorage.setItem('resetEmail', email);

                    forgotPasswordForm.reset();

                    // Redirect to the OTP verification page after a short delay so user can see the success message
                    setTimeout(() => {
                        window.location.href = 'verify-reset-otp.html';
                    }, 3000);
                } catch (error) {
                    // If the backend explicitly requires showing an error, handle it here.
                    // Otherwise, keep the generic success message for security.
                    showStatus('error', error.message || "An error occurred. Please try again later.");
                }
            }
        });
    }

    function showStatus(type, message) {
        if (!statusMessage) return;

        statusMessage.textContent = message;
        statusMessage.className = `status-message ${type}`;
        statusMessage.style.display = 'block';

        // Auto-hide error messages after a while, but keep success visible
        // or hide it after 10 seconds.
        if (type === 'error') {
            setTimeout(() => {
                statusMessage.style.display = 'none';
            }, 5000);
        } else {
            setTimeout(() => {
                statusMessage.style.display = 'none';
            }, 10000);
        }
    }
});
