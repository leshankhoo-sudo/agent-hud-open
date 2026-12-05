// The online copy of the atlas, on Cloudflare (wrangler.jsonc): the built site (dist) and the assistant's relay,
// for the people on the owner's sign-in list only.
//   - Every request comes here first. Without a good Cloudflare Access token (worker/access.js) nothing is
//     served: the site, its data and the assistant stay shut, also before Access is set up (TEAM_DOMAIN and
//     POLICY_AUD empty) or if it is ever switched off.
//   - And only the emails on the owner's list (ALLOWED_EMAILS, a variable set in the Cloudflare dashboard, not in
//     the repository) get in: Access proves who someone is (a one-time code sent to their email), this list
//     says who may come in. With the list empty, nobody does.
//   - /api/assistant is the same relay as on this computer (server/relayCore.js), with the online settings in
//     server/assistant-config.json ("online": Standard only, the day in Malaysia time, each person's own daily
//     limits besides the group's). It runs in one Durable Object (AssistantRelay) for the whole group, which
//     keeps the day's usage records (token counts and cost per call, and who asked; no question, answer or
//     key) and sends the requests to Gemini. It is placed in western North America (locationHint), as Google
//     refuses Gemini requests from some places Cloudflare might otherwise run it (Hong Kong, for one).
//   - GEMINI_API_KEY is a Cloudflare secret, set by the owner in the dashboard: it is never in the repository,
//     the page or a log.
// Local test runs (npx wrangler dev, .dev.vars): LOCAL_DEV=yes lets requests to localhost in without Access
// (as "local-dev"), and only then may GEMINI_API_BASE point the relay at a stand-in server.
import file from '../server/assistant-config.json' with { type: 'json' };
import { MAX_BODY, makeConfig, zoneDay, totals, statusBody, relayAsk } from '../server/relayCore.js';
import { tokenOf, verifyAccess } from './access.js';

