document.addEventListener('DOMContentLoaded', () => {
    const verifyForm = document.getElementById('verifyForm');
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

        const email = localStorage.getItem('signupEmail');
        if (!email) {
            await PortalUI.alert('No signup email found.');
            return;
        }

        try {
            await authApi.resendOtp(email);
            await PortalUI.alert('A new verification code has been sent to your email.');

            // Reset timer
            timeLeft = 60;
            resendLink.style.display = 'none';
            timerText.style.display = 'inline';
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
                window.location.href = 'signup.html';
                return;
            }

            if (otp.length === 6) {
                try {
                    const response = await authApi.verifyEmail(email, otp);

                    if (response.success) {
                        await PortalUI.alert('Email verified successfully! You can now log in.');
                        localStorage.removeItem('signupEmail');
                        window.location.href = 'login.html';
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
