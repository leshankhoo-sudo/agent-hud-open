// The online copy (worker/index.js, worker/access.js): shut without a good Cloudflare Access sign-in, the
// assistant counted per person, Standard only. Run with the other tests: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { whoIs, AssistantRelay } from '../worker/index.js';
import { forgetCerts } from '../worker/access.js';
import { totals } from '../server/relayCore.js';

const TEAM = 'kyoto-group.cloudflareaccess.com', AUD = 'aud-tag-for-this-site';
const SITE = 'https://kyoto-atlas.example.workers.dev';
const enc = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');

// a key pair standing in for the Access team's, served at the team's certs address
async function team() {
  const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const pub = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const sign = async (claims, { kid = 'k1', alg = 'RS256', key = pair.privateKey } = {}) => {
    const now = Math.floor(Date.now() / 1000);
    const data = `${enc({ alg, kid, typ: 'JWT' })}.${enc({ aud: [AUD], iss: `https://${TEAM}`, email: 'Friend@Uni.edu', iat: now, exp: now + 3600, type: 'app', ...claims })}`;
    const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(data));
    return `${data}.${Buffer.from(sig).toString('base64url')}`;
  };
  return { pair, sign, certs: { keys: [{ kid: 'k1', kty: 'RSA', alg: 'RS256', n: pub.n, e: pub.e }] } };
}
// the Worker's outside world: the certs address, the site's files and the relay object (both recorded)
function world(certs) {
  const seen = { assets: [], relay: [], certs: 0 };
  const real = globalThis.fetch;
  globalThis.fetch = async (u) => {
    if (String(u) === `https://${TEAM}/cdn-cgi/access/certs`) { seen.certs++; return Response.json(certs); }
    throw new Error(`unexpected fetch ${u}`);
  };
  const env = {
    TEAM_DOMAIN: TEAM, POLICY_AUD: AUD, ALLOWED_EMAILS: 'friend@uni.edu, teacher@uni.edu',
    ASSETS: { fetch: async (r) => { seen.assets.push(new URL(r.url).pathname); return new Response('the site'); } },
    RELAY: {
      idFromName: (n) => n,
      get: (id, opts) => ({ fetch: async (r) => { seen.relay.push({ id, opts, person: r.headers.get('x-atlas-person'), path: new URL(r.url).pathname }); return Response.json({ ok: true }); } }),
    },
  };
  return { env, seen, restore: () => { globalThis.fetch = real; forgetCerts(); } };
}

test('online: before sign-in is set up, nothing is served (the page says it is private; the assistant answers 401)', async () => {
  const { env, seen, restore } = world({ keys: [] });
  try {
    for (const e of [{ ...env, TEAM_DOMAIN: '' }, { ...env, POLICY_AUD: '' }]) {
      const page = await worker.fetch(new Request(`${SITE}/`), e);
      assert.equal(page.status, 403);
      assert.match(await page.text(), /private[\s\S]*not set up/);
      const api = await worker.fetch(new Request(`${SITE}/api/assistant/status`), e);
      assert.equal(api.status, 401);
      const data = await worker.fetch(new Request(`${SITE}/data/attractions.geojson`), e);
      assert.equal(data.status, 403);
    }
    assert.deepEqual(seen.assets, []);
    assert.deepEqual(seen.relay, []);
  } finally { restore(); }
});

