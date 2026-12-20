import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const require = createRequire(import.meta.url);
const web = 'http://127.0.0.1:3187';
const api = 'http://127.0.0.1:4187';
const children = [];
async function serve(args, url, env = {}) {
  const child = spawn(process.execPath, args, {
    env: { PATH: process.env.PATH, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  children.push(child);
  let log = '';
  for (const stream of [child.stdout, child.stderr])
    stream.on('data', (chunk) => {
      log += chunk;
    });
  for (let i = 0; i < 100 && child.exitCode === null; i++) {
    await delay(100);
    if (!log.includes('Ready in') && !log.includes('API listening')) continue;
    const res = await fetch(url).catch(() => null);
    if (res?.ok) return res;
  }
  throw new Error(log || 'Local server startup failed');
}

let browser;
try {
  const health = await serve(
    ['-r', './tests/providers.cjs', 'apps/api/dist/main.js'],
    api + '/health',
    {
      PORT: '4187',
      BIND_HOST: '127.0.0.1',
      CORS_ORIGINS: web,
      RESEND_API_KEY: 'fixture',
      CONTACT_TO: 'owner@example.org',
      CONTACT_FROM: 'sender@example.org',
    },
  );
  const home = await serve(
    [require.resolve('next/dist/bin/next'), 'start', 'apps/web', '-H', '127.0.0.1', '-p', '3187'],
    web,
  );
  for (const res of [health, home]) {
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  }
  assert.equal(home.headers.get('x-frame-options'), 'DENY');
  assert.match(home.headers.get('content-security-policy-report-only'), /frame-ancestors 'none'/);
  assert.match(health.headers.get('access-control-expose-headers'), /retry-after/i);
  console.log('PASS health and response headers');
  browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || undefined });
  const errors = [];
  async function open(options) {
    const page = await browser.newPage(options);
    page.setDefaultTimeout(8000);
    page.on('pageerror', (err) => errors.push(err.message));
    await page.route('**/*', (route) => {
      const origin = new URL(route.request().url()).origin;
      if (origin === api || origin === web) return route.continue();
      errors.push('Unexpected request to ' + origin);
      return route.abort();
    });
    await page.goto(web);
    return page;
  }
  const staticPage = await open({ javaScriptEnabled: false });
  assert.equal(await staticPage.locator('form').count(), 0);
  assert.equal((await staticPage.locator('#contact a[href^="mailto:"]').count()) > 0, true);
  assert(
    await staticPage.locator('h1,h2,article').evaluateAll((nodes) =>
      nodes.every((node) => {
        for (let el = node; el; el = el.parentElement)
          if (getComputedStyle(el).opacity === '0') return false;
        return true;
      }),
    ),
  );
  await staticPage.close();
  console.log('PASS static content and safe pre-hydration contact');

  const p = await open({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    reducedMotion: 'reduce',
  });
  await p.locator('form').waitFor();
  await p.getByText('17', { exact: true }).first().waitFor();
  assert.equal(await p.locator('form').getAttribute('method'), 'post');
  const menu = p.getByLabel('Toggle menu');
  await menu.tap();
  await p.keyboard.press('Escape');
  await p.locator('header li a:visible').first().waitFor({ state: 'hidden' });
  assert.equal(await menu.getAttribute('aria-expanded'), 'false');
  assert(await menu.evaluate((el) => el === document.activeElement));
  await menu.tap();
  await p.locator('header li a:visible').last().tap();
  await p.waitForURL(web + '/#contact');
  const submit = p.locator('button[type=submit]');
  const feedback = p.locator('form [role=status]');
  const name = p.locator('#name'),
    email = p.locator('#email'),
    message = p.locator('#message');
  let requests = 0;
  p.on('request', (r) => {
    if (r.method() === 'POST') requests++;
  });
  await name.fill(' A ');
  await email.fill('bad');
  await message.fill('test');
  await submit.tap();
  await p.locator('#name-error').waitFor();
  assert.equal(await p.locator('[aria-invalid=true]').count(), 3);
  assert.equal(requests, 0);
  assert(await name.evaluate((el) => el === document.activeElement));
  await name.fill('QA');
  await email.fill('user@example.org');
  await message.fill('Regression check');
  for (const [status, body, expected] of [
    [200, '<html>', /could not be confirmed/],
    [503, '{}', /could not be confirmed/],
    [429, '{}', /24 seconds/],
  ]) {
    await p.route(api + '/contact', (route) =>
      route.fulfill({
        status,
        body,
        headers: {
          'access-control-allow-origin': web,
          'access-control-expose-headers': 'Retry-After',
          'retry-after': '24',
        },
      }),
    );
    const done = p.waitForResponse(api + '/contact');
    await submit.tap();
    await done;
    await p.getByText(expected).waitFor();
    assert.equal(await message.inputValue(), 'Regression check');
    await p.unroute(api + '/contact');
  }
  const sent = p.waitForResponse(api + '/contact');
  await submit.tap();
  assert.equal((await sent).status(), 201);
  await p.getByText(/Thanks for reaching out/).waitFor();
  assert.equal(await message.inputValue(), '');
  assert.equal(await feedback.count(), 1);
  // One successful submission above. The existing three-attempt guard still applies.
  const post = (data) =>
    fetch(api + '/contact', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: web },
      body: JSON.stringify(data),
    });
  const payload = { name: 'QA', email: 'qa@example.org', message: 'Local fixture' };
  assert.equal((await post({ ...payload, message: '   ' })).status, 400);
  assert.equal((await post({ ...payload, company: 'honeypot' })).status, 201);
  const limited = await post(payload);
  assert.equal(limited.status, 429);
  assert(Number(limited.headers.get('retry-after')) > 0);
  console.log(
    'PASS mobile navigation, validation, draft retention, retry and live local API acknowledgement',
  );
  const role = await p.locator('#top .gradient-text').innerText();
  await p.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
  for (const width of [320, 390, 768, 1024, 1280, 1440]) {
    await p.setViewportSize({ width, height: 860 });
    await p.waitForTimeout(180);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), width);
    assert.equal(await p.locator('canvas').count(), 0);
    if (width === 390 || width === 768 || width === 1440) {
      const violations = await p.evaluate(async () =>
        (await window.axe.run()).violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
      );
      assert.deepEqual(violations, []);
      console.log('PASS axe', width);
    }
  }
  await p.waitForTimeout(2800);
  assert.equal(await p.locator('#top .gradient-text').innerText(), role);
  await p.locator('pre').focus();
  assert(await p.locator('pre').evaluate((el) => el === document.activeElement));
  for (const a of await p.locator('nav li a').all()) {
    await a.click();
    await p.waitForURL(web + '/' + (await a.getAttribute('href')));
  }
  await p.locator('nav a[href="#top"]').click();
  await p.locator('nav a[href="#top"][aria-current=location]').waitFor();
  assert.equal(await p.locator('nav li [aria-current]').count(), 0);
  assert.equal(await p.locator('#projects article[data-cursor]').count(), 0);
  assert(
    await p.evaluate(() =>
      [...document.links].every(
        (a) => !a.hash || a.origin !== location.origin || document.getElementById(a.hash.slice(1)),
      ),
    ),
  );
  console.log('PASS widths, reduced motion, keyboard region, navigation and project affordances');
  await p.close();
  const mouse = await open({ viewport: { width: 640, height: 850 } });
  await mouse.locator('form').waitFor();
  for (const width of [640, 767, 768, 1440, 640]) {
    await mouse.setViewportSize({ width, height: 850 });
    await mouse.waitForTimeout(250);
    await mouse.mouse.move(120, (width % 100) + 60);
    if (width >= 768) await mouse.locator('.custom-cursor').waitFor();
    assert.equal(
      await mouse.evaluate(() => getComputedStyle(document.body).cursor === 'none'),
      width >= 768,
    );
    if (width === 1440) {
      await mouse.locator('canvas').waitFor();
      await mouse.emulateMedia({ reducedMotion: 'reduce' });
      await mouse.locator('canvas').waitFor({ state: 'detached' });
      await mouse.emulateMedia({ reducedMotion: 'no-preference' });
    }
    if (width < 768) assert.equal(await mouse.locator('canvas').count(), 0);
  }
  assert.deepEqual(errors, []);
  console.log('PASS cursor, WebGL, dynamic resize and preference changes');
} finally {
  await browser?.close();
  for (const child of children) child.kill();
}
