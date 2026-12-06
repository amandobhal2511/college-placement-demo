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
