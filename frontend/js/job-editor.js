portalPage(async () => {
    let id = queryId();
    const job = id ? (await apiRequest('/api/admin/jobs/' + encodeURIComponent(id))).job : { status: 'draft', eligibility: [] };
    $('#editorTitle').textContent = id ? 'Edit opportunity' : 'Create opportunity';
    const form = $('#jobForm');
    const details = job.details || {};
    const legacyRange = job.salary_min != null && job.salary_max != null && Number(job.salary_min) !== Number(job.salary_max);
    form.innerHTML = `
    <nav class="editor-nav" aria-label="Job form sections"><a href="#jobBasics">1. Job details</a><a href="#jobRecruitment">2. Recruitment</a><a href="#jobEligibility">3. Eligibility</a><a href="#jobQuestions">4. Questions</a></nav>
    <section id="jobBasics" class="portal-card editor-section"><div class="section-intro"><span class="portal-eyebrow">01 / JOB DETAILS</span><h2>Tell students about the role</h2><p class="portal-meta">Give the role a clear title and describe the work and requirements.</p></div><div class="portal-form-grid">${field('title', 'Job title', 'text', job.title, true, 'maxlength="200" placeholder="e.g. Graduate Software Engineer"')}${field('company_name', 'Company', 'text', job.company_name, true, 'maxlength="200"')}${field('location', 'Location', 'text', job.location, false, 'maxlength="200" placeholder="e.g. Dehradun"')}${selectField('job_type', 'Job type', [...new Set(['Full time', 'Internship', 'Part time', 'Contract', job.job_type].filter(Boolean))], job.job_type, true)}${selectField('work_mode', 'Work mode', [...new Set(['On site', 'Remote', 'Hybrid', job.work_mode].filter(Boolean))], job.work_mode, true)}</div><label class="portal-field">Description<textarea name="description" required maxlength="20000" placeholder="Responsibilities, skills and what students can expect">${escapeHtml(job.description)}</textarea></label></section>
    <section id="jobRecruitment" class="portal-card editor-section"><div class="section-intro"><span class="portal-eyebrow">02 / RECRUITMENT</span><h2>Pay, timing and selection</h2><p class="portal-meta">Enter one expected salary amount and choose the period it covers.</p></div><div class="portal-form-grid">${field('expected_salary', 'Expected salary (optional)', 'number', job.expected_salary, false, 'min="0" max="9999999999.99" step="0.01"')}${selectField('currency', 'Currency', ['INR', 'USD', 'EUR', 'GBP'], details.currency || 'INR')}${selectField('salary_period', 'Compensation period', [['year', 'Annual salary (full time)'], ['month', 'Monthly salary'], ['stipend_month', 'Monthly stipend'], ['hour', 'Hourly pay']], details.salary_period || 'year')}${field('vacancies', 'Number of vacancies', 'number', details.vacancies, false, 'min="1" max="10000"')}${field('internship_duration', 'Duration', 'text', details.internship_duration, false, 'maxlength="1000" placeholder="e.g. 6 months or permanent"')}${field('joining_date', 'Expected joining date', 'date', details.joining_date)}${field('selection_rounds', 'Selection rounds', 'text', details.selection_rounds, false, 'maxlength="1000"')}${field('service_agreement', 'Service agreement / bond (if any)', 'text', details.service_agreement, false, 'maxlength="1000"')}</div>${legacyRange ? '<p class="portal-message">This posting previously used a salary range: ' + escapeHtml(salaryText(job)) + '. Enter the single expected amount before saving, or leave it blank to show Not specified.</p>' : ''}${dateTimeField('deadline', 'Application deadline', job.application_deadline, true)}</section>
    <section id="jobEligibility" class="portal-card editor-section"><div class="section-intro"><span class="portal-eyebrow">03 / ELIGIBILITY</span><h2>Who can apply?</h2><p class="portal-meta">Students must meet the graduation-year rule and match at least one academic group. ${'These same rules determine who receives new-job emails.'}</p></div>${field('graduation_years', 'Eligible graduation years (comma separated)', 'text', details.graduation_years?.join(', '), false, 'maxlength="140" placeholder="e.g. 2027, 2028"')}<p class="portal-meta">Leave years blank to allow all graduation years. With no academic groups, all departments and courses are allowed.</p><div id="criteria"></div><button id="addCriterion" class="portal-button secondary" type="button">Add eligibility group</button></section>
    <section id="jobQuestions" class="portal-card editor-section"><div class="section-intro"><span class="portal-eyebrow">04 / APPLICATION FORM</span><h2>Application questions</h2><p class="portal-meta">Ask only what you need to assess candidates. ${'A PDF resume is already required.'}</p></div><div id="questionEditor"></div><button type="button" id="addQuestion" class="portal-button secondary">Add question</button></section>
    ${id ? '<section class="portal-card">' + field('change_reason', 'Reason for edits (required once students have applied)', 'text', '', false, 'maxlength="2000"') + '<p class="portal-meta">This explanation is sent to existing applicants. Their original submissions stay unchanged.</p></section>' : ''}
    <div class="portal-actions editor-savebar"><span id="saveState" class="portal-meta">${id ? 'Edit the details, then save your changes.' : 'Save a draft first. You can publish it after reviewing.'}</span><button class="portal-button" type="submit">${id ? 'Save changes' : 'Save draft'}</button><a class="portal-button secondary" href="admin-dashboard.html">Cancel</a></div>`;
    let dirty = false;
    let savedAcademicNames;
    function readAcademicNames() {
        return new Map([...$('#criteria').querySelectorAll('option')].filter(option => option.value).map(option => [option.value, option.textContent]));
    }
    function sharingEligibility() {
        const groups = job.eligibility.map(({ department_id, course_id, specialization_id }) =>
            [department_id, course_id, specialization_id].filter(Boolean));
        let lines = ['Eligibility: All departments and courses'];
        if (groups.length && groups.every(group => group.length)) {
            if (groups.some(group => group.some(id => !savedAcademicNames.has(id)))) {
                lines = ['Eligibility: See the job page for the full academic criteria'];
            } else {
                const labels = [...new Set(groups.map(group => group.map(id => savedAcademicNames.get(id)).join(' — ')))];
                lines = labels.length === 1 ? ['Eligibility: ' + labels[0]] :
                    ['Eligibility (match one academic group):', ...labels.map(label => '• ' + label)];
            }
        }
        const years = job.details?.graduation_years;
        if (years?.length) lines.push('Eligible graduation years: ' + years.join(', '));
        return lines;
    }
    function updateSharing() {
        const copy = $('#copyJobLink');
        if (!copy) return false;
        const share = $('#shareJobOnWhatsApp');
        const open = job.status === 'published' && Date.parse(job.application_deadline) > Date.now();
        copy.hidden = share.hidden = !open;
        if (!open) {
            share.removeAttribute('href');
            return false;
        }
        const text = [
            'Placement opportunity',
            'Company: ' + job.company_name,
            'Role: ' + job.title,
            ...sharingEligibility(),
            'Application deadline: ' + dateText(job.application_deadline),
            'View the job and apply: ' + jobPageUrl(job.id).href,
        ].join('\n');
        const url = new URL('https://wa.me/');
        url.searchParams.set('text', text);
        share.href = url.href;
        return true;
    }
    function markDirty() { dirty = true; $('#saveState').textContent = 'You have unsaved changes.'; }
    form.addEventListener('input', markDirty);
    function collectBody() {
        const body = Object.fromEntries(new FormData(form));
        body.status = job.status;
        body.eligibility = [...document.querySelectorAll('#criteria .portal-academics')].map(academicValues);
        body.application_questions = [...document.querySelectorAll('#questionEditor .portal-question')].map(row => ({ ...(row.dataset.id ? { id: row.dataset.id } : {}), label: row.querySelector('[name=question_label]').value, type: row.querySelector('[name=question_type]').value, required: row.querySelector('[name=question_required]').checked }));
        body.application_deadline = dateTimeValue(form, 'deadline');
        body.details = Object.fromEntries(['currency', 'salary_period', 'vacancies', 'internship_duration', 'joining_date', 'selection_rounds', 'service_agreement'].map(key => [key, body[key]]));
        body.details.graduation_years = body.graduation_years.split(',').map(v => v.trim()).filter(Boolean).map(Number);
        return body;
    }
    const previewButton = document.createElement('button'); previewButton.type = 'button'; previewButton.className = 'portal-button secondary'; previewButton.textContent = 'Preview job';
    form.querySelector('.portal-actions').append(previewButton);
    previewButton.addEventListener('click', event => busy(event.currentTarget, async () => {
        if (!form.reportValidity()) return;
        const body = collectBody();
        const preview = await apiRequest('/api/admin/jobs/preview', { method: 'POST', body: JSON.stringify(body) });
        await PortalUI.confirm({ title: body.title + ' · ' + body.company_name, message: `${body.description}\n\nDeadline: ${dateText(body.application_deadline)}\nExpected salary: ${salaryText(body)}\nMatching students: ${preview.matching_students}${preview.matching_students ? '' : '\nNo students currently match. Review your eligibility criteria before publishing.'}\nQuestions: ${body.application_questions.map(q => q.label + (q.required ? ' (required)' : '')).join('; ') || 'None'}\n\nSave your edits before publishing.`, confirmText: 'Done', notice: true });
    }));
    async function addCriterion(initial = {}) {
        const row = document.createElement('fieldset');
        row.className = 'portal-criterion';
        row.innerHTML = '<legend>Eligibility group</legend><div class="portal-academics"></div><div class="portal-actions"><button class="portal-button secondary" type="button">Remove group</button></div>';
        $('#criteria').append(row);
        row.querySelector('button').addEventListener('click', () => { row.remove(); markDirty(); });
        await academicFields(row.querySelector('.portal-academics'), initial, false);
    }
    for (const row of job.eligibility) await addCriterion(row);
    savedAcademicNames = readAcademicNames();
    $('#addCriterion').addEventListener('click', event => busy(event.currentTarget, () => { markDirty(); return addCriterion(); }));
    function addQuestion(question = { label: '', type: 'short_text', required: false }) {
        const row = document.createElement('div'); row.className = 'portal-question';
        if (question.id) row.dataset.id = question.id;
        row.innerHTML = field('question_label', 'Question label', 'text', question.label, true, 'maxlength="300"') + selectField('question_type', 'Answer type', [['short_text', 'Short text (up to 500 characters)'], ['long_text', 'Long text (up to 5,000 characters)']], question.type) + `<label class="portal-checkbox"><input type="checkbox" name="question_required" ${question.required ? 'checked' : ''}>Required question</label><div><button type="button" class="portal-button secondary">Remove question</button></div>`;
        row.querySelector('button').addEventListener('click', () => { row.remove(); markDirty(); });
        $('#questionEditor').append(row);
    }
    (job.application_questions || []).forEach(addQuestion);
    $('#addQuestion').addEventListener('click', () => { addQuestion(); markDirty(); });
    form.addEventListener('submit', event => {
        event.preventDefault();
        busy(form.querySelector('[type=submit]'), async () => {
            const body = collectBody();
            body.status = job.status;
            body.eligibility = [...document.querySelectorAll('#criteria .portal-academics')].map(academicValues);
            const questionRows = [...document.querySelectorAll('#questionEditor .portal-question')];
            body.application_questions = questionRows.map(row => ({ ...(row.dataset.id ? { id: row.dataset.id } : {}), label: row.querySelector('[name=question_label]').value, type: row.querySelector('[name=question_type]').value, required: row.querySelector('[name=question_required]').checked }));
            const academicNames = readAcademicNames();
            const result = await apiRequest('/api/admin/jobs' + (id ? '/' + id : ''), { method: id ? 'PUT' : 'POST', body: JSON.stringify(body) });
            if (!id) { location.href = 'job-editor.html?id=' + result.job.id + '&notice=draft-saved'; return; }
            Object.assign(job, result.job);
            savedAcademicNames = academicNames;
            updateSharing();
            dirty = false; $('#saveState').textContent = 'All changes saved.';
            questionRows.forEach((row, index) => row.dataset.id = result.job.application_questions[index].id);
            message('Job changes saved.');
        });
    });
    if (id) {
        $('#jobActions').innerHTML = `<div class="portal-row"><h2>Job actions</h2>${statusBadge(job.effective_status || job.status)}</div><div class="portal-actions">${job.status !== 'published' ? '<button id="publishJob" class="portal-button">Publish job</button>' : '<button id="closeJob" class="portal-button secondary">Close job</button>'}<a class="portal-button secondary" href="applicants.html?id=${id}">Review applicants</a><button id="copyJobLink" type="button" class="portal-button secondary" hidden>Copy Job Link</button><a id="shareJobOnWhatsApp" class="portal-button secondary" target="_blank" rel="noopener noreferrer" hidden>Share on WhatsApp</a><button id="deleteJob" class="portal-button danger">Delete job</button></div><p class="portal-meta">Save your edits before publishing. Jobs with applications can be closed, but cannot be deleted.</p>`;
        updateSharing();
        $('#copyJobLink').addEventListener('click', event => busy(event.currentTarget, async () => {
            if (!updateSharing()) return message('Only jobs accepting applications can be shared.', true);
            const url = jobPageUrl(job.id).href;
            try {
                await navigator.clipboard.writeText(url);
                message('Job link copied.');
            } catch {
                await PortalUI.alert('Copy this job link manually:\n' + url);
            }
        }));
        $('#shareJobOnWhatsApp').addEventListener('click', event => {
            if (!updateSharing()) {
                event.preventDefault();
                message('Only jobs accepting applications can be shared.', true);
            }
        });
        async function closeJob() {
            if (!await PortalUI.confirm({ title: 'Close applications', message: 'Students will no longer be able to apply. Applications and history will be kept.', confirmText: 'Close Job' })) return;
            await apiRequest(`/api/admin/jobs/${id}/close`, { method: 'POST' });
            location.href = 'job-editor.html?id=' + id;
        }
        $('#closeJob')?.addEventListener('click', event => busy(event.currentTarget, closeJob));
        $('#publishJob')?.addEventListener('click', event => busy(event.currentTarget, async () => {
            if (dirty) return message('Save your changes before publishing this job.', true);
            if (!job.application_deadline || new Date(job.application_deadline) <= new Date()) { message('Choose a future application deadline, then save your changes before publishing.', true); form.elements.deadline_date.focus(); return; }
            if (!await PortalUI.confirm({ title: 'Publish opportunity', message: `${job.title} at ${job.company_name}\nDeadline: ${dateText(job.application_deadline)}\n${'Eligible students will receive an email.'} Only saved changes will be published.`, confirmText: 'Publish job' })) return;
            await apiRequest(`/api/admin/jobs/${id}/publish`, { method: 'POST' });
            location.href = 'job-editor.html?id=' + id;
        }));
        if (!['draft', 'closed'].includes(job.status) && $('#publishJob')) $('#publishJob').hidden = true;
        for (const [action, title, allowed] of [['duplicate', 'Duplicate for new round', true], ['cancel', 'Cancel recruitment', ['published', 'closed'].includes(job.status)], ['complete', 'Complete recruitment', job.status === 'closed'], ['archive', 'Archive job', ['completed', 'cancelled'].includes(job.status)]]) {
            if (!allowed) continue;
            const button = document.createElement('button'); button.className = 'portal-button secondary'; button.textContent = title;
            $('#jobActions .portal-actions').append(button);
            button.addEventListener('click', event => busy(event.currentTarget, async () => {
                const reason = await PortalUI.confirm({ title, message: action === 'cancel' ? 'This ends recruitment. Unresolved applications will be marked cancelled and students will receive an email.' : action === 'complete' ? 'All applicants must have a final outcome. This marks the recruitment round as finished.' : action === 'archive' ? 'Move this finished round out of active work. Application history will remain available.' : 'Create a fresh draft with the same job details and no applicants. Set a new deadline before publishing.', confirmText: title, reason: action === 'cancel', danger: action === 'cancel' });
                if (!reason) return;
                const result = await apiRequest(`/api/admin/jobs/${id}/${action}`, { method: 'POST', body: JSON.stringify({ reason: typeof reason === 'string' ? reason : undefined }) });
                location.href = 'job-editor.html?id=' + result.job.id;
            }));
        }
        const dialog = $('#deleteJobDialog');
        const cancel = $('#cancelDeleteJob');
        const confirmDelete = $('#confirmDeleteJob');
        const errorBox = $('#deleteJobError');
        $('#deleteJob').addEventListener('click', () => {
            $('#deleteJobTitle').textContent = job.title;
            $('#deleteJobCompany').textContent = job.company_name;
            errorBox.textContent = '';
            errorBox.hidden = true;
            dialog.showModal();
            cancel.focus();
        });
        cancel.addEventListener('click', () => dialog.close());
        dialog.addEventListener('cancel', event => { if (confirmDelete.disabled) event.preventDefault(); });
        confirmDelete.addEventListener('click', async () => {
            if (confirmDelete.disabled) return;
            confirmDelete.disabled = cancel.disabled = true;
            confirmDelete.textContent = 'Deleting...';
            errorBox.hidden = true;
            try {
                await apiRequest(`/api/admin/jobs/${id}`, { method: 'DELETE' });
                dialog.close();
                location.href = 'admin-dashboard.html?notice=job-deleted';
            } catch (error) {
                if (error.status === 409) {
                    dialog.close();
                    let conflict = $('#deleteJobConflict');
                    if (!conflict) {
                        conflict = document.createElement('div');
                        conflict.id = 'deleteJobConflict';
                        conflict.className = 'portal-delete-conflict';
                        conflict.tabIndex = -1;
                        conflict.setAttribute('role', 'alert');
                        conflict.innerHTML = '<h3>Job cannot be deleted</h3><p>Students have applied to this job. You can close the job to stop new applications while keeping its existing applications and history.</p>' + (job.status === 'closed' ? '<p>This job is already closed.</p>' : '<button id="closeBlockedJob" type="button" class="portal-button secondary">Close Job</button>');
                        $('#jobActions').append(conflict);
                        $('#closeBlockedJob')?.addEventListener('click', event => busy(event.currentTarget, closeJob));
                        if ($('#closeJob')) $('#closeJob').hidden = true;
                    }
                    conflict.focus();
                } else {
                    errorBox.textContent = error.message;
                    errorBox.hidden = false;
                }
            } finally {
                confirmDelete.disabled = cancel.disabled = false;
                confirmDelete.textContent = 'Delete Job';
            }
        });
    } else $('#jobActions').hidden = true;
    if (new URLSearchParams(location.search).get('notice') === 'draft-saved') { message('Draft saved. Review the details and choose Publish job when ready.'); history.replaceState(null, '', 'job-editor.html?id=' + id); }
    if (['completed', 'cancelled', 'archived'].includes(job.status)) { form.querySelectorAll('input, select, textarea, button').forEach(control => control.disabled = true); $('#saveState').textContent = 'This recruitment round is finished. Duplicate it to create a new round.'; }
});
