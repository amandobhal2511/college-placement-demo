const $ = selector => document.querySelector(selector);
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const label = value => String(value ?? '').replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase());
const dateText = value => value ? new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true }) + ' IST (UTC+05:30)' : 'Deadline not specified';
const statusBadge = status => `<span class="portal-badge">${escapeHtml(label(status))}</span>`;
const statuses = ['pending', 'under_review', 'shortlisted', 'interview', 'selected', 'offer_issued', 'offer_accepted', 'joined', 'rejected', 'withdrawn', 'offer_declined', 'cancelled'];
const queryId = () => new URLSearchParams(location.search).get('id');
const message = (text, error = false) => {
    const box = $('#portalMessage');
    box.replaceChildren();
    if (text) { const content = document.createElement('span'); content.textContent = text; box.append(content); }
    box.classList.toggle('portal-feedback', Boolean(text && text !== 'Loading...'));
    if (text && text !== 'Loading...') { const close = document.createElement('button'); close.type = 'button'; close.className = 'feedback-dismiss'; close.setAttribute('aria-label', 'Dismiss message'); close.textContent = 'Close'; close.onclick = () => { box.hidden = true; }; box.append(close); }
    box.classList.toggle('is-error', error);
    box.hidden = !text;
};
async function busy(button, work) {
    try { return await PortalUI.busy(button, work); } catch (error) { message(error.message, true); }
}
async function portalPage(work) {
    const skeleton = document.createElement('div'); skeleton.className = 'ui-skeleton'; skeleton.setAttribute('aria-label', 'Loading page'); $('#portalMessage')?.after(skeleton);
    try {
        const user = await window.sessionReady;
        if (!user) return;
        document.querySelectorAll('.sidebar-user-name, .user-name').forEach(el => el.textContent = user.name);
        document.querySelectorAll('.sidebar-user-avatar, .user-avatar, .mobile-user-avatar').forEach(el => el.textContent = user.name.split(' ').map(p => p[0]).slice(0, 2).join(''));
        $('#mobileMenuBtn')?.addEventListener('click', () => {
            const open = $('#sidebar').classList.toggle('open');
            $('#sidebarOverlay')?.classList.toggle('show', open);
            $('#mobileMenuBtn').setAttribute('aria-expanded', String(open));
        });
        $('#sidebarOverlay')?.addEventListener('click', () => {
            $('#sidebar').classList.remove('open');
            $('#sidebarOverlay').classList.remove('show');
            $('#mobileMenuBtn').setAttribute('aria-expanded', 'false');
        });
        document.querySelectorAll('[data-logout]').forEach(button => button.addEventListener('click', () => busy(button, async () => {
            await authApi.logout(); location.href = 'login.html';
        })));
        const nav = document.querySelector('.sidebar-nav');
        const shortcuts = user.role === 'admin' ? [] : [['dashboard.html#saved', 'Saved jobs']];
        if (nav) for (const [href, title] of shortcuts) {
            if (!nav.querySelector(`a[href="${href}"]`)) { const link = document.createElement('a'); link.href = href; link.className = 'sidebar-link'; link.textContent = title; nav.append(link); }
        }
        await work(user);
        if ($('#portalMessage').textContent === 'Loading...') message('');
    } catch (error) { message(`${error.message} Reload the page to retry.`, true); }
    finally { skeleton.remove(); }
}

