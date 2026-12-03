portalPage(async user => {
    $('#greeting').textContent = `Welcome, ${user.name.split(' ')[0]}`;
    const initial = await apiRequest('/api/admin/dashboard');
    const { totals, companies } = initial;
    const hints = { students: user.admin_scope === 'assigned' ? 'Students who applied to your jobs' : 'Verified students with profiles', applications: 'Across your recruitment records', placements: 'Students who joined', companies: 'Across all posting stages', offers: 'Students who received offers', accepted: 'Students who accepted or joined' };
    $('#stats').innerHTML = Object.entries(totals).map(([name, count]) => `<div class="portal-card"><span>${label(name)}</span><strong>${count}</strong><span class="portal-meta">${hints[name] || ''}</span></div>`).join('');
    const allJobs = companies.flatMap(company => company.jobs);
    const pending = allJobs.reduce((sum, job) => sum + job.pending_applications, 0);
    const drafts = allJobs.filter(job => job.status === 'draft').length;
    $('#recruitmentSummary').innerHTML = `<div><span class="portal-eyebrow">Next actions</span><h2>${pending ? `${pending} new ${pending === 1 ? 'application needs' : 'applications need'} review` : 'You are up to date on new applications'}</h2><p class="portal-meta">${drafts} ${drafts === 1 ? 'draft is' : 'drafts are'} waiting to be published. ${user.admin_scope === 'assigned' ? 'This dashboard shows jobs assigned to you.' : 'This dashboard covers all placement-office jobs.'}</p></div><div class="portal-actions"><button type="button" class="portal-button secondary" id="reviewNew">Review new applications</button><button type="button" class="portal-button secondary" id="viewDrafts">View drafts</button></div>`;
    const url = new URL(location.href);
    if (url.searchParams.get('notice') === 'job-deleted') { message('Job deleted successfully.'); url.searchParams.delete('notice'); history.replaceState(null, '', url); }
    const form = $('#manageFilters');
    form.innerHTML = field('job_search', 'Find job or company', 'search', '', false, 'placeholder="Role or company name"') + selectField('job_state', 'Job stage', [['active', 'Active recruitment'], ['needs_review', 'Needs review'], ['all', 'All jobs'], ['draft', 'Draft'], ['published', 'Published'], ['closed', 'Applications closed'], ['completed', 'Completed'], ['cancelled', 'Cancelled'], ['archived', 'Archived']], 'active') + '<button class="portal-button secondary" type="reset">Clear filters</button>';
    function filterJobs() {
        const state = form.elements.job_state.value; const q = form.elements.job_search.value.trim().toLowerCase();
        const filtered = companies.map(company => ({ ...company, jobs: company.jobs.filter(job => {
            const stage = job.effective_status || job.status;
            return (state === 'all' || (state === 'needs_review' ? job.pending_applications > 0 : state === 'active' ? ['draft', 'published', 'closed'].includes(stage) : stage === state)) && (job.title + ' ' + job.company_name).toLowerCase().includes(q);
        }) })).filter(company => company.jobs.length);
        const count = filtered.reduce((sum, company) => sum + company.jobs.length, 0);
        $('#manageCount').textContent = `${count} ${count === 1 ? 'job' : 'jobs'} shown`;
        $('#companyJobs').innerHTML = filtered.map(company => `<section class="dashboard-company"><h3>${escapeHtml(company.company_name)} <span class="portal-meta">(${company.jobs.length})</span></h3><div class="portal-grid">${company.jobs.map(job => jobCard(job, true)).join('')}</div></section>`).join('') || '<div class="portal-empty"><h3>No jobs in this view</h3><p>Change the job stage or clear your search. Use Create job to add a new opportunity.</p></div>';
    }
    form.addEventListener('submit', event => { event.preventDefault(); filterJobs(); });
    form.addEventListener('input', filterJobs); form.addEventListener('change', filterJobs); form.addEventListener('reset', () => setTimeout(filterJobs, 0)); filterJobs();
    for (const [id, state] of [['reviewNew', 'needs_review'], ['viewDrafts', 'draft']]) $("#" + id).addEventListener('click', () => { form.elements.job_state.value = state; form.elements.job_search.value = ''; location.hash = 'manage'; filterJobs(); });
    dashboardViews('manage');
});