test('online: a good Access token opens the site and the data; the assistant is told who asked (from the token, never from the page)', async () => {
  const T = await team(), { env, seen, restore } = world(T.certs);
  try {
    const tok = await T.sign({});
    const page = await worker.fetch(new Request(`${SITE}/`, { headers: { 'cf-access-jwt-assertion': tok } }), env);
    assert.equal(page.status, 200);
    assert.equal(await page.text(), 'the site');
    // the cookie Access sets works as well
    const data = await worker.fetch(new Request(`${SITE}/data/attractions.geojson`, { headers: { cookie: `theme=dark; CF_Authorization=${tok}` } }), env);
    assert.equal(data.status, 200);
    const api = await worker.fetch(new Request(`${SITE}/api/assistant`, { method: 'POST', body: '{}', headers: { 'cf-access-jwt-assertion': tok, 'x-atlas-person': 'someone-else@x.com' } }), env);
    assert.equal(api.status, 200);
    assert.deepEqual(seen.assets, ['/', '/data/attractions.geojson']);
    assert.equal(seen.relay.length, 1);
    assert.equal(seen.relay[0].person, 'friend@uni.edu');
    assert.equal(seen.relay[0].id, 'group');
    assert.deepEqual(seen.relay[0].opts, { locationHint: 'wnam' });
    assert.equal(seen.certs, 1, 'the team\'s keys are fetched once and kept');
    const other = await worker.fetch(new Request(`${SITE}/api/other`, { headers: { 'cf-access-jwt-assertion': tok } }), env);
    assert.equal(other.status, 404);
  } finally { restore(); }
});

test('online: a token for another site, expired, from another issuer, signed with another key, unsigned or broken is refused', async () => {
  const T = await team(), other = await team(), { env, seen, restore } = world(T.certs);
  try {
    const now = Math.floor(Date.now() / 1000);
    const bad = {
      'another site': await T.sign({ aud: ['some-other-aud'] }),
      expired: await T.sign({ exp: now - 10 }),
      'another issuer': await T.sign({ iss: 'https://evil.cloudflareaccess.com' }),
      'another key': await T.sign({}, { key: other.pair.privateKey }),
      'unknown key id': await T.sign({}, { kid: 'k9' }),
      'no signature': `${enc({ alg: 'none', kid: 'k1' })}.${enc({ aud: [AUD], iss: `https://${TEAM}`, email: 'a@b.c', exp: now + 999 })}.`,
      'no email': await T.sign({ email: '' }),
      broken: 'not-a-token',
    };
    for (const [why, tok] of Object.entries(bad)) {
      const page = await worker.fetch(new Request(`${SITE}/`, { headers: { 'cf-access-jwt-assertion': tok } }), env);
      assert.equal(page.status, 403, why);
      const api = await worker.fetch(new Request(`${SITE}/api/assistant`, { method: 'POST', body: '{}', headers: { 'cf-access-jwt-assertion': tok } }), env);
      assert.equal(api.status, 401, why);
    }
    const none = await worker.fetch(new Request(`${SITE}/`), env);
    assert.equal(none.status, 403);
    assert.deepEqual(seen.assets, []);
    assert.deepEqual(seen.relay, []);
  } finally { restore(); }
});

test('online: the local test switch (LOCAL_DEV) opens only localhost, never the site\'s own address', async () => {
  const env = { LOCAL_DEV: 'yes', TEAM_DOMAIN: '', POLICY_AUD: '' };
  assert.deepEqual(await whoIs(new Request('http://localhost:8787/'), env), { email: 'local-dev' });
  assert.deepEqual(await whoIs(new Request('http://127.0.0.1:8787/'), env), { email: 'local-dev' });
  assert.deepEqual(await whoIs(new Request(`${SITE}/`), env), { error: 'setup' });
  assert.deepEqual(await whoIs(new Request('http://localhost:8787/'), { ...env, LOCAL_DEV: 'no' }), { error: 'setup' });
});

