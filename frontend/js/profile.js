portalPage(async user => {
    const { profile, completion } = await apiRequest('/api/profile');
    const p = profile || {};
    $('#profileIdentity').textContent = `${user.name} · ${user.email}`;
    const form = $('#profileForm');
    form.innerHTML = '<div id="academicFields" class="portal-academics"></div><div class="portal-form-grid">' + field('student_roll_no', 'Student Roll No. (required)', 'text', p.student_roll_no, true, 'maxlength="100"') + field('student_id', 'Student ID (required)', 'text', p.student_id, true, 'maxlength="100"') + field('graduation_year', 'Graduation year (required)', 'number', p.graduation_year, true, `min="1950" max="${new Date().getFullYear() + 15}"`) + field('github_url', 'GitHub URL (optional)', 'url', p.github_url, false, 'maxlength="500" placeholder="https://github.com/your-username"') + field('phone', 'Phone (optional)', 'tel', p.phone, false, 'maxlength="20"') + field('linkedin_url', 'LinkedIn URL (optional)', 'url', p.linkedin_url, false, 'maxlength="500"') + field('portfolio_url', 'Portfolio URL (optional)', 'url', p.portfolio_url, false, 'maxlength="500"') + '</div><div><button class="portal-button" type="submit">Save profile</button></div>';
    if (!completion.complete) message('Complete these fields before applying: ' + completion.missingLabels.join(', ') + '. Your existing applications are still available.');
    form.querySelector('[type=submit]').parentElement.insertAdjacentHTML('beforebegin', `<fieldset class="portal-criterion"><legend>Email preferences</legend><label class="portal-checkbox"><input type="checkbox" name="job_email_opt_in" ${p.job_email_opt_in !== false ? 'checked' : ''}>Email me new eligible opportunities</label><p class="portal-meta">You can apply whether this is on or off. Application receipts, decisions and interview updates are always sent to your verified email. Signing out does not stop emails.</p></fieldset>`);
    const returnJob = new URLSearchParams(location.search).get('job');
    if (returnJob && /^[0-9a-f-]{36}$/i.test(returnJob)) {
        const link = document.createElement('a'); link.href = 'apply.html?job=' + returnJob; link.className = 'portal-button secondary'; link.textContent = 'Back to application'; $('.portal-heading').append(link);
    }
    await academicFields($('#academicFields'), p);
    form.addEventListener('submit', event => {
        event.preventDefault();
        busy(form.querySelector('button'), async () => {
            const body = { ...Object.fromEntries(new FormData(form)), ...academicValues($('#academicFields')) };
            body.job_email_opt_in = form.elements.job_email_opt_in.checked;
            await apiRequest('/api/profile', { method: 'PUT', body: JSON.stringify(body) });
            message('');
            void PortalUI.confirm({ title: 'Profile saved', message: 'Your profile and email preferences have been updated.', confirmText: 'Done', notice: true, success: true });
        });
    });
    $('#logoutAll').addEventListener('click', event => busy(event.currentTarget, async () => { await authApi.logoutAll(); location.href = 'login.html'; }));
});
