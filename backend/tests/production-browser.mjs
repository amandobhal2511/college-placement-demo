import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { setup } from './helpers.js';

const frontendPort = 18085;
process.env.NODE_ENV = 'production';
process.env.FRONTEND_URL = 'http://127.0.0.1:' + frontendPort;
const ctx = await setup({ port: frontendPort });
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
  const response = await page.goto(ctx.origin + '/');
  assert.equal(response.status(), 200);
  assert.equal(response.request().redirectedFrom(), null);
  assert.equal(page.url(), ctx.origin + '/');
  assert.match(response.headers()['content-security-policy'], /script-src 'self'/);
  await page.getByRole('heading', { name: 'Your next opportunity. One place to begin.' }).waitFor();
  await page.locator('#placements').waitFor({ state: 'visible' });
  await page.locator('#departmentPreview').waitFor({ state: 'visible' });
  await page.locator('#recruiterShowcase').waitFor({ state: 'visible' });
  assert.equal(await page.locator('#editionPortraits img').count(), 3);
  assert.equal(await page.locator('#studentRegister img').count(), 10);
  assert.deepEqual(await page.locator('.company-total').allTextContents(), ['6', '5', '2', '1']);
  assert.equal(await page.getByText('Illustrative Data', { exact: true }).count(), 1);
  assert.equal(await page.locator('.department-row').count(), 8);
  assert.equal(await page.locator('#logoShelf img').count(), 12);
  const manifest = await page.request.get(ctx.origin + '/assets/placements/showcase.json');
  assert.equal(manifest.status(), 200);
  assert.match(manifest.headers()['content-type'], /application\/json/);
  await page.screenshot({ path: artifacts + '/landing-production-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Toggle navigation' }).click();
  await page.locator('#navLinks').getByRole('link', { name: 'How it works' }).click();
  assert.equal(await page.getByRole('button', { name: 'Toggle navigation' }).getAttribute('aria-expanded'), 'false');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.screenshot({ path: artifacts + '/landing-production-mobile.png', fullPage: true });
  await page.getByRole('button', { name: 'Amazon, 5 associations' }).click();
  assert.equal(await page.locator('#studentRegister img').count(), 5);
  await page.getByRole('button', { name: 'Computer Science, 2 illustrative placements' }).click();
  assert.equal(await page.locator('#departmentCount').textContent(), '2');
  await page.getByRole('button', { name: 'Explore recruiter directory' }).click();
  assert.equal(await page.locator('#additionalLogos img').count(), 16);
  assert.equal(await page.locator('#recruiterPanel').evaluate(panel => panel.inert), false);
  await page.getByRole('link', { name: 'Create your account', exact: true }).click();
  await page.waitForURL(ctx.origin + '/pages/signup.html');
  await page.getByLabel('Email', { exact: true }).fill('pilot.tester@gmail.com');
  assert.equal(await page.getByLabel('Email', { exact: true }).evaluate(input => input.checkValidity()), true);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.screenshot({ path: artifacts + '/signup-generic-email-mobile.png', fullPage: true });
  // The public showcase exposes only the curated images and manifest.
  for (const asset of ['/review-placements/placements.json', '/review-placements/departments-illustrative.json',
    '/review-placements/recruiters.json', '/assets/placements/originals/placements-2025.jpg',
    '/assets/placements/source/placements-2025.jpg', '/assets/placements/crop-coordinates.json']) {
    assert.equal((await page.request.get(ctx.origin + asset)).status(), 404);
  }
  await page.goto(ctx.origin + '/');
  await page.locator('.hero-actions').getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.waitForURL(ctx.origin + '/pages/login.html');
  await page.locator('#loginForm').waitFor({ state: 'visible' });
  assert.equal(await page.locator('.demo-banner, .demo-entrance, #resetDemo, [data-demo-role]').count(), 0);
  await page.route('**/public/config', route => route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
  await page.reload();
  await page.getByRole('alert').filter({ hasText: 'Unable to connect to the portal' }).waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS: Production CSP, public placement assets, interactive analytics, mobile navigation and generic-email signup UI.');
} finally { await browser?.close(); await ctx.close(); }
