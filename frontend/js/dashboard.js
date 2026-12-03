portalPage(async user => {
    const data = await apiRequest('/api/dashboard');
    $('#greeting').textContent = `Welcome, ${user.name.split(' ')[0]}`;
    $('#profileSummary').innerHTML = `<div class="portal-row"><div><h2>${data.completion.complete ? 'Your profile is ready' : 'Complete your profile to apply'}</h2><p>${data.completion.complete ? 'Keep your academic details current so you see the right opportunities.' : 'Still needed: ' + escapeHtml(data.completion.missingLabels.join(', ')) + '.'}</p></div><a class="portal-button secondary" href="profile.html">${data.completion.complete ? 'Edit profile & email preferences' : 'Complete profile'}</a></div>`;
    const counts = data.counts;
    const stats = [['Applications', Object.values(counts).reduce((a, b) => a + b, 0), 'All your submissions', ''], ['Interviews', counts.interview || 0, 'View interview updates', 'interview'], ['Selected', counts.selected || 0, 'Awaiting the next step', 'selected'], ['Offers to respond to', counts.offer_issued || 0, 'Accept or decline an offer', 'offer_issued']];
    $('#stats').innerHTML = stats.map(([name, count, hint, status]) => `<a href="applications.html${status ? '?status=' + status : ''}" class="portal-card dashboard-stat"><span>${name}</span><strong>${count}</strong><span class="portal-meta">${hint} &rarr;</span></a>`).join('');
    $('#relevantJobs').innerHTML = data.jobs.map(job => jobCard(job)).join('') || `<div class="portal-empty"><h3>${data.completion.complete ? 'No matching jobs right now' : 'Let us find your matches'}</h3><p>${data.completion.complete ? 'Check all jobs for other opportunities, or enable new-job emails in your profile.' : 'Complete your academic profile to see eligible opportunities here.'}</p><a class="portal-button secondary" href="${data.completion.complete ? '#browse' : 'profile.html'}">${data.completion.complete ? 'Browse all jobs' : 'Complete profile'}</a></div>`;
    $('#activity').innerHTML = data.activity.map(row => `<li><a href="application.html?id=${row.application_id}"><strong>${escapeHtml(row.title)}</strong></a> &middot; ${escapeHtml(label(row.status))}<br><span class="portal-meta">${escapeHtml(row.company_name)} &middot; ${escapeHtml(dateText(row.created_at))}</span></li>`).join('') || '<li>Your application updates will appear here after you apply.</li>';
    dashboardViews('recommended');
    const form = $('#jobFilters');
    form.innerHTML = field('q', 'Search jobs or companies', 'search', '', false, 'maxlength="200" placeholder="Role or company name"') + selectField('eligible', 'Eligibility', [['', 'All jobs'], ['true', 'I can apply']]) + selectField('work_mode', 'Work mode', [['', 'All modes'], 'Remote', 'Hybrid', 'On site']) + field('location', 'Location', 'search') + selectField('job_type', 'Job type', [['', 'All types'], 'Full time', 'Internship', 'Part time', 'Contract']) + '<div class="dashboard-filter-actions"><button class="portal-button" type="submit">Search</button><button class="portal-button secondary" type="reset">Clear filters</button></div>';
    let loading = false;
    async function load() {
        if (loading) return;
        loading = true; form.querySelector('[type=reset]').disabled = true; $('#jobList').setAttribute('aria-busy', 'true'); $('#jobCount').textContent = 'Finding opportunities...';
        try {
            const { jobs } = await apiRequest('/api/jobs?' + new URLSearchParams(new FormData(form)));
            $('#jobCount').textContent = `${jobs.length} ${jobs.length === 1 ? 'opportunity' : 'opportunities'} found`;
            $('#jobList').innerHTML = jobs.map(job => jobCard(job)).join('') || '<div class="portal-empty"><h3>No jobs match these filters</h3><p>Try a broader search or clear filters to see every open opportunity.</p></div>';
        } catch (error) { $('#jobCount').textContent = error.message + ' Use Search to retry.'; }
        finally { loading = false; form.querySelector('[type=reset]').disabled = false; $('#jobList').removeAttribute('aria-busy'); }
    }
    form.addEventListener('submit', event => { event.preventDefault(); busy(form.querySelector('[type=submit]'), load); });
    form.addEventListener('reset', () => { setTimeout(load, 0); });
    await load();
    try {
        const saved = await apiRequest('/api/saved-jobs');
        $('#savedCount').textContent = `(${saved.jobs.length})`;
        $('#savedOpportunities').innerHTML = saved.jobs.map(job => jobCard(job)).join('') || '<div class="portal-empty"><h3>Keep interesting jobs close</h3><p>Choose Save job on an opportunity to find it here later.</p><a class="portal-button secondary" href="#browse">Find opportunities</a></div>';
    } catch (error) { $('#savedOpportunities').textContent = error.message + ' Reload to try again.'; }
});