const API = '/api/assistant';
const GEMINI = 'https://generativelanguage.googleapis.com';
const KEEP_DAYS = 120;
const json = (code, obj) => new Response(typeof obj === 'string' ? obj : JSON.stringify(obj), { status: code, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const local = (env, url) => env.LOCAL_DEV === 'yes' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');

// the owner's list: emails separated by commas, spaces or new lines, any case
export const allowedEmails = (env) => new Set(String(env.ALLOWED_EMAILS || '').split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter((x) => x.includes('@')));

// who is asking: { email }, or { error } (setup: Access is not set up here yet; signin: no good token; nolist:
// the owner's list is empty; notlisted: signed in, but not on the list)
export async function whoIs(request, env, opts = {}) {
  const url = new URL(request.url);
  if (local(env, url)) return { email: 'local-dev' };
  if (!env.TEAM_DOMAIN || !env.POLICY_AUD) return { error: 'setup' };
  const token = tokenOf(request);
  if (!token) return { error: 'signin' };
  const who = await verifyAccess(token, { team: env.TEAM_DOMAIN, aud: env.POLICY_AUD, ...opts });
  if (!who.email) return who;
  const list = allowedEmails(env);
  if (!list.size) return { error: 'nolist' };
  return list.has(who.email) ? { email: who.email } : { error: 'notlisted', signedAs: who.email };
}

const PAGE = (title, text) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kyoto Prefecture Travel Atlas</title>
<style>:root{color-scheme:light dark}body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.55 system-ui,sans-serif;background:#f4efe6;color:#2f2924}main{max-width:30rem;padding:2rem}h1{font:600 1.5rem/1.2 Georgia,serif;margin:0 0 .6rem}p{margin:.4rem 0;color:#5f5348}b{color:#b23a2e}@media (prefers-color-scheme:dark){body{background:#18171a;color:#efe8dc}p{color:#b3a99d}}</style>
<main><p><b>京都府</b> · Kyoto Prefecture Travel Atlas</p><h1>${title}</h1><p>${text}</p></main></html>`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export function closedPage(why, email = '') {
  const [t, x] = why === 'setup'
    ? ['This site is private', 'Its sign-in is not set up yet, so nothing is shown.']
    : why === 'certs'
      ? ['Sign-in could not be checked', 'The sign-in service did not answer. Try again in a minute.']
      : why === 'nolist'
        ? ['This site is private', 'Nobody is on its list yet, so nothing is shown.']
        : why === 'notlisted'
          ? ['Not on the list', `You signed in as <b>${esc(email)}</b>, which is not on this site’s list. Ask the owner to add it, or <a href="/cdn-cgi/access/logout">sign out</a> and use another email.`]
          : ['This site is private', 'It is open only to the people on its list. Open the site’s address again and sign in with the email the owner added; a one-time code is sent there.'];
  return new Response(PAGE(t, x), { status: 403, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const isApi = url.pathname.startsWith('/api/');
    const who = await whoIs(request, env);
    if (who.error || !who.email) return isApi ? json(who.error === 'notlisted' ? 403 : 401, { error: { message: 'This site is private: sign in first with an email on its list.', kind: 'signin' } }) : closedPage(who.error, who.signedAs);
    if (url.pathname === API || url.pathname === `${API}/status`) {
      if (Number(request.headers.get('content-length')) > MAX_BODY) return json(413, { error: { message: 'The conversation is too long.' } });
      const stub = env.RELAY.get(env.RELAY.idFromName('group'), { locationHint: 'wnam' });
      const headers = new Headers(request.headers);
      headers.set('x-atlas-person', who.email);   // set here; whatever the page sent under that name is replaced
      return stub.fetch(new Request(request, { headers }));
    }
    if (isApi) return json(404, { error: { message: 'Not found.' } });
    return env.ASSETS.fetch(request);
  },
};

// The usage records, in the Durable Object's SQLite storage: one row per call (the day, who asked, its cost in
// US dollars, and the record itself); records older than KEEP_DAYS are dropped.
export function sqlBook(sql) {
  sql.exec('CREATE TABLE IF NOT EXISTS usage (day TEXT NOT NULL, person TEXT, usd REAL NOT NULL DEFAULT 0, entry TEXT NOT NULL)');
  sql.exec('CREATE INDEX IF NOT EXISTS usage_day ON usage (day, person)');
  return {
    forDay(day, person, perUsd) {
      const sum = (rows) => { const r = rows[0] || {}; return totals(r.n || 0, r.usd || 0, perUsd); };
      return {
        today: () => sum(sql.exec('SELECT count(*) AS n, total(usd) AS usd FROM usage WHERE day = ?', day).toArray()),
        person: () => sum(sql.exec('SELECT count(*) AS n, total(usd) AS usd FROM usage WHERE day = ? AND person = ?', day, person).toArray()),
        add: (e) => {
          sql.exec('INSERT INTO usage (day, person, usd, entry) VALUES (?, ?, ?, ?)', day, person, e.usd || 0, JSON.stringify(e));
          sql.exec('DELETE FROM usage WHERE day < ?', new Date(Date.parse(`${day}T00:00:00Z`) - KEEP_DAYS * 86400e3).toISOString().slice(0, 10));
        },
      };
    },
  };
}

// The relay for the whole group (one object: idFromName('group')). deps are for tests: book, fetchImpl, now, sleep.
export class AssistantRelay {
  constructor(state, env, deps = {}) {
    this.env = env;
    this.deps = deps;
    this.state = { recent: new Map(), cooling: new Map() };   // the duplicate guard; models skipped for a while
    this.book = deps.book || sqlBook(state.storage.sql);
  }

  async fetch(request) {
    const env = this.env, d = this.deps, now = d.now || Date.now;
    const conf = makeConfig(file, env.GEMINI_MODEL || '', { online: true });
    const t = now(), day = zoneDay(t, conf.day_time_zone || 'Asia/Kuala_Lumpur');
    const person = request.headers.get('x-atlas-person') || null;
    const book = this.book.forDay(day, person, conf.billing_currency.per_usd);
    const key = env.GEMINI_API_KEY || '';
    if (new URL(request.url).pathname.endsWith('/status')) {
      return json(200, statusBody(conf, { configured: key, cooling: this.state.cooling, now: t, today: await book.today(), where: 'online', you: person ? await book.person() : null }));
    }
    if (request.method !== 'POST') return json(405, { error: { message: 'Use POST.' } });
    const buf = await request.arrayBuffer();
    if (buf.byteLength > MAX_BODY) return json(413, { error: { message: 'The conversation is too long.' } });
    const base = (local(env, new URL(request.url)) && env.GEMINI_API_BASE ? env.GEMINI_API_BASE : GEMINI).replace(/\/$/, '');
    const out = await relayAsk({
      conf, key, base, fetchImpl: d.fetchImpl || ((...a) => fetch(...a)), now, sleep: d.sleep || ((ms) => new Promise((r) => setTimeout(r, ms))),
      raw: new TextDecoder().decode(buf), header: (n) => request.headers.get(n), state: this.state, book, day, where: 'online', person,
    });
    return json(out.code, out.body);
  }
}
