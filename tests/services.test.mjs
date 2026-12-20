import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const nodemailer = createRequire(import.meta.url)('nodemailer');
import { Logger, ValidationPipe } from '@nestjs/common';
import { ContactService } from '../apps/api/dist/contact/contact.service.js';
import { ContactDto } from '../apps/api/dist/contact/contact.dto.js';
import { StatsService } from '../apps/api/dist/stats/stats.service.js';
import { getNavItems, siteConfig } from '../packages/content/src/index.ts';
import configure from '../apps/web/next.config.mjs';
import { sendContactMessage } from '../apps/web/lib/api.ts';

Logger.overrideLogger(false);
const config = (settings = {}) => ({ get: (key) => settings[key] });
const draft = { name: 'Test User', email: 'test@example.org', message: 'A test message <tag>' };
const resend = {
  RESEND_API_KEY: 'fixture',
  CONTACT_FROM: 'from@example.org',
  CONTACT_TO: 'to@example.org',
};

test('production build requires a bare origin', () => {
  const saved = process.env.NEXT_PUBLIC_API_URL;
  try {
    for (const url of ['', 'https://example.org/path', 'file:///tmp']) {
      process.env.NEXT_PUBLIC_API_URL = url;
      assert.throws(() => configure('phase-production-build'));
    }
    process.env.NEXT_PUBLIC_API_URL = 'https://example.org';
    assert.doesNotThrow(() => configure('phase-production-build'));
  } finally {
    if (saved === undefined) delete process.env.NEXT_PUBLIC_API_URL;
    else process.env.NEXT_PUBLIC_API_URL = saved;
  }
});

test('empty writing and disabled sections have no navigation links', () => {
  const cfg = structuredClone(siteConfig);
  cfg.writings = [];
  assert(!getNavItems(cfg).some((item) => item.id === 'writings'));
  for (const id of Object.keys(cfg.features.sections)) {
    cfg.features.sections[id] = false;
    assert(!getNavItems(cfg).some((item) => item.id === id));
  }
});

test('validation trims and enforces boundaries and unknown-field rejection', async () => {
  const pipe = new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true });
  const validate = (data) =>
    pipe.transform({ ...draft, ...data }, { type: 'body', metatype: ContactDto });
  assert.equal((await validate({ name: '  QA  ', message: 'a'.repeat(10) })).name, 'QA');
  await validate({ name: 'a'.repeat(100), message: 'a'.repeat(5000) });
  for (const invalid of [
    { name: ' A ' },
    { name: 'x'.repeat(101) },
    { email: 'invalid' },
    { message: ' '.repeat(12) },
    { message: 'x'.repeat(5001) },
    { company: 'x'.repeat(151) },
    { extra: true },
  ]) {
    await assert.rejects(validate(invalid), { status: 400 });
  }
});

test('contact client rejects ambiguous acknowledgements and timeouts without retry', async (t) => {
  for (const response of [
    new Response('html'),
    Response.json({ ok: false, message: 'failed' }),
    Response.json({ ok: true }),
    Response.json({ ok: true, message: 'ok' }, { status: 503 }),
    null,
  ]) {
    const request = t.mock.method(globalThis, 'fetch', async () => {
      if (!response) throw new Error('timeout');
      return response;
    });
    await assert.rejects(sendContactMessage(draft), /could not be confirmed/);
    assert.equal(request.mock.callCount(), 1);
    request.mock.restore();
  }
});

test('Resend requires acceptance, escapes HTML and ignores honeypot', async (t) => {
  const service = new ContactService(config(resend));
  const calls = t.mock.method(globalThis, 'fetch', async () => Response.json({ id: 'fixture' }));
  await service.send({ ...draft, company: 'robot' });
  assert.equal(calls.mock.callCount(), 0);
  assert.equal((await service.send(draft)).ok, true);
  const body = JSON.parse(calls.mock.calls[0].arguments[1].body);
  assert.equal(body.reply_to, draft.email);
  assert.match(body.html, /&lt;tag&gt;/);
  assert.deepEqual(body.to, [resend.CONTACT_TO]);
  calls.mock.mockImplementation(async () => Response.json({}));
  await assert.rejects(service.send(draft), { status: 503 });
  await assert.rejects(new ContactService(config()).send(draft), { status: 503 });
});

test('SMTP requires TLS and an accepted recipient', async (t) => {
  const service = new ContactService(
    config({ SMTP_HOST: 'smtp.example.org', SMTP_USER: 'test@example.org', SMTP_PASS: 'fixture' }),
  );
  let accepted = ['test@example.org'];
  t.mock.method(nodemailer, 'createTransport', (options) => {
    assert.equal(options.requireTLS, true);
    return {
      sendMail: async (message) => {
        assert.equal(message.replyTo, draft.email);
        return { accepted };
      },
    };
  });
  assert.equal((await service.send(draft)).ok, true);
  accepted = [];
  await assert.rejects(service.send(draft), { status: 503 });
});

test('stats coalesce calls and paginate 101 repositories', async (t) => {
  const stats = new StatsService(config());
  const calls = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert(options.signal instanceof AbortSignal);
    if (!url.includes('/repos?')) return Response.json({ public_repos: 101 });
    const count = new URL(url).searchParams.get('page') === '1' ? 100 : 1;
    return Response.json(Array(count).fill({ stargazers_count: 2, language: 'Go' }));
  });
  const results = await Promise.all(['QA', 'qa'].map((name) => stats.getGithubStats(name)));
  assert.equal(results[0].totalStars, 202);
  assert.deepEqual(results[1].topLanguages, ['Go']);
  await stats.getGithubStats('qa');
  assert.equal(calls.mock.callCount(), 3);
});

test('stats recover after upstream failure, incomplete data or timeout and can report real zero', async (t) => {
  const stats = new StatsService(config());
  let response;
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (!url.includes('/repos?')) return Response.json({ public_repos: 1 });
    if (!response) throw new Error('timeout');
    return response;
  });
  for (response of [null, new Response('', { status: 503 }), Response.json([])]) {
    await assert.rejects(stats.getGithubStats('qa'), { status: 502 });
  }
  response = Response.json([{ stargazers_count: 0 }]);
  assert.equal((await stats.getGithubStats('qa')).totalStars, 0);
});
