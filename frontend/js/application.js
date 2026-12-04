portalPage(async user => {
    const admin = user.role === 'admin';
    const id = encodeURIComponent(queryId());
    const path = `/api/${admin ? 'admin/' : ''}applications/${id}`;
    async function load() {
        const data = await apiRequest(path);
        $('#applicationTitle').textContent = data.job.title;
        $('#applicationCompany').textContent = data.job.company_name;
        $('#applicationSummary').innerHTML = `${statusBadge(data.application.status)}<p>Applied ${escapeHtml(dateText(data.application.applied_at))}</p><p class="portal-description">${escapeHtml(data.application.cover_letter || 'No cover letter provided.')}</p>`;
        $('#history').innerHTML = data.history.map(row => `<li><strong>${escapeHtml(label(row.new_status))}</strong> · ${escapeHtml(dateText(row.created_at))}<br>${escapeHtml(row.note || '')}</li>`).join('');
        const application = data.application;
        if (admin) {
            $('#backToApplicants').href = 'applicants.html?id=' + data.job.id;
            $('#candidateHeader').innerHTML = `<div class="applicant-identity"><span class="candidate-avatar" aria-hidden="true">${escapeHtml(data.student.name.split(' ').map(part => part[0]).slice(0, 2).join(''))}</span><div><span class="portal-eyebrow">CANDIDATE</span><h2>${escapeHtml(data.student.name)}</h2><p>${escapeHtml(data.student.email)}</p></div></div><div>${statusBadge(application.status)}<p class="portal-meta">Submitted ${escapeHtml(dateText(application.applied_at))}</p></div>`;
        }
        if (application.documents_removed_at) $('#applicationSummary').insertAdjacentHTML('beforeend', `<p class="portal-message">Application documents were removed after a university retention review on ${escapeHtml(dateText(application.documents_removed_at))}. Your outcome and status history remain available.</p>`);
        if (application.job_snapshot) $('#applicationSummary').insertAdjacentHTML('beforeend', `<details class="portal-section"><summary>Job details when you applied</summary><h3>${escapeHtml(application.job_snapshot.title)}</h3><p class="portal-description">${escapeHtml(application.job_snapshot.description)}</p>${opportunityDetails(application.job_snapshot)}<p>Original deadline: ${escapeHtml(dateText(application.job_snapshot.application_deadline))}</p></details>`);
        $('#applicationSummary').insertAdjacentHTML('beforeend', `<h2>Submitted profile</h2>${application.profile_snapshot ? profileSummaryMarkup(application.profile_snapshot) : application.documents_removed_at ? '<p>Profile documents removed under the university retention policy.</p>' : '<p class="portal-meta">This application predates saved profile snapshots. Historical profile details were not recorded.</p>'}<h2 class="portal-section">Submitted answers</h2>${application.question_answers === null ? (application.documents_removed_at ? '<p>Submitted answers removed under the university retention policy.</p>' : '<p>No question snapshot was recorded for this older application.</p>') : application.question_answers.length ? application.question_answers.map(q => `<section><h3>${escapeHtml(q.label)} ${q.required ? '(required)' : '(optional)'}</h3><p class="portal-description">${escapeHtml(q.answer || 'No answer provided.')}</p></section>`).join('') : '<p>No extra questions for this application.</p>'}<h2 class="portal-section">Resume</h2>${application.has_resume ? `<p>${application.resume_kind === 'simulated' ? 'Resume storage is simulated. Your uploaded PDF was discarded; this download is a fictional sample.' : escapeHtml(application.resume_filename)}</p><button id="downloadResume" class="portal-button secondary" type="button">${['sample', 'simulated'].includes(application.resume_kind) ? 'Download sample resume' : 'Download resume'}</button>` : application.documents_removed_at ? '<p>Resume removed under the university retention policy.</p>' : '<p>No uploaded resume is available for this older application.</p>'}`);
        $('#downloadResume')?.addEventListener('click', event => busy(event.currentTarget, () => downloadApplicationResume(application)));
        if (admin) {
            $('#reviewPanel').hidden = false;
            $('#studentDetails').innerHTML = '<span class="portal-eyebrow">NEXT STEP</span><h2>Update decision</h2><p class="portal-meta">' + emailOutcome('Choose a new status. The student will see your message and receive an email.', 'Choose a new status. It will appear in the student demo and application history. No email is sent.') + '</p>' + (!application.profile_snapshot ? `<p>Current account contact: ${escapeHtml(data.student.name)} · ${escapeHtml(data.student.email)}</p>` : '');
            $('#statusForm').innerHTML = selectField('status', 'Application status', [application.status, ...data.allowed_statuses], application.status, true) + '<label class="portal-field">Note to student (optional)<textarea name="note" maxlength="2000"></textarea></label><div><button class="portal-button" type="submit">Update status</button></div>';
            $('#statusForm button').disabled = true;
            $('#statusForm select').onchange = event => { $('#statusForm button').disabled = !data.allowed_statuses.length || event.target.value === application.status; };
            if (!data.allowed_statuses.length) $('#statusForm').insertAdjacentHTML('beforeend', '<p class="portal-meta">This is a final outcome. Rejected applications require a recorded reopening before further review.</p>');
        }
        const workflow = document.createElement('section'); workflow.id = 'workflowPanel'; workflow.className = 'portal-section';
        $('#workflowPanel')?.remove(); if (admin) { workflow.classList.add('review-workflow'); $('#workflowMount').append(workflow); } else $('#applicationSummary').after(workflow);
        workflow.innerHTML = '<section class="portal-card interview-overview"><h2>Interviews</h2>' + (data.interviews.length ? data.interviews.map(i => `<article class="portal-card"><div class="portal-row"><h3>${escapeHtml(i.title)}</h3>${statusBadge(i.status)}</div><p>${escapeHtml(dateText(i.starts_at))} · ${i.duration_minutes} minutes</p><p>${escapeHtml(i.location)}</p>${admin ? `<button class="portal-button secondary" type="button" data-edit-interview="${i.id}">Update interview</button>` : ''}</article>`).join('') : '<p class="portal-meta">No interviews scheduled yet.</p>') + '</section>';
        async function action(action, options) {
            const result = await PortalUI.confirm(options); if (!result) return;
            await apiRequest(path + '/' + action, { method: 'POST', body: JSON.stringify({ reason: typeof result === 'string' ? result : undefined }) });
            await load(); message(emailOutcome('Application updated. An email update has been queued.'));
        }
        if (!admin && !['rejected', 'withdrawn', 'offer_declined', 'joined', 'cancelled', 'offer_accepted'].includes(application.status)) {
            const button = document.createElement('button'); button.className = 'portal-button secondary'; button.textContent = 'Withdraw application'; workflow.append(button);
            button.addEventListener('click', event => busy(event.currentTarget, () => action('withdraw', { title: 'Withdraw application', message: 'You will stop participating in this recruitment round. You cannot reapply to the same posting.', confirmText: 'Withdraw application', danger: true })));
        }
        if (!admin && application.status === 'offer_issued') for (const [status, title] of [['offer_accepted', 'Accept offer'], ['offer_declined', 'Decline offer']]) {
            const button = document.createElement('button'); button.className = 'portal-button'; button.textContent = title; workflow.append(button);
            button.addEventListener('click', event => busy(event.currentTarget, async () => { if (!await PortalUI.confirm({ title, message: 'Record your decision for this offer?', confirmText: title })) return; await apiRequest(path + '/respond', { method: 'POST', body: JSON.stringify({ status }) }); await load(); message('Your offer response has been recorded.'); }));
        }
        if (admin) {
            if (application.status === 'rejected') {
                const button = document.createElement('button'); button.className = 'portal-button secondary'; button.textContent = 'Reopen application'; $('#studentDetails').append(button);
                button.addEventListener('click', event => busy(event.currentTarget, () => action('reopen', { title: 'Reopen rejected application', message: emailOutcome('The application will return to Under Review. Your reason will be recorded and emailed to the student.', 'The application will return to Under Review. Your reason is saved in the demo history. No email is sent.'), confirmText: 'Reopen application', reason: true })));
            }
            workflow.insertAdjacentHTML('beforeend', '<section class="portal-card"><span class="portal-eyebrow">STAFF ONLY</span><h2>Internal notes</h2><p class="portal-meta">Only authorized staff can see these notes. They are never included in student emails.</p>' + data.notes.map(n => `<p class="portal-description">${escapeHtml(n.note)}<br><small>${escapeHtml(dateText(n.created_at))}</small></p>`).join('') + '<form id="noteForm" class="portal-form"><label class="portal-field">Private note<textarea name="note" required maxlength="5000"></textarea></label><button class="portal-button secondary" type="submit">Save private note</button></form></section>');
            $('#noteForm').addEventListener('submit', event => { event.preventDefault(); busy(event.currentTarget.querySelector('button'), async () => { await apiRequest(path + '/notes', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(event.target))) }); await load(); message('Private note saved.'); }); });
            if (['pending', 'under_review', 'shortlisted', 'interview'].includes(application.status)) {
                workflow.insertAdjacentHTML('beforeend', '<section class="portal-card"><span class="portal-eyebrow">INTERVIEW PLANNING</span><h2>Schedule or update interview</h2><p class="portal-meta">Set the round, time and venue. Saving sends the student an update.</p><form id="interviewForm" class="portal-form"><input type="hidden" name="id">' + field('title', 'Interview round', 'text', '', true) + dateTimeField('interview', 'Interview', '', true) + field('duration_minutes', 'Duration in minutes', 'number', 30, true, 'min="5" max="480"') + field('location', 'Venue or meeting link', 'text', '', true) + selectField('status', 'Interview attendance / status', ['scheduled', 'attended', 'no_show', 'cancelled'], 'scheduled') + '<button class="portal-button" type="submit">Save interview</button></form></section>');
                $('#interviewForm').addEventListener('submit', event => { event.preventDefault(); busy(event.currentTarget.querySelector('button'), async () => { const body = Object.fromEntries(new FormData(event.target)); body.starts_at = dateTimeValue(event.target, 'interview'); await apiRequest(path + '/interviews', { method: 'POST', body: JSON.stringify(body) }); await load(); message(emailOutcome('Interview saved. An email update has been queued.', 'Interview saved in this demo. No email was sent.')); }); });
                workflow.querySelectorAll('[data-edit-interview]').forEach(button => button.addEventListener('click', () => { const i = data.interviews.find(i => i.id === button.dataset.editInterview); const form = $('#interviewForm'); for (const key of ['id', 'title', 'duration_minutes', 'location', 'status']) form.elements[key].value = i[key]; form.querySelector('[data-datetime]').outerHTML = dateTimeField('interview', 'Interview', i.starts_at, true); form.scrollIntoView({ behavior: 'smooth' }); form.elements.title.focus(); }));
            }
        }
    }
    $('#statusForm')?.addEventListener('submit', event => {
        event.preventDefault();
        busy(event.currentTarget.querySelector('button'), async () => {
            await apiRequest(path + '/status', { method: 'PUT', body: JSON.stringify(Object.fromEntries(new FormData(event.target))) });
            await load(); message(emailOutcome('Application status saved. An email update has been queued for the student.'));
        });
    });
    await load();
});
