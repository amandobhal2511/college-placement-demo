window.PortalUI = (() => {
    let requests = 0;
    let submittedForm;
    document.addEventListener('submit', event => {
        if (event.target.getAttribute('aria-busy') === 'true') { event.preventDefault(); event.stopImmediatePropagation(); return; }
        submittedForm = event.target;
        // Native events may run microtasks between capture and target listeners.
        setTimeout(() => { submittedForm = null; }, 0);
    }, true);
    function start() {
        let bar = document.getElementById('networkProgress');
        if (!bar) { bar = document.createElement('div'); bar.id = 'networkProgress'; bar.className = 'ui-progress'; bar.setAttribute('role', 'progressbar'); bar.setAttribute('aria-label', 'Loading'); document.body.append(bar); }
        requests++; bar.hidden = false;
        const form = submittedForm;
        const button = form?.querySelector('[type=submit]');
        const restore = button ? loading(button) : () => {};
        if (form) form.setAttribute('aria-busy', 'true');
        return () => { requests--; if (!requests) bar.hidden = true; restore(); form?.removeAttribute('aria-busy'); };
    }
    function loading(button) {
        const disabled = button.disabled;
        button.disabled = true; button.classList.add('ui-loading'); button.setAttribute('aria-busy', 'true');
        return () => { button.disabled = disabled; button.classList.remove('ui-loading'); button.removeAttribute('aria-busy'); };
    }
    async function busy(button, work) {
        if (button.disabled) return;
        const restore = loading(button);
        try { return await work(); } finally { restore(); }
    }
    function notify(text, error = false) {
        let box = document.getElementById('uiNotice');
        if (!box) { box = document.createElement('div'); box.id = 'uiNotice'; box.className = 'ui-notice'; box.setAttribute('role', 'status'); const form = document.querySelector('form'); if (form) form.prepend(box); else document.body.append(box); }
        box.textContent = text; box.classList.toggle('is-error', error); box.hidden = false;
    }
    function confirm({ title = 'Please confirm', message, confirmText = 'Continue', danger = false, reason = false, notice = false, success = false }) {
        return new Promise(resolve => {
            const dialog = document.createElement('dialog'); dialog.className = 'ui-dialog';
            const heading = document.createElement('h2'); heading.id = 'uiDialogTitle'; heading.textContent = title;
            const text = document.createElement('p'); text.id = 'uiDialogDescription'; text.textContent = message;
            dialog.setAttribute('aria-describedby', text.id);
            if (success) { dialog.classList.add('ui-dialog-success'); const icon = document.createElement('span'); icon.className = 'ui-success-icon'; icon.setAttribute('aria-hidden', 'true'); icon.textContent = '\u2713'; dialog.append(icon); }
            dialog.setAttribute('aria-labelledby', heading.id);
            const form = document.createElement('form'); form.method = 'dialog';
            let input;
            if (reason) { const label = document.createElement('label'); label.className = 'ui-field'; label.textContent = 'Reason (required)'; input = document.createElement('textarea'); input.name = 'reason'; input.required = true; input.maxLength = 2000; label.append(input); form.append(label); }
            const actions = document.createElement('div'); actions.className = 'ui-actions';
            const cancel = document.createElement('button'); cancel.type = 'button'; cancel.className = 'ui-button secondary'; cancel.textContent = 'Cancel'; cancel.addEventListener('click', () => dialog.close('cancel'));
            const accept = document.createElement('button'); accept.type = 'submit'; accept.className = 'ui-button' + (danger ? ' danger' : ''); accept.textContent = confirmText;
            if (!notice) actions.append(cancel); actions.append(accept); form.append(actions);
            form.addEventListener('submit', event => { event.preventDefault(); if (input && !input.value.trim()) { input.setCustomValidity('Enter a reason.'); input.reportValidity(); return; } dialog.close('confirm'); });
            input?.addEventListener('input', () => input.setCustomValidity(''));
            dialog.append(heading, text, form); document.body.append(dialog);
            dialog.addEventListener('close', () => { const result = dialog.returnValue === 'confirm' ? input?.value.trim() || true : false; dialog.remove(); resolve(result); }, { once: true });
            dialog.showModal(); (notice ? accept : cancel).focus();
        });
    }
    const alert = message => confirm({ title: 'Doon University Placement Portal', message, confirmText: 'OK', notice: true });
    return { start, loading, busy, notify, confirm, alert };
})();
