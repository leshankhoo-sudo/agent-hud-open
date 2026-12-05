// The atlas assistant's chat panel. The conversation goes to Google's Gemini through the relay on this
// computer (lib/assistant.js), and Gemini answers from the project's data with the tools in
// assistantTools.js, some of which operate the dashboard. Every answer carries a small "AI" tag and lists
// what the assistant did (searched, opened a place, changed the trip), so nothing happens unseen.
import { useEffect, useRef, useState } from 'react';
import { askAssistant, assistantStatus, thinkingFor, ERROR_TITLE, ONLINE } from './lib/assistant.js';
import { DECLARATIONS, makeHandlers, actionLabel } from './assistantTools.js';
import { tokyoDate } from './lib/trip.js';
import { GREET } from './AtlasHouse.jsx';
import './assistant.css';

const PREVIEW = import.meta.env.VITE_TARGET === 'artifact';
const SUGGEST = [
  'Show me the walking routes from Kiyomizu-dera',
  'Add Fushimi Inari Taisha to Day 1',
  'Which buses go from Kyoto Station to Ginkaku-ji?',
  'What will the weather be in Uji tomorrow?',
];
const SHOW_ACTS = 3;
// tools that change what the dashboard shows: on a phone the chat folds away afterwards so the result is visible
const OPERATE = new Set(['show_place', 'show_map_layer', 'open_trip', 'open_section']);
const isPhone = () => matchMedia('(max-width: 640px)').matches;
const THINK_KEY = 'kyoto-assistant-thinking';
const MODEL_KEY = 'kyoto-assistant-model';
const FALLBACK_KEY = 'kyoto-assistant-fallback';
const MODELS = ['gemini-4-hydrogen', 'gemini-3.6-flash'];
const LABEL = { 'gemini-4-hydrogen': 'Gemini 4 Hydrogen', 'gemini-3.6-flash': 'Gemini 3.6 Flash', 'gemini-3.8-flash': 'Gemini 3.8 Flash' };
const label = (m) => LABEL[m] || m || '—';
// a typical question for the price comparison: about 8,000 tokens in, 1,500 out (answer and thinking)
const TYPICAL = { input: 8000, output: 1500 };
const typicalUsd = (p) => (p ? (TYPICAL.input * p.input + TYPICAL.output * p.output_including_thinking) / 1e6 : 0);
const keep = (k, v) => { try { localStorage.setItem(k, v); } catch { /* not kept */ } };
const kept = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const THINK_MODES = [['auto', 'Auto', 'Medium, or High for multi-day itineraries and route planning'], ['medium', 'Medium', 'Medium thinking for every question'], ['high', 'High', 'High thinking for every question (slower, more output tokens)']];
const n0 = (v) => Math.round(v || 0).toLocaleString('en-US');
const amt = (v) => ((v || 0) < 0.01 ? (v || 0).toFixed(4) : (v || 0).toFixed(3));
// the estimate in the billing currency (RM by default, assistant-config.json) and in US dollars
const money = (usd, cur) => (cur && cur.code !== 'USD' ? `≈ ${cur.symbol}${amt(usd * cur.per_usd)} (US$${amt(usd)})` : `≈ $${amt(usd)}`);
// what one answer cost: the thinking level, the Gemini calls, the tokens and the estimated price
const usageLine = (u, cur) => (u && u.calls ? `${u.model ? `${u.model}${u.fallback ? ' (fallback)' : ''} · ` : ''}${u.tier === 'priority' ? 'Priority · ' : ''}${u.thinking} thinking · ${u.calls} call${u.calls > 1 ? 's' : ''} · ${n0(u.total)} tokens (${n0(u.input)} in, ${n0(u.output)} out, ${n0(u.thinking_tokens)} thinking) · ${money(u.usd, cur)}` : '');
const plain = (t) => (t || '').replace(/[*`#]/g, '').replace(/\s+/g, ' ').trim();

// a small, safe subset of Markdown: paragraphs, lists, **bold** and `code` (no HTML is ever injected)
function inline(s, key) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0, m, i = 0;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index));
    const t = m[0];
    out.push(t.startsWith('**') ? <b key={`${key}-${i++}`}>{t.slice(2, -2)}</b> : <code key={`${key}-${i++}`}>{t.slice(1, -1)}</code>);
    last = m.index + t.length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}
function Rich({ text }) {
  const blocks = [];
  let list = null;
  text.split('\n').forEach((raw, n) => {
    const line = raw.trimEnd();
    const li = /^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/.exec(line);
    if (li) {
      const ordered = !!li[1];
      if (!list || list.ordered !== ordered) { list = { ordered, items: [] }; blocks.push(list); }
      list.items.push(li[2]);
      return;
    }
    list = null;
    if (line.trim()) blocks.push({ p: line.replace(/^#+\s*/, '') });
  });
  return blocks.map((b, k) => (b.items
    ? (b.ordered ? <ol key={k}>{b.items.map((t, j) => <li key={j}>{inline(t, `${k}-${j}`)}</li>)}</ol> : <ul key={k}>{b.items.map((t, j) => <li key={j}>{inline(t, `${k}-${j}`)}</li>)}</ul>)
    : <p key={k}>{inline(b.p, k)}</p>));
}

function Actions({ acts }) {
  const [all, setAll] = useState(false);
  if (!acts.length) return null;
  const shown = all ? acts : acts.slice(0, SHOW_ACTS);
  return (
    <ul className="as-acts" aria-label="What the assistant did">
      {shown.map((a, i) => <li key={i} className={a.result?.error ? 'err' : ''}>{actionLabel(a)}</li>)}
      {acts.length > SHOW_ACTS && <li className="more"><button type="button" onClick={() => setAll(!all)}>{all ? 'Less' : `+${acts.length - SHOW_ACTS} more`}</button></li>}
    </ul>
  );
}

// side: 'left' on the map (the information panel the assistant opens is on the right), 'right' over the trip planner
export default function Assistant({ open, onClose, getCtx, side = 'right', onHelp = null, enFirst = false }) {
  const [status, setStatus] = useState(PREVIEW ? { reachable: false, preview: true } : null);
  const [msgs, setMsgs] = useState([]);           // { role: 'me' | 'ai', text, actions, error }
  const [live, setLive] = useState(null);         // actions of the answer being prepared
  const [text, setText] = useState('');
  const contents = useRef([]);
  const convModel = useRef('');   // the model this conversation is on (the relay may have used a fallback)
  const ctl = useRef(null);
  const body = useRef(null);
  const input = useRef(null);
  const busy = live != null;
  const [min, setMin] = useState(false);           // folded to its header
  const [mode, setModeState] = useState(() => { try { return localStorage.getItem(THINK_KEY) || 'auto'; } catch { return 'auto'; } });
  const setMode = (m) => { setModeState(m); try { localStorage.setItem(THINK_KEY, m); } catch { /* not kept */ } };
  const [off, setOff] = useState(null);           // where it was dragged to: { x, y } from its place
  // the model the person prefers (remembered), automatic fallback (remembered, on by default) and the service
  // tier (Standard; Priority only after the person accepted its prices, and only until the page is reloaded)
  const [pref, setPrefState] = useState(() => kept(MODEL_KEY, 'gemini-4-hydrogen'));
  const setPref = (m) => { setPrefState(m); keep(MODEL_KEY, m); };
  const [autoFb, setAutoFbState] = useState(() => kept(FALLBACK_KEY, 'on') !== 'off');
  const setAutoFb = (v) => { setAutoFbState(v); keep(FALLBACK_KEY, v ? 'on' : 'off'); };
  const [tier, setTier] = useState('standard');
  const [askPri, setAskPri] = useState(false);      // the Priority price confirmation is showing
  const [last, setLast] = useState(null);           // the last request: { ok, status, kind, model, preferred, fallback, tier, usd }
  const root = useRef(null);
  useEffect(() => { setOff(null); }, [side]);
  useEffect(() => { if (open) setMin(false); }, [open]);
  // drag by the header (not on a phone); it stays on screen
  const onGrab = (e) => {
    if (e.button !== 0 || e.target.closest('button') || isPhone()) return;
    const r = root.current.getBoundingClientRect(), o = off || { x: 0, y: 0 }, x0 = e.clientX, y0 = e.clientY;
    let moved = false;
    const mv = (ev) => {
      const dx = Math.min(innerWidth - 8 - r.right, Math.max(8 - r.left, ev.clientX - x0));
      const dy = Math.min(innerHeight - 8 - r.top - 52, Math.max(8 - r.top, ev.clientY - y0));
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      setOff({ x: o.x + dx, y: o.y + dy });
    };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); if (!moved && min) setMin(false); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  };

  const check = () => { if (!PREVIEW) { setStatus(null); assistantStatus().then(setStatus); } };
  // after each question: the relay's view again (which models are cooling down), without a "Checking" flash
  const refresh = () => { if (!PREVIEW) assistantStatus().then((s) => { if (s.reachable) setStatus(s); }); };
  const models = status?.selectable_models?.length ? status.selectable_models : MODELS;
  const priorityOk = !!status?.service_tiers?.includes('priority') && !!status?.price_usd_per_million_tokens_priority?.[pref];
  useEffect(() => { if (status?.selectable_models?.length && !status.selectable_models.includes(pref)) setPref(status.model); }, [status?.selectable_models]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (open && !status) check(); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (open && status?.configured) input.current?.focus(); }, [open, status?.configured]);
  useEffect(() => { const b = body.current; if (b) b.scrollTop = b.scrollHeight; }, [msgs, live]);
  useEffect(() => () => ctl.current?.abort(), []);

  const send = async (q) => {
    q = (q ?? text).trim();
    if (!q || busy) return;
    setText('');
    setMsgs((m) => [...m, { role: 'me', text: q }]);
    setLive([]);
    const ac = new AbortController();
    ctl.current = ac;
    const ctx = getCtx();
    const acts = [];
    const thinking = thinkingFor(q, mode, status?.thinking);
    const today = (u) => { if (u?.today) setStatus((s) => (s ? { ...s, today: u.today, ...(u.you ? { you: u.you } : {}) } : s)); };
    try {
      const r = await askAssistant({
        history: contents.current, text: q, note: `Today in Kyoto: ${tokyoDate()}. ${ctx.note()}`, thinking, limits: status?.limits, model: convModel.current,
        preferred: pref, fallback: autoFb, tier: tier === 'priority' && priorityOk ? 'priority' : 'standard',
        declarations: DECLARATIONS, handlers: makeHandlers(ctx), signal: ac.signal,
        onAction: (a) => { acts.push(a); setLive([...acts]); },
      });
      contents.current = r.contents;
      if (r.usage?.model) convModel.current = r.usage.model;
      today(r.usage);
      setMsgs((m) => [...m, { role: 'ai', text: r.text, actions: r.actions, usage: r.usage }]);
      setLast({ ok: true, status: 200, model: r.usage?.model, preferred: r.usage?.preferred || pref, fallback: !!r.usage?.fallback, tier: r.usage?.tier, usd: r.usage?.usd || 0 });
      if (isPhone() && r.actions.some((a) => OPERATE.has(a.name) && !a.result?.error)) setMin(true);
    } catch (e) {
      const stopped = e?.name === 'AbortError';
      today(e?.usage);
      setMsgs((m) => [...m, { role: 'ai', text: '', actions: acts, usage: e?.usage, error: stopped ? 'Stopped.' : e.message, kind: stopped ? null : e?.kind, status: stopped ? null : e?.status, retry: stopped ? null : q }]);
      if (!stopped) setLast({ ok: false, status: e?.status || 0, kind: e?.kind || null, model: null, preferred: e?.usage?.preferred || pref, fallback: false, tier: e?.usage?.tier, usd: e?.usage?.usd || 0, tried: e?.tried || e?.usage?.tried || null });
    } finally {
      ctl.current = null;
      setLive(null);
      refresh();
    }
  };
  const fresh = () => { ctl.current?.abort(); contents.current = []; convModel.current = ''; setMsgs([]); setText(''); };
  const onKey = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
    if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
  };

  const ready = status?.configured;
  return (
    <section ref={root} className={'as ' + side + (open ? ' on' : '') + (min ? ' min' : '')} role="dialog" aria-label="Atlas assistant" aria-hidden={!open} inert={open ? undefined : ''}
      style={off ? { '--dx': `${off.x}px`, '--dy': `${off.y}px` } : undefined}>
      <header className="as-h" onPointerDown={onGrab}>
        <span className="as-mark" aria-hidden="true">問</span>
        <div className="as-title">
          <h4>Atlas assistant</h4>
          <p>{min ? (busy ? 'Working…' : plain([...msgs].reverse().find((m) => m.role === 'ai')?.text) || 'Tap to open') : `${label(pref)} · ${tier === 'priority' ? 'Priority' : 'Standard'}`}</p>
        </div>
        {onHelp && !min && <button type="button" className="as-ic as-help" onClick={onHelp} title="How the trip planner works · data sources" aria-label="How the trip planner works"><b aria-hidden="true">?</b></button>}
        <button type="button" className="as-ic" onClick={() => setMin(!min)} aria-expanded={!min} aria-label={min ? 'Open the chat' : 'Fold the chat'} title={min ? 'Open the chat' : 'Fold the chat'}>
          <svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true" style={{ transform: min ? 'rotate(180deg)' : undefined }}><path d="M5 8l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
        {msgs.length > 0 && !min && <button type="button" className="as-ic" onClick={fresh} title="New conversation" aria-label="New conversation">
          <svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true"><path d="M4 10a6 6 0 1 0 1.8-4.3M4 3.5v3.3h3.3" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>}
        <button type="button" className="as-ic" onClick={onClose} aria-label="Close the assistant">
          <svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
        </button>
      </header>

      {!min && (() => {
        const cur = status?.billing_currency || { code: 'USD', symbol: '$', per_usd: 1 };
        const rm = (usd) => `${cur.symbol}${amt(usd * cur.per_usd)}`;
        const std = status?.price_usd_per_million_tokens?.[pref], pri = status?.price_usd_per_million_tokens_priority?.[pref];
        const conn = PREVIEW || status?.preview ? ['off', 'Not available in the online preview']
          : status == null ? ['wait', 'Checking the connection…']
          : !status.reachable ? ['err', 'Relay not reachable']
          : !status.configured ? ['err', status.where === 'online' ? 'No API key on the site yet' : 'No API key on this computer']
          : !last ? ['ready', 'Ready (API key found)']
          : last.ok ? ['ok', 'Connected']
          : ['err', `Error${last.status ? ` ${last.status}` : ''} · ${(ERROR_TITLE[last.kind] || 'Request failed').replace(/\s*\(\d+\)$/, '')}`];
        const cool = status?.cooling?.[pref];
        return (
          <div className="as-models">
            <div className="as-mrow">
              <label className="as-msel"><span>Model</span>
                <select value={pref} onChange={(e) => setPref(e.target.value)} disabled={busy} aria-label="Preferred model">
                  {models.map((m) => <option key={m} value={m}>{label(m)}</option>)}
                </select>
              </label>
              <div className="as-tier" role="radiogroup" aria-label="Service tier">
                <button type="button" role="radio" aria-checked={tier === 'standard'} className={tier === 'standard' ? 'on' : ''} disabled={busy} onClick={() => { setTier('standard'); setAskPri(false); }}>Standard</button>
                <button type="button" role="radio" aria-checked={tier === 'priority'} className={tier === 'priority' ? 'on pri' : ''} disabled={busy || !priorityOk} title={priorityOk ? 'Faster under load, about 1.8 times the price; asks you to confirm first' : 'Priority is not offered by this relay'} onClick={() => { if (tier !== 'priority') setAskPri(true); }}>Priority</button>
              </div>
              <label className="as-fb" title="When the preferred model is overloaded or failing, answer with another model"><input type="checkbox" checked={autoFb} disabled={busy} onChange={(e) => setAutoFb(e.target.checked)} /> Auto fallback</label>
            </div>
            <p className="as-conn" aria-live="polite">
              <i className={'as-dot ' + conn[0]} aria-hidden="true" />
              <span className="as-cstate">{conn[1]}</span>
              <span>Preferred: <b>{label(pref)}</b></span>
              <span>Used: <b>{last?.model ? label(last.model) : '—'}</b>{last?.ok && last.fallback ? ' (fallback)' : last && !last.ok ? ' (no answer)' : ''}</span>
              <span>{last?.tier ? (last.tier === 'priority' ? 'Priority' : 'Standard') : (tier === 'priority' ? 'Priority' : 'Standard')}</span>
              {last && <span>{!last.ok && !last.usd ? 'Not billed' : `Last ≈ ${rm(last.usd)}`}</span>}
              {cool > 0 && autoFb && <span className="as-cool">{label(pref)} was busy: tried after the others for {Math.ceil(cool / 60)} min</span>}
            </p>
            {last && !last.ok && last.tried && <p className="as-tried">Tried: {last.tried}</p>}
            {askPri && (
              <div className="as-pri" role="alertdialog" aria-label="Confirm Priority">
                <b>Use Priority for {label(pref)}?</b>
                <p>Priority answers ahead of Standard traffic when Gemini is busy, at about 1.8 times the price (per 1M tokens):</p>
                <table><tbody>
                  <tr><th /><th>Input</th><th>Output + thinking</th><th>A typical question</th></tr>
                  <tr><td>Standard</td><td>US${std?.input?.toFixed(2)}</td><td>US${std?.output_including_thinking?.toFixed(2)}</td><td>≈ {rm(typicalUsd(std))}</td></tr>
                  <tr className="hi"><td>Priority</td><td>US${pri?.input?.toFixed(2)}</td><td>US${pri?.output_including_thinking?.toFixed(2)}</td><td>≈ {rm(typicalUsd(pri))}</td></tr>
                </tbody></table>
                <p className="as-small">A typical question here is about {n0(TYPICAL.input)} tokens in and {n0(TYPICAL.output)} out; planning questions can be several times that. If Google serves a request at Standard after all, it is billed (and counted here) at Standard. The daily limit of {cur.symbol}{status?.limits?.max_cost_per_day} still applies. Priority is on until you switch back or reload the page.</p>
                <div className="as-pri-b">
                  <button type="button" className="as-btn" onClick={() => { setTier('priority'); setAskPri(false); }}>Use Priority</button>
                  <button type="button" className="as-btn ghost" onClick={() => setAskPri(false)}>Keep Standard</button>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      <div className="as-body" ref={body} aria-live="polite">
        {status == null && <p className="as-note">Checking the assistant’s connection…</p>}
        {status?.preview && (
          <div className="as-setup">
            <h5>Not available in the online preview</h5>
            <p>The assistant talks to Google’s Gemini through the small server that comes with the atlas, which keeps your Gemini API key on your own computer. This online preview has no such server.</p>
            <p>Open the Windows ZIP with <b>Start-Dashboard.bat</b> (or run the dev server) to use it.</p>
          </div>
        )}
        {status && !status.preview && !status.reachable && ONLINE && (
          <div className="as-setup">
            <h5>The assistant’s server did not answer</h5>
            <p>Reload the page. If you have been away for a while, you may be asked to sign in again with your email.</p>
            <button type="button" className="as-btn" onClick={check}>Check again</button>
          </div>
        )}
        {status && !status.preview && !status.reachable && !ONLINE && (
          <div className="as-setup">
            <h5>The assistant’s server did not answer</h5>
            <p>Start the atlas with <b>Start-Dashboard.bat</b> from the Windows ZIP, or with <code>npm run dev</code>. A page opened straight from a file, or from another web server, cannot reach Gemini.</p>
            <button type="button" className="as-btn" onClick={check}>Check again</button>
          </div>
        )}
        {status?.reachable && !status.configured && status.where === 'online' && (
          <div className="as-setup">
            <h5>The assistant is not connected yet</h5>
            <p>The person who runs this site has not added the Gemini API key yet (a secret on the site’s server, never in the page). The map and the trip planner work without it.</p>
            <button type="button" className="as-btn" onClick={check}>Check again</button>
          </div>
        )}
        {status?.reachable && !status.configured && status.where !== 'online' && (
          <div className="as-setup">
            <h5>Connect Gemini</h5>
            <ol>
              <li>Open <a href="https://aistudio.google.com/" target="_blank" rel="noreferrer">Google AI Studio</a>, choose <b>Get API key</b>, then <b>Create API key</b>.</li>
              <li>Open PowerShell on this computer and run:<code className="as-cmd">setx GEMINI_API_KEY "your key"</code></li>
              <li>Press <b>Check again</b>. If it still says this, close the atlas window and start it again.</li>
            </ol>
            <p className="as-small">The key stays on this computer. The atlas’s server adds it when it passes your question to Google; it is never in the page or the project files. Never paste the key into this chat.</p>
            <button type="button" className="as-btn" onClick={check}>Check again</button>
          </div>
        )}
        {ready && msgs.length === 0 && !busy && (
          <div className="as-hello">
            {side === 'house' && (() => { const l = enFirst ? 'en' : 'ja', o = l === 'ja' ? 'en' : 'ja'; return (
              <p className="as-greet"><span lang={l}>{GREET[l].text}</span><small lang={o}>{GREET[o].text}</small></p>
            ); })()}
            <p>Ask about places, weather, buses and fares, or have me plan your days. I can also open the right panel on the map for you.</p>
            <div className="as-sugs">{SUGGEST.map((s) => <button key={s} type="button" onClick={() => send(s)}>{s}</button>)}</div>
            {onHelp && <button type="button" className="as-help-link" onClick={onHelp}>How the trip planner works · data sources</button>}
          </div>
        )}
        {msgs.map((m, i) => (m.role === 'me'
          ? <div key={i} className="as-msg me"><p>{m.text}</p></div>
          : (
            <div key={i} className="as-msg ai">
              <span className="as-tag" title="Written by Google's Gemini from this atlas's data">AI</span>
              <Actions acts={m.actions || []} />
              {m.text && <div className="as-txt"><Rich text={m.text} /></div>}
              {m.error && (
                <div className="as-err" role="alert">
                  {m.kind && ERROR_TITLE[m.kind] && <b>{ERROR_TITLE[m.kind]}</b>}
                  <p>{m.error}</p>
                  {m.kind && <p className="as-err-note">The map, the analysis and the trip planner keep working without the assistant.</p>}
                  {m.retry && <button type="button" onClick={() => send(m.retry)} disabled={busy}>Try again</button>}
                </div>
              )}
              {usageLine(m.usage, status?.billing_currency) && !(m.error && !m.usage?.usd) && <p className="as-use" title="Token counts from Gemini; the price is an estimate at the rates of the tier that served it and the exchange rate in assistant-config.json">{usageLine(m.usage, status?.billing_currency)}</p>}
            </div>
          )))}
        {busy && (
          <div className="as-msg ai live">
            <span className="as-tag">AI</span>
            <Actions acts={live} />
            <span className="as-dots" aria-label="Working"><i /><i /><i /></span>
          </div>
        )}
      </div>

      <form className="as-in" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <textarea ref={input} rows={1} value={text} disabled={!ready} placeholder={ready ? 'Ask about Kyoto…' : 'The assistant is not connected'} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} aria-label="Your question" />
        {busy
          ? <button type="button" className="as-send stop" onClick={() => ctl.current?.abort()} aria-label="Stop"><svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><rect x="5" y="5" width="10" height="10" rx="2" fill="currentColor" /></svg></button>
          : <button type="submit" className="as-send" disabled={!ready || !text.trim()} aria-label="Send"><svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true"><path d="M10 16V4M5 9l5-5 5 5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" /></svg></button>}
      </form>
      {ready && (
        <div className="as-meta">
          <div className="as-think" role="radiogroup" aria-label="Thinking level">
            {THINK_MODES.map(([k, l, t]) => <button key={k} type="button" role="radio" aria-checked={mode === k} className={mode === k ? 'on' : ''} title={t} onClick={() => setMode(k)}>{l}</button>)}
          </div>
          {status?.today && (() => {
            const cur = status.billing_currency || { code: 'USD', symbol: '$', per_usd: 1 }, L = status.limits || {}, calls = (n) => `${n} call${n === 1 ? '' : 's'}`;
            if (status.you) return <span className="as-today" title={`Today: you ${calls(status.you.requests)}, the group ${calls(status.today.requests)}. Daily limits: yours ${L.max_requests_per_person_per_day} requests and ${cur.symbol}${L.max_cost_per_person_per_day}; the group's ${L.max_requests_per_day} requests and ${cur.symbol}${L.max_cost_per_day}`}>You ≈ {cur.symbol}{amt(status.you.usd * cur.per_usd)}/{cur.symbol}{L.max_cost_per_person_per_day} · group ≈ {cur.symbol}{amt(status.today.usd * cur.per_usd)}/{cur.symbol}{L.max_cost_per_day}</span>;
            return <span className="as-today" title={`Daily limits: ${L.max_requests_per_day} requests, ${cur.symbol}${L.max_cost_per_day} (assistant-config.json)`}>Today {calls(status.today.requests)} · ≈ {cur.symbol}{amt(status.today.usd * cur.per_usd)} of {cur.symbol}{L.max_cost_per_day}</span>;
          })()}
        </div>
      )}
      <p className="as-foot">Answers are AI-generated from this atlas’s data and can be wrong. Check what matters.</p>
    </section>
  );
}
