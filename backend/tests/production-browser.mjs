import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { setup } from './helpers.js';

process.env.NODE_ENV = 'production';
process.env.FRONTEND_URL = 'https://portal.example.test';
const ctx = await setup();
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => { if (msg.type() === 'error' && /Content Security Policy|Refused to execute|Refused to load/i.test(msg.text())) errors.push(msg.text()); });
  // Fonts are cosmetic; this check remains independent of an external font CDN.
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ contentType: 'text/css', body: '' }));
  const artifacts = fileURLToPath(new URL('../../test-results/', import.meta.url));
  await mkdir(artifacts, { recursive: true });
  const response = await page.goto(ctx.origin + '/pages/index.html');
  assert.match(response.headers()['content-security-policy'], /script-src 'self'/);
  await page.getByRole('heading', { name: 'Your next opportunity. One place to begin.' }).waitFor();
  await page.screenshot({ path: artifacts + '/landing-production-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Toggle navigation' }).click();
  await page.locator('#navLinks').getByRole('link', { name: 'How it works' }).click();
  assert.equal(await page.getByRole('button', { name: 'Toggle navigation' }).getAttribute('aria-expanded'), 'false');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.screenshot({ path: artifacts + '/landing-production-mobile.png', fullPage: true });
  await page.getByRole('link', { name: 'Create your account', exact: true }).click();
  await page.getByLabel('Email', { exact: true }).fill('pilot.tester@gmail.com');
  assert.equal(await page.getByLabel('Email', { exact: true }).evaluate(input => input.checkValidity()), true);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.screenshot({ path: artifacts + '/signup-generic-email-mobile.png', fullPage: true });
  await page.goto(ctx.origin + '/pages/login.html');
  await page.locator('#loginForm').waitFor({ state: 'visible' });
  assert.equal(await page.locator('.demo-banner, .demo-entrance, #resetDemo, [data-demo-role]').count(), 0);
  await page.route('**/public/config', route => route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
  await page.reload();
  await page.getByRole('alert').filter({ hasText: 'Unable to connect to the portal' }).waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS: Production CSP, homepage mobile menu, real feature content and generic-email signup UI.');
} finally { await browser?.close(); await ctx.close(); }
