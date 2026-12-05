// The assistant relay's rules, shared by the relay on this computer (server/assistantRelay.js: the dev and preview
// servers) and the online one (worker/index.js, on Cloudflare). Nothing here touches files, Node or Cloudflare: the
// two relays read the request, keep the usage records their own way, and hand both to relayAsk(). The Windows ZIP
// has the same rules in windows/serve.ps1.
//
// What the relay enforces (server/assistant-config.json):
//   - the model: the one the person chose in the page (X-Atlas-Preferred, one of selectable_models; else
//     gemini-4-hydrogen unless GEMINI_MODEL is set); with automatic fallback on (the default; the page sends
//     X-Atlas-Fallback: off to turn it off), when it is overloaded, rate-limited or failing, the other models in
//     order (a model that fails is skipped for a few minutes, so later questions go straight to one that answers)
//   - the service tier: Standard by default. Priority (about 1.8 times the price) only when the request says
//     so AND carries X-Atlas-Priority-Confirmed: yes, which the page sends only after the person has seen
//     and accepted the Priority prices; the cost is estimated at the tier Google reports it served. The online
//     relay offers Standard only.
//   - the thinking level: one of the allowed levels (medium by default, high for planning), and an output cap
//   - daily limits on requests and estimated cost (in the billing currency, RM by default), online also per
//     person, and a guard against the same request sent twice
//   - a timeout per attempt and at most 3 retries with exponential backoff (1 s, 2 s, 4 s), never more;
//     a billing (402), key (401/403) or request (400) error is not retried
//   - a usage record for each call: the token counts (input, cached, output, thinking) and the estimated cost
//     in US dollars and the billing currency. No question, answer or key is kept.
export const DEFAULT_MODEL = 'gemini-4-hydrogen';
export const MAX_BODY = 2 * 1024 * 1024;
// Gemini attaches thought signatures to its turns; another model rejects them ("Corrupted thought
// signature"), so when the conversation moves to another model they are replaced by the placeholder Google
// documents for conversations carried over from another model.
export const SIGNATURE_PLACEHOLDER = 'skip_thought_signature_validator';
// what went wrong, from the status of an attempt
export function errorKind(status, err) {
  if (!status) return err && (err.name === 'TimeoutError' || err.name === 'AbortError') ? 'timeout' : 'network';
  if (status < 300) return 'ok';
  return { 402: 'billing', 429: 'rate_limit', 503: 'overloaded', 400: 'bad_request', 401: 'auth', 403: 'auth', 404: 'not_found' }[status] || (status >= 500 ? 'server' : 'error');
}
const RETRY_KINDS = new Set(['overloaded', 'rate_limit', 'server', 'timeout', 'network', 'not_found']);
const COOL_KINDS = new Set(['overloaded', 'rate_limit', 'server', 'timeout']);
// where the relay runs changes only what a message tells the person to do
const PLACE = {
  local: {
    network: 'This computer could not reach the Gemini API (network error). Check the internet connection or a firewall.',
    auth: (s) => `Google refused the API key (HTTP ${s}). Check GEMINI_API_KEY on this computer.`,
    no_key: 'GEMINI_API_KEY is not set on this computer. See Support for how to add it.',
    day_requests: (n) => `Daily limit reached: ${n} Gemini requests today (max_requests_per_day in assistant-config.json).`,
    day_cost: (c, u, cur, max) => `Daily limit reached: about ${cur.symbol}${c.toFixed(4)} (US$${u.toFixed(4)}) spent today; max_cost_per_day is ${cur.symbol}${max} in assistant-config.json.`,
  },
  online: {
    network: 'The site\'s server could not reach the Gemini API (network error). Try again in a few minutes.',
    auth: (s) => `Google refused the site's API key (HTTP ${s}). Tell the person who runs this site.`,
    no_key: 'The site has no Gemini API key yet. Tell the person who runs this site.',
    day_requests: (n) => `The group's daily limit is reached: ${n} Gemini requests today. It starts again at midnight (Malaysia time).`,
    day_cost: (c, u, cur, max) => `The group's daily limit is reached: about ${cur.symbol}${c.toFixed(2)} of ${cur.symbol}${max} spent today. It starts again at midnight (Malaysia time).`,
    you_requests: (n) => `Your daily limit is reached: ${n} Gemini requests today. It starts again at midnight (Malaysia time).`,
    you_cost: (c, cur, max) => `Your daily limit is reached: about ${cur.symbol}${c.toFixed(2)} of ${cur.symbol}${max} today. It starts again at midnight (Malaysia time).`,
  },
};
export function failMessage(kind, status, google, tried, conf, where = 'local') {
  const P = PLACE[where] || PLACE.local;
  const why = {
    billing: 'Billing: the Google project has no prepaid credit left (HTTP 402). Add credit in AI Studio > Billing.',
    rate_limit: 'Rate limit or quota reached (HTTP 429). Wait a minute and ask again.',
    overloaded: 'Gemini is overloaded right now (HTTP 503). This is on Google\'s side; try again in a few minutes.',
    server: `The Gemini service had an error (HTTP ${status}). Try again in a few minutes.`,
    timeout: `Gemini did not answer within ${conf.limits.timeout_seconds} s.`,
    network: P.network,
    auth: P.auth(status),
    not_found: 'The model was not found (HTTP 404). Check the model names in assistant-config.json.',
    bad_request: 'Gemini could not read the request (HTTP 400).',
  }[kind] || `Gemini answered HTTP ${status}.`;
  return `${why} Models tried: ${tried}.${google ? ` Google said: ${google}` : ''}`;
}
export function withPlaceholderSignatures(body) {
  return { ...body, contents: body.contents.map((c) => ({ ...c, parts: (c.parts || []).map((p) => (p.thoughtSignature ? { ...p, thoughtSignature: SIGNATURE_PLACEHOLDER } : p)) })) };
}
export const DEFAULTS = {
  model: DEFAULT_MODEL,
  thinking: { default: 'medium', planning: 'high', allowed: ['medium', 'high'] },
  service_tier: 'standard',
  service_tiers: ['standard'],
  fallback_models: [],
  selectable_models: [],
  price_usd_per_million_tokens: { 'gemini-4-hydrogen': { input: 1.5, cached_input: 0.075, output_including_thinking: 7.5 } },
  price_usd_per_million_tokens_priority: {},
  billing_currency: { code: 'USD', symbol: '$', per_usd: 1 },
  limits: { max_requests_per_day: 200, max_cost_per_day: 1, max_tool_rounds_per_question: 6, max_tool_calls_per_question: 12, max_history_turns: 6, max_output_tokens: 8192, timeout_seconds: 45, retries: 3, backoff_seconds: 1, max_total_seconds: 100, cooldown_seconds: 180, duplicate_window_seconds: 5 },
};