function dashboardViews(defaultView) {
    const panels = [...document.querySelectorAll('[data-dashboard-panel]')];
    function show(focus = false) {
        const selected = panels.find(panel => '#' + panel.id === location.hash)?.id || defaultView;
        panels.forEach(panel => { panel.hidden = panel.id !== selected; });
        document.querySelectorAll('[data-view]').forEach(link => { if (link.dataset.view === selected) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current'); });
        const sideLinks = [...document.querySelectorAll('.sidebar-nav a')];
        const active = sideLinks.find(link => new URL(link.href).pathname === location.pathname && new URL(link.href).hash === '#' + selected) || sideLinks.find(link => new URL(link.href).pathname === location.pathname && !new URL(link.href).hash);
        sideLinks.forEach(link => { link.classList.toggle('active', link === active); if (link === active) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current'); });
        if (focus) {
            document.getElementById(selected)?.querySelector('h2')?.focus({ preventScroll: true });
            $('#sidebar')?.classList.remove('open'); $('#sidebarOverlay')?.classList.remove('show'); $('#mobileMenuBtn')?.setAttribute('aria-expanded', 'false');
        }
    }
    window.addEventListener('hashchange', () => show(true)); show();
}

function dateTimeField(name, title, value = '', required = false) {
    const local = value ? new Date(new Date(value).getTime() + 330 * 60000).toISOString() : '';
    const hour = local ? Number(local.slice(11, 13)) : 9;
    return `<fieldset class="portal-criterion portal-datetime" data-datetime="${name}"><legend>${escapeHtml(title)} — IST</legend><div class="portal-time">${field(name + '_date', 'Date', 'date', local.slice(0, 10), required, 'aria-label="' + escapeHtml(title) + ' date"')}${selectField(name + '_hour', title + ' hour', Array.from({ length: 12 }, (_, i) => String(i + 1)), String(hour % 12 || 12))}${selectField(name + '_minute', title + ' minute', Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0')), local ? local.slice(14, 16) : '00')}${selectField(name + '_period', title + ' AM/PM', ['AM', 'PM'], hour >= 12 ? 'PM' : 'AM')}</div><p class="portal-meta">Indian Standard Time (UTC+05:30). Students see the full date and time.</p></fieldset>`.replaceAll('>' + escapeHtml(title) + ' hour<', '>Hour<').replaceAll('>' + escapeHtml(title) + ' minute<', '>Minute<').replaceAll('>' + escapeHtml(title) + ' AM/PM<', '>AM/PM<');
}
function dateTimeValue(form, name) {
    const value = suffix => form.querySelector(`[name="${name}_${suffix}"]`).value;
    if (!value('date')) return null;
    const hour = Number(value('hour')) % 12 + (value('period') === 'PM' ? 12 : 0);
    return new Date(`${value('date')}T${String(hour).padStart(2, '0')}:${value('minute')}:00+05:30`).toISOString();
}
function opportunityDetails(job) {
    const d = job.details || {};
    return `<dl class="portal-profile-summary">${Object.entries({ 'Expected salary': salaryText(job), Vacancies: d.vacancies, 'Graduation batches': d.graduation_years?.join(', '), 'Duration': d.duration || d.internship_duration, 'Expected joining date': d.joining_date, 'Selection rounds': d.selection_rounds, 'Service agreement': d.service_agreement }).filter(([, value]) => value).map(([name, value]) => `<div><dt>${escapeHtml(name)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>`;
}
function jobCard(job, admin = false) {
    const result = job.eligibilityResult;
    return `<article class="portal-card job-card"><div class="portal-row"><span class="portal-eyebrow">${escapeHtml(job.company_name)}</span>${statusBadge(job.effective_status || job.status)}</div>
      <h3><a href="${admin ? 'job-editor' : 'job'}.html?id=${job.id}">${escapeHtml(job.title)}</a></h3>
      <p>${escapeHtml([job.location, job.work_mode, job.job_type].filter(Boolean).join(' · '))}</p>
      <p class="portal-meta">Deadline: ${escapeHtml(dateText(job.application_deadline))}</p>
      ${admin && Number.isInteger(job.application_count) ? `<p class="portal-meta">${job.application_count} ${job.application_count === 1 ? 'application' : 'applications'}${job.pending_applications ? ` &middot; <strong>${job.pending_applications} new to review</strong>` : ''}</p>` : ''}
      ${result ? `<p class="${result.canApply ? 'portal-success' : 'portal-meta'}">${escapeHtml(result.canApply ? 'You can apply' : result.reasons.join(' '))}</p>` : ''}
      <div class="portal-actions"><a class="portal-button" href="${admin ? 'job-editor' : 'job'}.html?id=${job.id}">${admin ? 'Edit job' : 'View details'}</a>${admin ? `<a class="portal-button secondary" href="applicants.html?id=${job.id}">Applicants</a>` : ''}</div></article>`;
}
function field(name, title, type = 'text', value = '', required = false, extra = '') {
    return `<label class="portal-field">${title}<input name="${name}" type="${type}" value="${escapeHtml(value)}" ${required ? 'required' : ''} ${extra}></label>`;
}
function selectField(name, title, values, selected = '', required = false) {
    return `<label class="portal-field">${title}<select name="${name}" aria-label="${escapeHtml(title)}" ${required ? 'required' : ''}>${values.map(value => { const [id, name] = Array.isArray(value) ? value : [value, label(value)]; return `<option value="${escapeHtml(id)}" ${id === selected ? 'selected' : ''}>${escapeHtml(name)}</option>`; }).join('')}</select></label>`;
}
async function academicFields(container, initial = {}, required = true) {
    container.innerHTML = selectField('department_id', 'Department', [['', 'Select department']], '', required) + selectField('course_id', 'Course', [['', required ? 'Select course' : 'All courses']], '', required) + selectField('specialization_id', 'Specialization (optional)', [['', 'All specializations']]);
    const dept = container.querySelector('[name=department_id]');
    const course = container.querySelector('[name=course_id]');
    const spec = container.querySelector('[name=specialization_id]');
    const fill = (select, rows, placeholder, value) => { select.innerHTML = `<option value="">${placeholder}</option>` + rows.map(row => `<option value="${row.id}">${escapeHtml(row.name)}</option>`).join(''); select.value = value || ''; };
    const refs = await apiRequest('/api/academics');
    if (!refs.departments.length) message('No academic options are available yet. Please contact the placement office.');
    // Course-only or specialization-only API criteria still need their parents in the cascading editor.
    if ((!initial.department_id && initial.course_id) || (initial.specialization_id && !initial.course_id)) {
        outer: for (const department of refs.departments) {
            const data = await apiRequest('/api/academics?department_id=' + department.id);
            for (const candidate of data.courses) {
                if (candidate.id === initial.course_id) { initial = { ...initial, department_id: department.id }; break outer; }
                if (!initial.course_id && initial.specialization_id) {
                    const data = await apiRequest(`/api/academics?department_id=${department.id}&course_id=${candidate.id}`);
                    if (data.specializations.some(s => s.id === initial.specialization_id)) { initial = { ...initial, department_id: department.id, course_id: candidate.id }; break outer; }
                }
            }
        }
    }
    fill(dept, refs.departments, 'Select department', initial.department_id);
    let generation = 0;
    async function load(courseValue = '', specValue = '') {
        const current = ++generation;
        fill(course, [], required ? 'Select course' : 'All courses'); fill(spec, [], 'All specializations');
        course.disabled = spec.disabled = true;
        if (!dept.value) return;
        const data = await apiRequest('/api/academics?' + new URLSearchParams({ department_id: dept.value, ...(courseValue ? { course_id: courseValue } : {}) }));
        if (current !== generation) return;
        fill(course, data.courses, required ? 'Select course' : 'All courses', courseValue);
        fill(spec, data.specializations, 'All specializations', specValue);
        course.disabled = false; spec.disabled = !courseValue;
    }
    dept.addEventListener('change', () => load().catch(error => message(error.message, true)));
    course.addEventListener('change', () => load(course.value).catch(error => message(error.message, true)));
    await load(initial.course_id, initial.specialization_id);
}
function academicValues(container) {
    return Object.fromEntries(['department_id', 'course_id', 'specialization_id'].map(name => [name, container.querySelector(`[name=${name}]`).value || null]));
}

function profileSummaryMarkup(summary) {
    if (!summary) return '<p>Historical profile details were not saved with this application.</p>';
    const labels = { name: 'Name', email: 'Email', department: 'Department', course: 'Course', specialization: 'Specialization', graduation_year: 'Graduation year', student_roll_no: 'Student Roll No.', student_id: 'Student ID', github_url: 'GitHub URL', phone: 'Phone', linkedin_url: 'LinkedIn URL', portfolio_url: 'Portfolio URL' };
    const optional = ['specialization', 'github_url', 'phone', 'linkedin_url', 'portfolio_url'];
    return '<dl class="portal-profile-summary">' + Object.entries(labels).filter(([key]) => !optional.includes(key) || summary[key]).map(([key, title]) => `<div><dt>${title}</dt><dd>${escapeHtml(summary[key] ?? 'Not supplied')}</dd></div>`).join('') + '</dl>';
}
async function downloadApplicationResume(application) {
    const response = await apiResponse(`/api/applications/${application.id}/resume`);
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a'); link.href = url; link.download = application.resume_filename || 'resume.pdf'; document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function salaryText(job) {
    const d = job.details || {};
    const amount = job.expected_salary ?? job.salary_min ?? job.salary_max;
    if (amount == null || amount === '') return 'Not specified';
    const legacyRange = job.salary_min != null && job.salary_max != null && Number(job.salary_min) !== Number(job.salary_max);
    const period = { year: 'per year (full time)', month: 'per month', stipend_month: 'monthly stipend', hour: 'per hour' }[d.salary_period] || '';
    return `${d.currency || 'INR'} ${Number(amount).toLocaleString('en-IN')}${legacyRange ? ' - ' + Number(job.salary_max).toLocaleString('en-IN') + ' (original range)' : ''} ${period}`.trim();
}