// ---------- the relay object ----------
const memBook = (rows = []) => ({
  rows,
  forDay(day, person, per) {
    const sum = (f) => { const r = rows.filter(f); return totals(r.length, r.reduce((t, e) => t + (e.usd || 0), 0), per); };
    return { today: () => sum((e) => e.day === day), person: () => sum((e) => e.day === day && e.person === person), add: (e) => { rows.push({ ...e, day, person }); } };
  },
});
const KEY = 'test-key-not-real-0123456789';
const answer = { candidates: [{ content: { role: 'model', parts: [{ text: 'Kiyomizu-dera is in Higashiyama.' }] } }], usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 100, thoughtsTokenCount: 50, totalTokenCount: 1150 }, modelVersion: 'gemini-4-hydrogen' };
const ask = (person, extra = {}) => new Request(`${SITE}/api/assistant`, { method: 'POST', headers: { 'x-atlas-person': person, ...extra.headers }, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: extra.q || 'Where is Kiyomizu-dera?' }] }], ...extra.body }) });
function relay({ rows = [], env = {}, now = Date.parse('2026-12-04T17:30:00Z') } = {}) {
  const sent = [];
  const fetchImpl = async (u, o) => { sent.push({ url: u, headers: o.headers, body: JSON.parse(o.body) }); return Response.json(answer); };
  const book = memBook(rows);
  const r = new AssistantRelay({ storage: {} }, { GEMINI_API_KEY: KEY, ...env }, { book, fetchImpl, now: () => now, sleep: async () => {} });
  return { r, sent, book };
}

test('online relay: status says it is the online copy, Standard only, with each person\'s limits and their own use today; never the key', async () => {
  const { r } = relay({ rows: [{ day: '2026-12-05', person: 'a@uni.edu', usd: 0.01 }, { day: '2026-12-05', person: 'b@uni.edu', usd: 0.02 }, { day: '2026-12-04', person: 'a@uni.edu', usd: 5 }] });
  const res = await r.fetch(new Request(`${SITE}/api/assistant/status`, { headers: { 'x-atlas-person': 'a@uni.edu' } }));
  const s = await res.json(), text = JSON.stringify(s);
  assert.equal(s.where, 'online');
  assert.equal(s.configured, true);
  assert.deepEqual(s.service_tiers, ['standard']);
  assert.equal(s.limits.max_cost_per_day, 3);
  assert.equal(s.limits.max_cost_per_person_per_day, 1);
  assert.equal(s.limits.max_requests_per_person_per_day, 60);
  // 17:30 UTC on 4 December is 01:30 on 5 December in Malaysia: the day counted is the 5th
  assert.equal(s.today.requests, 2);
  assert.equal(s.you.requests, 1);
  assert.ok(!text.includes(KEY));
});

test('online relay: the key goes only in the header to Google (never to a stand-in address online); the record says who asked; the answer carries their use today', async () => {
  const { r, sent, book } = relay({ env: { GEMINI_API_BASE: 'https://stand-in.example' } });
  const res = await r.fetch(ask('a@uni.edu'));
  assert.equal(res.status, 200);
  const j = await res.json();
  assert.match(sent[0].url, /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-4-hydrogen:generateContent$/);
  assert.equal(sent[0].headers['x-goog-api-key'], KEY);
  assert.equal(sent[0].body.serviceTier, 'standard');
  assert.ok(!JSON.stringify(sent[0].body).includes(KEY));
  assert.equal(book.rows.length, 1);
  assert.equal(book.rows[0].person, 'a@uni.edu');
  assert.equal(book.rows[0].day, '2026-12-05');
  assert.ok(!JSON.stringify(book.rows).includes('Kiyomizu') && !JSON.stringify(book.rows).includes(KEY), 'no question, answer or key in the record');
  assert.equal(j.atlasUsage.you.requests, 1);
  assert.equal(j.atlasUsage.today.requests, 1);
  assert.ok(!JSON.stringify(j).includes(KEY));
});

test('online relay: Priority is refused, even with the confirmation header, and nothing is sent', async () => {
  const { r, sent } = relay();
  const res = await r.fetch(ask('a@uni.edu', { body: { serviceTier: 'priority' }, headers: { 'x-atlas-priority-confirmed': 'yes' } }));
  assert.equal(res.status, 400);
  assert.match((await res.json()).error.message, /priority service tier is not allowed here/);
  assert.equal(sent.length, 0);
});

