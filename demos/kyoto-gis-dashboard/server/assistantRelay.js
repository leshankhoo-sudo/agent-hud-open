// The assistant's relay for the dev and preview servers (vite.config.js). The Windows ZIP has the same relay
// in windows/serve.ps1, with the same rules. The browser never sees the Gemini API key: it posts the
// conversation to /api/assistant on this computer, and the relay adds the key from this computer's
// environment and passes the request on to Google's Gemini API.
//
// What the relay enforces (server/assistant-config.json; the ZIP has a copy next to serve.ps1; the rules are in
// relayCore.js, shared with the online relay):
//   - the model: the one the person chose in the page (X-Atlas-Preferred, one of selectable_models; else
//     gemini-4-hydrogen unless GEMINI_MODEL is set); with automatic fallback on (the default; the page sends
//     X-Atlas-Fallback: off to turn it off), when it is overloaded, rate-limited or failing, the other models in
//     order (a model that fails is skipped for a few minutes, so later questions go straight to one that answers)
//   - the service tier: Standard by default. Priority (about 1.8 times the price) only when the request says
//     so AND carries X-Atlas-Priority-Confirmed: yes, which the page sends only after the person has seen
//     and accepted the Priority prices; the cost is estimated at the tier Google reports it served
//   - the thinking level: one of the allowed levels (medium by default, high for planning), and an output cap
//   - daily limits on requests and estimated cost (in the billing currency, RM by default), and a guard
//     against the same request sent twice
//   - a timeout per attempt and at most 3 retries with exponential backoff (1 s, 2 s, 4 s), never more;
//     a billing (402), key (401/403) or request (400) error is not retried
//   - a usage log (logs/assistant-usage.jsonl): for each call the token counts (input, cached, output,
//     thinking) and the estimated cost in US dollars and the billing currency. No question, answer or key
//     is written there.
//
//   GEMINI_API_KEY   the key from Google AI Studio (required; never put it in the code or the repository)
//   GEMINI_MODEL     optional, another model id
//   GEMINI_API_BASE  optional, only for tests (a stand-in server)
import { execFileSync } from 'node:child_process';
import { readFileSync, appendFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAX_BODY, makeConfig, localDay, totals, statusBody, relayAsk } from './relayCore.js';
// the rules themselves are in relayCore.js, shared with the online relay (worker/index.js)
export { DEFAULT_MODEL, SIGNATURE_PLACEHOLDER, errorKind, failMessage, withPlaceholderSignatures, DEFAULTS, knownModels, modelOrder, localDay, priceOf, usageOf, shapeRequest } from './relayCore.js';

const HERE = dirname(fileURLToPath(import.meta.url));
export const CONFIG_FILE = join(HERE, 'assistant-config.json');
export const LOG_FILE = join(HERE, '..', 'logs', 'assistant-usage.jsonl');

// On Windows, `setx GEMINI_API_KEY ...` writes the user's environment; a terminal opened earlier does not
// see it yet, so the relay also reads it from there.
function userEnv(name) {
  if (process.env[name]) return process.env[name];
  if (process.platform !== 'win32') return '';
  try {
    const out = execFileSync('reg', ['query', 'HKCU\Environment', '/v', name], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const m = out.match(new RegExp(`${name}\s+REG_(?:EXPAND_)?SZ\s+(.+)`));
    return m ? m[1].trim() : '';
  } catch { return ''; }
}

export function loadConfig(file = CONFIG_FILE, env = userEnv) {
  let f = {};
  try { f = JSON.parse(readFileSync(file, 'utf8')); } catch { /* the defaults */ }
  return makeConfig(f, env('GEMINI_MODEL'));
}

// Today's calls and estimated cost (US dollars, and the billing currency at per_usd), from the usage log.
export function readToday(file, day, perUsd = 1) {
  let text = '';
  try { text = readFileSync(file, 'utf8'); } catch { return totals(0, 0, perUsd); }
  let requests = 0, usd = 0;
  for (const line of text.split('\n')) {
    if (!line.includes(`"day":"${day}"`)) continue;
    try { const e = JSON.parse(line); requests++; usd += e.usd || 0; } catch { /* a broken line is skipped */ }
  }
  return totals(requests, usd, perUsd);
}

const send = (res, code, obj) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(typeof obj === 'string' ? obj : JSON.stringify(obj)); };
const fail = (res, code, message, kind, extra = {}) => send(res, code, { error: { message, ...(kind ? { kind } : {}), ...extra } });

export function assistantMiddleware({
  fetchImpl = globalThis.fetch, config = () => loadConfig(), key = () => userEnv('GEMINI_API_KEY'), logFile = LOG_FILE,
  base = () => (process.env.GEMINI_API_BASE || 'https://generativelanguage.googleapis.com').replace(/\/$/, ''),
  now = () => Date.now(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
} = {}) {
  const state = { recent: new Map(), cooling: new Map() };   // the duplicate guard; models skipped for a while
  const log = (entry) => { try { mkdirSync(dirname(logFile), { recursive: true }); appendFileSync(logFile, JSON.stringify(entry) + '\n'); } catch { /* the answer still goes back */ } };
  return async (req, res, next) => {
    const path = (req.url || '').split('?')[0];
    if (!path.endsWith('/api/assistant') && !path.endsWith('/api/assistant/status')) return next();
    const conf = config(), k = key();
    const day = localDay(now());
    const today0 = () => readToday(logFile, day, conf.billing_currency.per_usd);
    if (path.endsWith('/status')) return send(res, 200, statusBody(conf, { configured: k, cooling: state.cooling, now: now(), today: today0() }));
    if (req.method !== 'POST') return fail(res, 405, 'Use POST.');
    let size = 0;
    const chunks = [];
    for await (const c of req) { size += c.length; if (size > MAX_BODY) return fail(res, 413, 'The conversation is too long.'); chunks.push(c); }
    const out = await relayAsk({
      conf, key: k, base: base(), fetchImpl, now, sleep, raw: Buffer.concat(chunks).toString('utf8'), day,
      header: (n) => req.headers?.[n], state, book: { today: today0, add: log },
    });
    return send(res, out.code, out.body);
  };
}

export function assistantRelay() {
  const mw = assistantMiddleware();
  return {
    name: 'assistant-relay',
    configureServer(server) { server.middlewares.use(mw); },
    configurePreviewServer(server) { server.middlewares.use(mw); },
  };
}