// The configuration from the file's JSON (f), over the defaults; model: GEMINI_MODEL, if set. Online, the
// file's "online" section is laid over it (Standard only, the per-person limits).
export function makeConfig(f = {}, model = '', { online = false } = {}) {
  const o = online ? f.online || {} : {};
  const c = { ...DEFAULTS, ...f, ...o, thinking: { ...DEFAULTS.thinking, ...f.thinking }, price_usd_per_million_tokens: { ...DEFAULTS.price_usd_per_million_tokens, ...f.price_usd_per_million_tokens }, price_usd_per_million_tokens_priority: { ...DEFAULTS.price_usd_per_million_tokens_priority, ...f.price_usd_per_million_tokens_priority }, billing_currency: { ...DEFAULTS.billing_currency, ...f.billing_currency }, limits: { ...DEFAULTS.limits, ...f.limits, ...o.limits } };
  delete c.online;
  if (model) c.model = model;
  c.thinking.allowed = c.thinking.allowed.map((x) => String(x).toLowerCase());
  c.service_tier = String(c.service_tier || 'standard').toLowerCase();
  c.service_tiers = online && o.service_tiers ? [...new Set(o.service_tiers.map((x) => String(x).toLowerCase()))] : [...new Set([c.service_tier, ...(c.service_tiers || []).map((x) => String(x).toLowerCase())])];
  c.fallback_models = (c.fallback_models || []).filter((x) => x && x !== c.model);
  c.selectable_models = [...new Set([c.model, ...(c.selectable_models || [])])].filter(Boolean);
  return c;
}
// every model the relay may call: the main one, the fallbacks and the ones the person can choose
export const knownModels = (conf) => [...new Set([conf.model, ...conf.fallback_models, ...(conf.selectable_models || [])])];
// the order to try models in: the person's choice (or, without one, the model the conversation is on), then,
// with automatic fallback, the conversation's model, the main model and the fallbacks
export function modelOrder(conf, { preferred = '', hint = '', fallback = true } = {}) {
  const known = knownModels(conf);
  const first = known.includes(preferred) ? preferred : known.includes(hint) ? hint : conf.model;
  if (!fallback) return [first];
  return [...new Set([first, ...(known.includes(hint) ? [hint] : []), conf.model, ...conf.fallback_models])];
}

