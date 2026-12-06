import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

for (const file of ['verify-email.js', 'verify-reset-otp.js']) {
  test(file + ': countdown stops at expiry and restarts only after successful resend', async () => {
    const timers = new Map();
    let nextId = 0;
    let resend;
    let failResend = false;
    let requests = 0;
    const timerText = { textContent: 'Resend code in 01:00', style: {} };
    const resendLink = { style: {}, addEventListener: (_type, listener) => { resend = listener; } };
    const send = async () => { requests++; if (failResend) throw new Error('Temporary failure'); };
    const source = await readFile(new URL('../../frontend/js/' + file, import.meta.url), 'utf8');
    runInNewContext(source, {
      document: {
        addEventListener: (_type, listener) => listener(),
        getElementById: id => ({ timerText, resendLink })[id] || null,
        querySelectorAll: () => [],
      },
      localStorage: { getItem: () => 'fixture@example.test' },
      authApi: { resendOtp: send, forgotPassword: send },
      PortalUI: { alert: async () => {} },
      setInterval: (callback, delay) => {
        assert.equal(delay, 1000);
        timers.set(++nextId, callback);
        return nextId;
      },
      clearInterval: id => timers.delete(id),
    });
    const tick = count => {
      for (let i = 0; i < count; i++) for (const callback of [...timers.values()]) callback();
    };
    assert.equal(timers.size, 1);
    tick(59);
    assert.equal(timerText.textContent, 'Resend code in 00:01');
    tick(1);
    assert.equal(timers.size, 0, 'Expired countdown must release its interval');
    assert.equal(timerText.style.display, 'none');
    assert.equal(resendLink.style.display, 'inline');
    tick(20);
    assert.equal(timers.size, 0);

    failResend = true;
    await resend({ preventDefault() {} });
    assert.equal(timers.size, 0, 'Failed resend must remain available for retry');
    assert.equal(resendLink.style.display, 'inline');

    failResend = false;
    await resend({ preventDefault() {} });
    assert.equal(timers.size, 1);
    assert.equal(timerText.textContent, 'Resend code in 01:00');
    assert.equal(timerText.style.display, 'inline');
    assert.equal(resendLink.style.display, 'none');
    tick(10);
    assert.equal(timerText.textContent, 'Resend code in 00:50');
    // A second successful completion must replace, not stack, the interval.
    await resend({ preventDefault() {} });
    assert.equal(timers.size, 1);
    tick(60);
    assert.equal(timers.size, 0);
    assert.equal(requests, 3);
  });
}
