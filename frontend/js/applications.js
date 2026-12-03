portalPage(async () => {
    const { applications } = await apiRequest('/api/applications');
    const initialStatus = new URLSearchParams(location.search).get('status');
    $('#statusFilter').innerHTML = selectField('status', 'Filter by status', [['', 'All statuses'], ...statuses], statuses.includes(initialStatus) ? initialStatus : '');
    const render = () => {
        const selected = $('#statusFilter select').value;
        const rows = applications.filter(row => !selected || row.application.status === selected);
        $('#applicationCount').textContent = `${applications.length} applications`;
        $('#applicationList').innerHTML = rows.map(({ application, job }) => `<article class="portal-card"><div class="portal-row"><div><span class="portal-eyebrow">${escapeHtml(job.company_name)}</span><h2>${escapeHtml(job.title)}</h2></div>${statusBadge(application.status)}</div><p class="portal-meta">Applied ${escapeHtml(dateText(application.applied_at))}</p><a class="portal-button secondary" href="application.html?id=${application.id}">View status history</a></article>`).join('') || '<p class="portal-empty">No applications to show. Browse jobs to find your next opportunity.</p>';
    };
    $('#statusFilter select').addEventListener('change', render);
    render();
});