test('online relay: a person over their own daily limit (RM1 or 60 requests) is stopped; the others still get answers; the group\'s RM3 stops everyone', async () => {
  const day = '2026-12-05', per = 4.122961;
  const rich = [{ day, person: 'a@uni.edu', usd: 1 / per }];   // RM1 spent by a
  const { r, sent } = relay({ rows: rich });
  const a = await r.fetch(ask('a@uni.edu'));
  assert.equal(a.status, 429);
  const ja = await a.json();
  assert.equal(ja.error.kind, 'person_limit');
  assert.match(ja.error.message, /Your daily limit is reached: about RM1\.00 of RM1/);
  assert.equal(sent.length, 0);
  const b = await r.fetch(ask('b@uni.edu'));
  assert.equal(b.status, 200);
  const many = Array.from({ length: 60 }, () => ({ day, person: 'c@uni.edu', usd: 0 }));
  const c = await relay({ rows: many }).r.fetch(ask('c@uni.edu'));
  assert.equal((await c.json()).error.kind, 'person_limit');
  const group = [{ day, person: 'x@uni.edu', usd: 0.4 / per * 3 }, { day, person: 'y@uni.edu', usd: 0.6 / per * 3 }, { day, person: 'z@uni.edu', usd: 2 / per }];   // RM3 spent in all
  const d = await relay({ rows: group }).r.fetch(ask('d@uni.edu'));
  const jd = await d.json();
  assert.equal(d.status, 429);
  assert.equal(jd.error.kind, 'daily_limit');
  assert.match(jd.error.message, /group's daily limit/);
});

test('online relay: no key set yet: the page is told, and nothing is sent', async () => {
  const { r, sent } = relay({ env: { GEMINI_API_KEY: '' } });
  const s = await (await r.fetch(new Request(`${SITE}/api/assistant/status`, { headers: { 'x-atlas-person': 'a@uni.edu' } }))).json();
  assert.equal(s.configured, false);
  const res = await r.fetch(ask('a@uni.edu'));
  assert.equal(res.status, 503);
  assert.match((await res.json()).error.message, /no Gemini API key yet/);
  assert.equal(sent.length, 0);
});

test('online: signed in is not enough: only emails on the owner\'s list get in (any case, commas or new lines); an empty list lets nobody in', async () => {
  const T = await team(), { env, seen, restore } = world(T.certs);
  try {
    const other = await T.sign({ email: 'stranger@gmail.com' });
    const page = await worker.fetch(new Request(`${SITE}/`, { headers: { 'cf-access-jwt-assertion': other } }), env);
    assert.equal(page.status, 403);
    const html = await page.text();
    assert.match(html, /Not on the list/);
    assert.match(html, /stranger@gmail\.com/);
    assert.match(html, /cdn-cgi\/access\/logout/);
    const api = await worker.fetch(new Request(`${SITE}/api/assistant/status`, { headers: { 'cf-access-jwt-assertion': other } }), env);
    assert.equal(api.status, 403);
    // an email that would break the page is shown as text
    const odd = await T.sign({ email: '<script>x</script>@gmail.com' });
    assert.ok(!(await (await worker.fetch(new Request(`${SITE}/`, { headers: { 'cf-access-jwt-assertion': odd } }), env)).text()).includes('<script>x'));
    const friend = await T.sign({ email: 'Teacher@Uni.edu' });
    const listed = { ...env, ALLOWED_EMAILS: 'friend@uni.edu\n  TEACHER@uni.edu ;' };
    assert.equal((await worker.fetch(new Request(`${SITE}/`, { headers: { 'cf-access-jwt-assertion': friend } }), listed)).status, 200);
    const empty = await worker.fetch(new Request(`${SITE}/`, { headers: { 'cf-access-jwt-assertion': friend } }), { ...env, ALLOWED_EMAILS: '' });
    assert.equal(empty.status, 403);
    assert.match(await empty.text(), /Nobody is on its list yet/);
    assert.deepEqual(seen.assets, ['/']);
    assert.deepEqual(seen.relay, []);
  } finally { restore(); }
});
