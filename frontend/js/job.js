portalPage(async () => {
    const id = queryId();
    const { job } = await apiRequest('/api/jobs/' + encodeURIComponent(id));
    $('#jobTitle').textContent = job.title;
    $('#jobCompany').textContent = job.company_name;
    $('#jobDetail').innerHTML = `<div class="portal-row">${statusBadge(job.effective_status || job.status)}<span>${escapeHtml([job.location, job.work_mode, job.job_type].filter(Boolean).join(' · '))}</span></div><p class="portal-description">${escapeHtml(job.description)}</p><p>Deadline: ${escapeHtml(dateText(job.application_deadline))}</p><h2>Academic eligibility</h2><div id="criteriaText">Loading criteria…</div>`;
    const names = new Map();
    const { departments } = await apiRequest('/api/academics');
    for (const dept of departments) {
        names.set(dept.id, dept.name);
        const refs = await apiRequest('/api/academics?department_id=' + dept.id);
        for (const course of refs.courses) {
            names.set(course.id, course.name);
            if (job.eligibility.some(row => row.specialization_id)) {
                const specs = await apiRequest(`/api/academics?department_id=${dept.id}&course_id=${course.id}`);
                specs.specializations.forEach(spec => names.set(spec.id, spec.name));
            }
        }
    }
    $('#criteriaText').innerHTML = job.eligibility.length ? '<p>Match any one of these groups:</p><ul>' + job.eligibility.map(row => '<li>' + Object.values(row).filter(Boolean).map(id => escapeHtml(names.get(id) || 'Academic option no longer active')).join(' · ') + '</li>').join('') + '</ul>' : '<p>Open to every department and course.</p>';
    $('#criteriaText').insertAdjacentHTML('beforeend', '<p><strong>Eligible graduation years:</strong> ' + escapeHtml(job.details?.graduation_years?.length ? job.details.graduation_years.join(', ') : 'All years') + '</p>');
    const result = job.eligibilityResult;
    $('#jobDetail').insertAdjacentHTML('beforeend', opportunityDetails(job));
    const saved = await apiRequest('/api/saved-jobs');
    let isSaved = saved.jobs.some(j => j.id === job.id);
    const save = document.createElement('button'); save.className = 'portal-button secondary'; save.type = 'button'; save.textContent = isSaved ? 'Remove saved job' : 'Save job'; $('#jobDetail').append(save);
    save.addEventListener('click', event => busy(event.currentTarget, async () => { await apiRequest('/api/saved-jobs/' + job.id, { method: isSaved ? 'DELETE' : 'PUT' }); isSaved = !isSaved; save.textContent = isSaved ? 'Remove saved job' : 'Save job'; message(isSaved ? 'Job saved. We will email you a deadline reminder.' : 'Job removed from saved jobs.'); }));
    $('#eligibilityReason').textContent = result.canApply ? 'Your profile meets the requirements. You can apply.' : result.reasons.join(' ');
    const button = $('#applyButton');
    button.disabled = !result.canApply;
    button.addEventListener('click', () => { location.href = `apply.html?job=${id}`; });
});