const pad = (n) => String(n).padStart(2, '0');
// the day a call counts in: this computer's own day, or the day in a time zone (online: Malaysia)
export const localDay = (ms) => { const t = new Date(ms); return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`; };
export const zoneDay = (ms, timeZone) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
export const totals = (requests, usd, perUsd = 1) => ({ requests, usd: Math.round(usd * 1e6) / 1e6, cost: Math.round(usd * perUsd * 1e6) / 1e6 });

// Token counts from Gemini's usageMetadata and the estimated cost at the model's prices for the tier that
// served the request (Priority prices when Google reports Priority). Thinking tokens are billed as output.
export const priceOf = (conf, model, tier = 'standard') => (tier === 'priority' && conf.price_usd_per_million_tokens_priority?.[model]) || conf.price_usd_per_million_tokens[model] || conf.price_usd_per_million_tokens[conf.model] || DEFAULTS.price_usd_per_million_tokens[DEFAULT_MODEL];
export function usageOf(meta, price = DEFAULTS.price_usd_per_million_tokens[DEFAULT_MODEL]) {
  const m = meta || {};
  const prompt = m.promptTokenCount || 0, cached = m.cachedContentTokenCount || 0, tool = m.toolUsePromptTokenCount || 0;
  const output = m.candidatesTokenCount || 0, thinking = m.thoughtsTokenCount || 0;
  const usd = ((prompt - cached + tool) * price.input + cached * price.cached_input + (output + thinking) * price.output_including_thinking) / 1e6;
  return { input: prompt + tool, cached, output, thinking_tokens: thinking, total: m.totalTokenCount || prompt + tool + output + thinking, usd: Math.round(usd * 1e6) / 1e6 };
}

// The relay's rules for a request. A request without generationConfig gets the defaults; one that names a
// thinking level, output cap or service tier must stay within the configuration. Priority needs the
// person's confirmation of its price (priorityConfirmed: the page's X-Atlas-Priority-Confirmed header).
export function shapeRequest(body, conf, { priorityConfirmed = false } = {}) {
  if (!body || typeof body !== 'object' || !Array.isArray(body.contents) || !body.contents.length) return { error: 'The request has no conversation.' };
  const asked = [body.serviceTier, body.service_tier].filter((x) => x != null).map((x) => String(x).toLowerCase());
  if (new Set(asked).size > 1) return { error: 'The request names two different service tiers.' };
  const tier = asked[0] || conf.service_tier;
  if (!conf.service_tiers.includes(tier)) return { error: `The ${tier} service tier is not allowed here (allowed: ${conf.service_tiers.join(', ')}).` };
  if (tier === 'priority' && !priorityConfirmed) return { error: 'Priority costs more than Standard: it is used only after you confirm its price in the assistant.', kind: 'priority_unconfirmed' };
  const out = { ...body, serviceTier: tier };
  delete out.service_tier;
  const g = body.generationConfig;
  if (!g) {
    out.generationConfig = { thinkingConfig: { thinkingLevel: conf.thinking.default }, maxOutputTokens: conf.limits.max_output_tokens };
    return { body: out, thinking: conf.thinking.default, tier };
  }
  const level = String(g.thinkingConfig?.thinkingLevel || '').toLowerCase();
  if (!level) return { error: 'The request has no thinking level.' };
  if (!conf.thinking.allowed.includes(level)) return { error: `Thinking level ${level} is not allowed (allowed: ${conf.thinking.allowed.join(', ')}).` };
  if (!(g.maxOutputTokens > 0)) return { error: 'The request has no output token limit.' };
  if (g.maxOutputTokens > conf.limits.max_output_tokens) return { error: `The output limit is ${conf.limits.max_output_tokens} tokens.` };
  return { body: out, thinking: level, tier };
}

// What the page is told about the relay (GET /api/assistant/status): never the key, only whether there is one.
export function statusBody(conf, { configured, cooling, now, today, where = 'local', you = null }) {
  const cool = Object.fromEntries([...cooling].filter(([, u]) => u > now).map(([m, u]) => [m, Math.round((u - now) / 1000)]));
  return { configured: !!configured, where, model: conf.model, fallback_models: conf.fallback_models, selectable_models: conf.selectable_models, cooling: cool, thinking: conf.thinking, service_tier: conf.service_tier, service_tiers: conf.service_tiers, limits: conf.limits, price_usd_per_million_tokens: conf.price_usd_per_million_tokens, price_usd_per_million_tokens_priority: conf.price_usd_per_million_tokens_priority, billing_currency: conf.billing_currency, today, ...(you ? { you } : {}) };
}

const err = (code, message, kind, extra = {}) => ({ code, body: { error: { message, ...(kind ? { kind } : {}), ...extra } } });
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

// One question's request (raw: the body as the page sent it, a string), from the key check to the answer.
//   header(name)  a request header (lower-case name)
//   state         { recent, cooling }: Maps the relay keeps between requests (the duplicate guard, the models
//                 skipped for a while)
//   book          the usage records: today() and, online, person() give { requests, usd, cost } for the day;
//                 add(entry) keeps a call's record (it may be async)
//   person        online, who is asking (their sign-in email): their own daily limits apply too
// Returns { code, body }: body is Gemini's answer with atlasUsage added, or { error }, or the text Google sent.
export async function relayAsk({ conf, key, base, fetchImpl, now, sleep, raw, header, state, book, day, where = 'local', person = null }) {
  const P = PLACE[where] || PLACE.local;
  if (!key) return err(503, P.no_key, 'no_key');
  let parsed;
  try { parsed = JSON.parse(raw); } catch { return err(400, 'The request is not JSON.'); }
  const shaped = shapeRequest(parsed, conf, { priorityConfirmed: String(header('x-atlas-priority-confirmed') || '').toLowerCase() === 'yes' });
  if (shaped.error) return err(400, shaped.error, shaped.kind);

  // the same request twice in a few seconds (a double click, a loop) is not sent again
  const hash = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode((person ? person + '\n' : '') + raw)));
  const t = now();
  for (const [h, at] of state.recent) if (t - at > conf.limits.duplicate_window_seconds * 1000) state.recent.delete(h);
  if (state.recent.has(hash)) return err(409, `The same request arrived twice within ${conf.limits.duplicate_window_seconds} s; the second one was not sent to Gemini.`, 'duplicate');

  const cur = conf.billing_currency, L = conf.limits;
  const today = await book.today();
  if (today.requests >= L.max_requests_per_day) return err(429, P.day_requests(today.requests), 'daily_limit');
  if (today.cost >= L.max_cost_per_day) return err(429, P.day_cost(today.cost, today.usd, cur, L.max_cost_per_day), 'daily_limit');
  if (person && book.person) {
    const me = await book.person();
    if (L.max_requests_per_person_per_day != null && me.requests >= L.max_requests_per_person_per_day) return err(429, P.you_requests(me.requests), 'person_limit');
    if (L.max_cost_per_person_per_day != null && me.cost >= L.max_cost_per_person_per_day) return err(429, P.you_cost(me.cost, cur, L.max_cost_per_person_per_day), 'person_limit');
  }
  state.recent.set(hash, t);

  // which models to try: the person's choice (else the one this conversation is on), then, with automatic
  // fallback, the others; a model that recently failed is tried after the others (unless every model has)
  const hint = String(header('x-atlas-model') || ''), pref = String(header('x-atlas-preferred') || '');
  const preferred = knownModels(conf).includes(pref) ? pref : '';
  const autoFallback = String(header('x-atlas-fallback') || '').toLowerCase() !== 'off';
  const order = modelOrder(conf, { preferred, hint, fallback: autoFallback });
  const wanted = order[0], cooling = state.cooling;
  // the models that have not failed lately first, then the ones that have (still better than trying one model 4 times)
  const cands = [...order.filter((m) => !(cooling.get(m) > t)), ...order.filter((m) => cooling.get(m) > t)];
  const clean = (s) => String(s || '').split(key).join('[key]');
  const tries = [];
  let r = null, text = '', e = null, used = null, kind = null, google = null, j = null;
  for (let i = 0; i <= L.retries; i++) {
    const model = cands[i % cands.length];
    const body = JSON.stringify(hint && model !== hint ? withPlaceholderSignatures(shaped.body) : shaped.body);
    e = null; r = null; text = ''; j = null;
    try {
      // an attempt never runs past the time left for the whole question
      const left = L.max_total_seconds * 1000 - (now() - t);
      if (i > 0 && left < 5000) break;
      r = await fetchImpl(`${base}/v1beta/models/${encodeURIComponent(model)}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body, signal: AbortSignal.timeout(Math.max(5000, Math.min(L.timeout_seconds * 1000, left))) });
      text = await r.text();
    } catch (x) { r = null; e = x; }
    try { j = r ? JSON.parse(text) : null; } catch { /* not JSON */ }
    kind = errorKind(r?.status, e);
    tries.push({ model, status: r ? r.status : 0, kind });
    if (kind === 'ok') { used = model; break; }
    google = clean(j?.error?.message || e?.message || '');
    if (COOL_KINDS.has(kind)) cooling.set(model, now() + L.cooldown_seconds * 1000);
    if (kind === 'not_found') cooling.set(model, now() + 86400e3);
    if (!RETRY_KINDS.has(kind) || i >= L.retries) break;
    const after = Number(r?.headers?.get?.('retry-after'));
    const wait = kind === 'not_found' ? 0 : after > 0 ? Math.min(after, 10) * 1000 : L.backoff_seconds * 1000 * 2 ** i;
    if (now() - t + wait > L.max_total_seconds * 1000) break;
    if (wait) await sleep(wait);
  }
  // a billing error on any model means the whole account: report that, not the last model's error
  const billing = tries.find((x) => x.kind === 'billing');
  if (billing && !used) kind = 'billing';
  const model = used || tries[tries.length - 1].model;
  const tried = tries.map((x) => `${x.model} ${x.status || x.kind}`).join(' > ');
  // the tier Google says it served (a Priority request can be served, and billed, as Standard)
  const tier = String(r?.headers?.get?.('x-gemini-service-tier') || shaped.tier).toLowerCase();
  const entry = {
    time: new Date(t).toISOString(), day, ...(person ? { person } : {}), model, preferred_model: wanted, requested_model: conf.model, fallback: model !== wanted, auto_fallback: autoFallback, tried,
    model_version: j?.modelVersion || null, thinking: shaped.thinking,
    tier_requested: shaped.tier, tier, status: used ? r.status : (billing ? 402 : r ? r.status : 0), kind: used ? 'ok' : kind,
    attempts: tries.length, ms: now() - t,
    ...usageOf(used ? j?.usageMetadata : null, priceOf(conf, model, tier)),
    currency: cur.code,
    error: used ? null : google || null,
  };
  entry.cost = Math.round(entry.usd * cur.per_usd * 1e6) / 1e6;
  try { await book.add(entry); } catch { /* the answer still goes back */ }
  const after = { today: await book.today(), ...(person && book.person ? { you: await book.person() } : {}) };
  if (!used) {
    const code = { billing: 402, rate_limit: 429, overloaded: 503, timeout: 504, network: 502 }[kind] || (r ? r.status : 502);
    return { code, body: { error: { message: failMessage(kind, entry.status, google, tried, conf, where), kind, status: entry.status, tried }, atlasUsage: { ...entry, ...after } } };
  }
  if (!j) return { code: r.status, body: text };
  j.atlasUsage = { ...entry, ...after };
  return { code: r.status, body: j };
}
