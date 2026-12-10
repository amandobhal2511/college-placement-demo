document.addEventListener('DOMContentLoaded', () => {
    const verifyForm = document.getElementById('verifyForm');
    const otpFields = document.querySelectorAll('.otp-field');
    const timerText = document.getElementById('timerText');
    const resendLink = document.getElementById('resendLink');
    for (const link of document.querySelectorAll('.login-footer a')) link.setAttribute('href', authPageWithJob('login.html'));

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
    let timerInterval;
    function startResendCountdown() {
        clearInterval(timerInterval);
        let timeLeft = 60;
        timerText.textContent = 'Resend code in 01:00';
        timerText.style.display = 'inline';
        resendLink.style.display = 'none';
        timerInterval = setInterval(() => {
            timeLeft--;
            if (timeLeft <= 0) {
                clearInterval(timerInterval);
                timerText.style.display = 'none';
                resendLink.style.display = 'inline';
            } else {
                timerText.textContent = 'Resend code in 00:' + String(timeLeft).padStart(2, '0');
            }
        }, 1000);
    }
    startResendCountdown();

    resendLink.addEventListener('click', async (e) => {
        e.preventDefault();

        const email = localStorage.getItem('signupEmail');
        if (!email) {
            await PortalUI.alert('No signup email found.');
            return;
        }

        try {
            await authApi.resendOtp(email);
            await PortalUI.alert('A new verification code has been sent to your email.');

            startResendCountdown();
        } catch (error) {
            await PortalUI.alert(error.message);
        }
    });

    // 3. Form Submission
    if (verifyForm) {
        verifyForm.addEventListener('submit', async (e) => {
            e.preventDefault();

            const otp = Array.from(otpFields).map(f => f.value).join('');
            const email = localStorage.getItem('signupEmail');

            if (!email) {
                await PortalUI.alert('No signup email found. Please sign up again.');
                window.location.href = authPageWithJob('signup.html');
                return;
            }

            if (otp.length === 6) {
                try {
                    const response = await authApi.verifyEmail(email, otp);

                    if (response.success) {
                        await PortalUI.alert('Email verified successfully! You can now log in.');
                        localStorage.removeItem('signupEmail');
                        window.location.href = authPageWithJob('login.html');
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
