        /* Mobile nav toggle for landing page */
        (function() {
            const btn = document.getElementById('mobileNavToggle');
            const nav = document.getElementById('navLinks');
            if (!btn || !nav) return;

            btn.addEventListener('click', function() {
                const isOpen = nav.classList.toggle('nav-open');
                btn.setAttribute('aria-expanded', String(isOpen));
            });

            /* Close on link click */
            nav.querySelectorAll('.nav-link, .nav-login').forEach(function(link) {
                link.addEventListener('click', function() {
                    nav.classList.remove('nav-open');
                    btn.setAttribute('aria-expanded', 'false');
                });
            });

            /* Close on outside click */
            document.addEventListener('click', function(e) {
                if (!nav.contains(e.target) && !btn.contains(e.target)) {
                    nav.classList.remove('nav-open');
                    btn.setAttribute('aria-expanded', 'false');
                }
            });
        })();

window.portalConfigReady?.then(config => {
    if (!config.demo) return;
    document.title = 'Placement Portal | Portfolio Demo';
    document.querySelector('.hero-eyebrow').textContent = 'INTERACTIVE PORTFOLIO DEMO';
    document.querySelector('.pilot-note').textContent = 'No signup required. Fictional sample data and a sample PDF; no real emails or uploads.';
    document.querySelectorAll('a[href="signup.html"], a[href="forgot-password.html"]').forEach(link => { link.href = 'login.html'; link.textContent = 'Explore demo'; });
    const steps = document.querySelectorAll('.landing-steps article p');
    steps[0].textContent = 'Enter as a student to explore a ready-made fictional academic profile.';
    steps[1].textContent = 'Browse opportunities, check eligibility and submit the provided sample resume.';
    steps[2].textContent = 'Switch to teacher to review your application, schedule interviews and update its status. No emails are sent.';
    document.querySelector('.landing-office p').textContent = 'Try job posting and applicant review in your own isolated workspace. Your changes expire after 24 hours. This is not an official university recruitment service.';
}).catch(() => {});
