portalPage(async () => {
    const id = encodeURIComponent(queryId());
    let data = await apiRequest(`/api/admin/jobs/${id}/applications`);
    $('#applicantsTitle').textContent = data.job.title;
    $('#applicantsSubtitle').textContent = `${data.job.company_name} / ${data.applicants.length} ${data.applicants.length === 1 ? 'application' : 'applications'}`;
    const controls = document.createElement('section'); controls.className = 'portal-card applicant-controls';
    controls.innerHTML = '<div class="portal-row"><div><h2>Find applicants</h2><p class="portal-meta">Open an application to review the resume, answers and history.</p></div><a class="portal-button secondary" href="job-editor.html?id=' + id + '">View job</a></div><div class="applicant-stages" id="applicantStages"></div><form id="applicantFilters" class="portal-form-grid">' + field('search', 'Student name or email', 'search', '', false, 'placeholder="Search applicants"') + selectField('filter_status', 'Filter status', [['', 'All statuses'], ...statuses]) + field('year', 'Graduation batch', 'number') + field('department', 'Department', 'search') + '<div><button class="portal-button secondary" type="reset">Clear filters</button></div></form>';
    $('#applicantList').before(controls);
    const bulk = document.createElement('section'); bulk.id = 'bulkActions'; bulk.className = 'portal-card bulk-actions'; bulk.hidden = true;
    bulk.innerHTML = '<div class="portal-row"><h2 id="selectionCount" aria-live="polite"></h2><button id="clearSelection" class="portal-button secondary" type="button">Clear selection</button></div><div class="portal-form-grid">' + selectField('bulk_status', 'New status for selected students', []) + field('bulk_note', 'Message to selected students', 'text', '', false, 'maxlength="2000"') + '</div><p id="bulkHelp" class="portal-meta"></p><button id="bulkUpdate" class="portal-button" type="button">Update selected</button>';
    controls.after(bulk);
    const tools = document.createElement('div'); tools.className = 'portal-row applicant-list-toolbar'; tools.innerHTML = '<label class="portal-checkbox"><input id="selectPage" type="checkbox">Select this page</label><span id="applicantCount" class="portal-meta" aria-live="polite"></span><button id="exportApplicants" class="portal-button secondary" type="button">Export filtered CSV</button>'; bulk.after(tools);
    const selected = new Set(); let page = 0; const size = 25;
    function filtered() { const value = name => controls.querySelector(`[name=${name}]`).value.trim().toLowerCase(); return data.applicants.filter(({ application: a, student: s }) => (!value('search') || (s.name + ' ' + s.email).toLowerCase().includes(value('search'))) && (!value('filter_status') || a.status === value('filter_status')) && (!value('year') || String(a.profile_snapshot?.graduation_year) === value('year')) && (!value('department') || a.profile_snapshot?.department?.toLowerCase().includes(value('department')))); }
    function selection() {
        bulk.hidden = !selected.size;
        $('#selectionCount').textContent = `${selected.size} selected`;
        const chosen = data.applicants.filter(row => selected.has(row.application.id));
        const allowed = chosen.length ? chosen[0].allowed_statuses.filter(status => chosen.every(row => row.allowed_statuses.includes(status))) : [];
        const input = bulk.querySelector('[name=bulk_status]'); const old = input.value;
        input.innerHTML = allowed.map(status => `<option value="${status}">${escapeHtml(label(status))}</option>`).join('');
        if (allowed.includes(old)) input.value = old;
        input.disabled = !allowed.length; $('#bulkUpdate').disabled = !allowed.length;
        $('#bulkHelp').textContent = allowed.length ? emailOutcome('Only status changes available to every selected applicant are listed. Each changed applicant receives their own email.', 'Only shared next steps are listed. Changes are saved in demo history; no emails are sent.') : 'These applicants have no shared next status. Review them individually or change your selection.';
        const visible = filtered().slice(page * size, (page + 1) * size);
        $('#selectPage').checked = visible.length > 0 && visible.every(row => selected.has(row.application.id));
        $('#selectPage').indeterminate = visible.some(row => selected.has(row.application.id)) && !$('#selectPage').checked;
        $('#selectPage').disabled = !visible.length;
    }
    function render() {
        const rows = filtered(); page = Math.min(page, Math.max(0, Math.ceil(rows.length / size) - 1)); const visible = rows.slice(page * size, (page + 1) * size);
        $('#applicantStages').innerHTML = [['', 'All'], ['pending', 'New'], ['under_review', 'In review'], ['interview', 'Interview'], ['offer_issued', 'Offer issued']].map(([status, title]) => `<button type="button" class="stage-filter" data-stage="${status}" aria-pressed="${controls.querySelector('[name=filter_status]').value === status}">${title} <strong>${data.applicants.filter(row => !status || row.application.status === status).length}</strong></button>`).join('');
        $('#applicantCount').textContent = `${rows.length} matching ${rows.length === 1 ? 'application' : 'applications'}`;
        $('#applicantList').innerHTML = visible.map(({ application: a, student: s }) => `<article class="portal-card applicant-card"><div class="applicant-identity"><label class="applicant-select"><input type="checkbox" aria-label="Select ${escapeHtml(s.name)}" data-id="${a.id}" ${selected.has(a.id) ? 'checked' : ''}></label><span class="candidate-avatar" aria-hidden="true">${escapeHtml(s.name.split(' ').map(part => part[0]).slice(0, 2).join(''))}</span><div><h2>${escapeHtml(s.name)}</h2><p class="portal-meta">${escapeHtml(s.email)}</p></div></div><div class="applicant-info"><p>${escapeHtml([a.profile_snapshot?.department, a.profile_snapshot?.course, a.profile_snapshot?.graduation_year ? 'Class of ' + a.profile_snapshot.graduation_year : ''].filter(Boolean).join(' / ') || 'No saved academic profile')}</p><p class="portal-meta">Applied ${escapeHtml(dateText(a.applied_at))}</p></div><div class="applicant-card-actions">${statusBadge(a.status)}<a class="portal-button" href="review.html?id=${a.id}">Review application</a></div></article>`).join('') || '<div class="portal-empty"><h2>No applicants in this view</h2><p>Clear filters to view all applications. New submissions will appear here.</p></div>';
        $('#applicantList').insertAdjacentHTML('beforeend', `<div class="portal-row applicant-pagination"><button id="previousApplicants" type="button" class="portal-button secondary" ${page === 0 ? 'disabled' : ''}>Previous</button><span>Page ${page + 1} of ${Math.max(1, Math.ceil(rows.length / size))}</span><button id="nextApplicants" type="button" class="portal-button secondary" ${(page + 1) * size >= rows.length ? 'disabled' : ''}>Next</button></div>`);
        $('#previousApplicants').onclick = () => { page--; render(); }; $('#nextApplicants').onclick = () => { page++; render(); };
        $('#applicantList').querySelectorAll('[data-id]').forEach(input => input.addEventListener('change', () => { if (input.checked && selected.size >= 100) { input.checked = false; message('Select up to 100 applicants per update.', true); } else if (input.checked) selected.add(input.dataset.id); else selected.delete(input.dataset.id); selection(); }));
        $('#applicantStages').querySelectorAll('[data-stage]').forEach(button => button.onclick = () => { controls.querySelector('[name=filter_status]').value = button.dataset.stage; page = 0; selected.clear(); render(); });
        selection();
    }
    controls.addEventListener('input', event => { if (['search', 'filter_status', 'year', 'department'].includes(event.target.name)) { page = 0; selected.clear(); render(); } });
    $('#applicantFilters').onsubmit = event => event.preventDefault();
    $('#applicantFilters').onreset = () => setTimeout(() => { page = 0; selected.clear(); render(); }, 0);
    $('#clearSelection').onclick = () => { selected.clear(); render(); };
    $('#selectPage').onchange = event => { for (const row of filtered().slice(page * size, (page + 1) * size)) { if (event.target.checked && selected.size < 100) selected.add(row.application.id); else if (event.target.checked) message('Select up to 100 applicants per update.', true); else selected.delete(row.application.id); } render(); };
    $('#bulkUpdate').addEventListener('click', event => busy(event.currentTarget, async () => {
        if (!selected.size) return message('Select at least one application.', true);
        const status = bulk.querySelector('[name=bulk_status]').value;
        if (!await PortalUI.confirm({ title: 'Update selected applications', message: `Change ${selected.size} applications to ${label(status)}? ${emailOutcome('Each affected student receives an email.', 'Demo history is updated. No emails are sent.')}`, confirmText: 'Update selected' })) return;
        await apiRequest(`/api/admin/jobs/${id}/bulk-status`, { method: 'POST', body: JSON.stringify({ ids: [...selected], status, note: bulk.querySelector('[name=bulk_note]').value }) });
        data = await apiRequest(`/api/admin/jobs/${id}/applications`); selected.clear(); bulk.querySelector('[name=bulk_note]').value = ''; render(); message('Selected applications updated.');
    }));
    $('#exportApplicants').addEventListener('click', event => busy(event.currentTarget, async () => {
        await apiRequest(`/api/admin/jobs/${id}/export-audit`, { method: 'POST' });
        const cell = value => '"' + String(value ?? '').replace(/^[\s=+@-]/, "'$&").replaceAll('"', '""') + '"';
        const csv = [['Name', 'Email', 'Department', 'Graduation year', 'Status', 'Applied at'], ...filtered().map(({ student: s, application: a }) => [s.name, s.email, a.profile_snapshot?.department, a.profile_snapshot?.graduation_year, a.status, a.applied_at])].map(row => row.map(cell).join(',')).join('\r\n');
        const link = document.createElement('a'); const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' })); link.href = url; link.download = 'applicants.csv'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); message('Applicant export downloaded. Keep student data private.');
    })); render();
});
