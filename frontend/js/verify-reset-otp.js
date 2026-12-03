document.addEventListener('DOMContentLoaded', () => {
    const verifyResetOtpForm = document.getElementById('verifyResetOtpForm');
    const otpFields = document.querySelectorAll('.otp-field');
    const timerText = document.getElementById('timerText');
    const resendLink = document.getElementById('resendLink');

    // 1. OTP Input Behavior (Auto-focus and Backspace)
    otpFields.forEach((field, index) => {
        field.addEventListener('input', (e) => {
            if (e.target.value.length === 1 && index < otpFields.length - 1) {
                otpFields[index + 1].focus();
            }
        });

        field.addEventListener('keydown', (e) => {
            if (e.key === 'Backspace' && e.target.value === '' && index > 0) {
                otpFields[index - 1].focus();
            }
        });
    });

    // 2. Resend Code Countdown Timer
    let timeLeft = 60;
    const timerInterval = setInterval(() => {
        timeLeft--;
        if (timeLeft <= 0) {
            timerText.style.display = 'none';
            resendLink.style.display = 'inline';
        } else {
            const seconds = timeLeft < 10 ? `0${timeLeft}` : timeLeft;
            timerText.textContent = `Resend code in 00:${seconds}`;
        }
    }, 1000);

    resendLink.addEventListener('click', async (e) => {
        e.preventDefault();
        try { await authApi.forgotPassword(localStorage.getItem('resetEmail')); await PortalUI.alert('If this account exists, a new reset code has been sent.'); } catch (error) { await PortalUI.alert(error.message); return; }

        // Reset timer
        timeLeft = 60;
        resendLink.style.display = 'none';
        timerText.style.display = 'inline';
    });

    // 3. Form Submission
    if (verifyResetOtpForm) {
        verifyResetOtpForm.addEventListener('submit', async (e) => {
            e.preventDefault();

            const otp = Array.from(otpFields).map(f => f.value).join('');
            const email = localStorage.getItem('resetEmail');

            if (!email) {
                await PortalUI.alert('No reset request email found. Please request a password reset first.');
                window.location.href = 'forgot-password.html';
                return;
            }

            if (otp.length === 6) {
                try {
                    const response = await authApi.verifyResetOtp(email, otp);

                    if (response.success) {
                        await PortalUI.alert('OTP verified! Redirecting to reset password page...');
                        // Store email for the final reset step
                        localStorage.setItem('verifiedResetEmail', email);
                        window.location.href = 'reset-password.html';
                    }
                } catch (error) {
                    await PortalUI.alert(error.message);
                }
            } else {
                await PortalUI.alert('Please enter the complete 6-digit code.');
            }
        });
    }
});
