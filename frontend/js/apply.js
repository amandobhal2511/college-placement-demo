portalPage(async () => {
    const id = new URLSearchParams(location.search).get('job');
    const [{ job }, saved] = await Promise.all([apiRequest('/api/jobs/' + encodeURIComponent(id)), apiRequest('/api/profile')]);
    $('#applyJobTitle').textContent = job.title;
    $('#applyCompany').textContent = job.company_name;
    $('#jobBackLink').href = 'job.html?id=' + job.id;
    $('#editProfile').href = 'profile.html?job=' + job.id;
    $('#savedProfile').innerHTML = profileSummaryMarkup(saved.summary);
    const form = $('#applicationForm');
    const questions = job.application_questions;
    $('#extraQuestions').innerHTML = questions.length ? questions.map(question => {
        const title = `${question.label} (${question.required ? 'required' : 'optional'})`;
        const attr = `name="answer_${question.id}" aria-label="${escapeHtml(title)}" ${question.required ? 'required' : ''}`;
        return `<label class="portal-field">${escapeHtml(title)}${question.type === 'long_text' ? `<textarea ${attr} maxlength="5000"></textarea>` : `<input ${attr} type="text" maxlength="500">`}</label>`;
    }).join('') : '<p class="portal-meta">No extra questions for this job.</p>';
    const submit = $('#submitApplication');
    submit.disabled = !saved.completion.complete || !job.eligibilityResult.canApply;
    if (submit.disabled) {
        const reasons = [...job.eligibilityResult.reasons];
        if (!saved.completion.complete && !reasons.some(r => r.startsWith('Complete your profile'))) reasons.push('Complete your profile: ' + saved.completion.missingLabels.join(', ') + '.');
        message(reasons.join(' '), true);
    }
    const input = $('#resume');
    const demo = window.portalConfig?.demo;
    const maxBytes = window.portalConfig?.maxResumeBytes || 5 * 1024 * 1024;
    $('#resumeHelp').textContent = `One PDF, maximum ${maxBytes / 1024 / 1024} MB. ` + (window.portalConfig?.simulateResumeStorage ? 'Portfolio mode: your PDF is validated and discarded. Only a fictional sample can be downloaded later. Use sample information.' : 'You can choose another file before submitting.');
    if (demo) {
        input.required = false; input.disabled = true; input.closest('label').hidden = true;
        $('#resumeHelp').textContent = 'Use our fictional PDF to try the workflow. No personal resume is uploaded or stored.';
        $('#resumeFilename').innerHTML = '<label><input type="checkbox" id="sampleResume" required> Use sample resume</label> <a href="../assets/sample-resume.pdf" target="_blank" rel="noopener">Preview sample PDF</a>';
    }
    const draft = (await apiRequest(`/api/jobs/${job.id}/draft`)).draft;
    if (draft) { for (const q of questions) if (typeof draft.answers[q.id] === 'string') form.elements.namedItem('answer_' + q.id).value = draft.answers[q.id]; $('#coverLetter').value = draft.cover_letter || ''; }
    const saveDraft = document.createElement('button'); saveDraft.type = 'button'; saveDraft.className = 'portal-button secondary'; saveDraft.textContent = 'Save application draft'; submit.after(saveDraft);
    saveDraft.addEventListener('click', event => busy(event.currentTarget, async () => {
        await apiRequest(`/api/jobs/${job.id}/draft`, { method: 'PUT', body: JSON.stringify({ answers: Object.fromEntries(questions.map(q => [q.id, form.elements.namedItem('answer_' + q.id).value])), cover_letter: $('#coverLetter').value }) });
        message(demo ? 'Draft saved in your demo.' : 'Draft saved. Select your resume again when you return.');
    }));
    input.addEventListener('change', () => {
        const file = input.files[0];
        $('#resumeFilename').textContent = file ? file.name : 'No file selected.';
        input.setCustomValidity(file && file.size > maxBytes ? `Choose a PDF no larger than ${maxBytes / 1024 / 1024} MB.` : '');
        if (file && !submit.disabled && $('#portalMessage').classList.contains('is-error') && /PDF|Resume/.test($('#portalMessage').textContent)) message('Resume selection updated. You can submit again.');
    });
    form.addEventListener('submit', event => {
        event.preventDefault();
        busy(submit, async () => {
            if (!await PortalUI.confirm({ title: 'Review and submit application', message: `${job.title} at ${job.company_name}\nResume: ${demo ? 'Fictional sample PDF' : input.files[0]?.name || 'No file selected'}\n\n${demo ? 'This sample application stays in your temporary demo. No email will be sent.' : 'Check your profile and answers before submitting. Your submitted details will be saved as a permanent snapshot for this recruitment round.'}`, confirmText: 'Submit application' })) return;
            const answers = Object.fromEntries(questions.map(q => [q.id, form.elements.namedItem('answer_' + q.id).value]));
            const body = new FormData();
            body.set('resume', input.files[0]);
            body.set('answers', JSON.stringify(answers));
            body.set('cover_letter', $('#coverLetter').value);
            body.set('profile_version', saved.profile.updated_at);
            body.set('form_version', job.updated_at);
            message('Submitting your application…');
            const result = await apiRequest(`/api/jobs/${job.id}/applications`, { method: 'POST', body: demo ? JSON.stringify({ use_sample_resume: true, answers, cover_letter: $('#coverLetter').value, profile_version: saved.profile.updated_at, form_version: job.updated_at }) : body });
            location.href = 'application.html?id=' + result.application.id;
        });
    });
});
