// Who is signed in, for the online copy (worker/index.js). The site sits behind Cloudflare Access: only the
// people on the owner's list can sign in (an email and a one-time code). Access passes each request on with a
// signed token (the Cf-Access-Jwt-Assertion header, and the CF_Authorization cookie); this checks that token
// itself, so that if Access were ever switched off or set up wrongly the site stays shut instead of open:
//   - signed (RS256) by one of the team's current keys (https://<team>/cdn-cgi/access/certs, kept for an hour)
//   - for this site's Access application (aud: POLICY_AUD), issued by the team (iss), and not expired
// Only the email in the token is used (to count each person's use of the assistant).
const CERTS_TTL = 3600e3;
const certs = new Map();   // team -> { at, keys: Map(kid -> CryptoKey) }

const b64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), (c) => c.charCodeAt(0));
const part = (s) => JSON.parse(new TextDecoder().decode(b64u(s)));
export const teamHost = (team) => String(team || '').trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');

// the token Access added to the request
export function tokenOf(request) {
  const h = request.headers.get('cf-access-jwt-assertion');
  if (h) return h;
  const m = (request.headers.get('cookie') || '').match(/(?:^|;\s*)CF_Authorization=([^;]+)/);
  return m ? m[1] : '';
}

async function keysOf(team, fetchImpl, now, fresh) {
  const c = certs.get(team);
  if (c && !fresh && now - c.at < CERTS_TTL) return c.keys;
  const r = await fetchImpl(`https://${team}/cdn-cgi/access/certs`);
  if (!r.ok) throw new Error(`certs ${r.status}`);
  const j = await r.json();
  const keys = new Map();
  for (const k of j.keys || []) {
    if (k.kty !== 'RSA' || !k.kid) continue;
    keys.set(k.kid, await crypto.subtle.importKey('jwk', { kty: 'RSA', n: k.n, e: k.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']));
  }
  certs.set(team, { at: now, keys });
  return keys;
}
export const forgetCerts = () => certs.clear();

// { email } when the token is good; else { error } (what was wrong, for the closed page; never the token)
export async function verifyAccess(token, { team, aud, fetchImpl = (...a) => fetch(...a), now = Date.now() }) {
  const host = teamHost(team);
  if (!host || !aud) return { error: 'setup' };
  const bits = String(token || '').split('.');
  if (bits.length !== 3) return { error: 'signin' };
  let head, body;
  try { head = part(bits[0]); body = part(bits[1]); } catch { return { error: 'signin' }; }
  if (head.alg !== 'RS256' || !head.kid) return { error: 'signin' };
  let key;
  try {
    key = (await keysOf(host, fetchImpl, now, false)).get(head.kid) || (await keysOf(host, fetchImpl, now, true)).get(head.kid);   // the team's keys change now and then
  } catch { return { error: 'certs' }; }
  if (!key) return { error: 'signin' };
  let ok = false;
  try { ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64u(bits[2]), new TextEncoder().encode(`${bits[0]}.${bits[1]}`)); } catch { ok = false; }
  if (!ok) return { error: 'signin' };
  const s = now / 1000, auds = Array.isArray(body.aud) ? body.aud : [body.aud];
  if (!auds.includes(aud)) return { error: 'signin' };
  if (body.iss !== `https://${host}`) return { error: 'signin' };
  if (!(body.exp > s) || (body.nbf && body.nbf > s + 60)) return { error: 'signin' };
  const email = String(body.email || '').toLowerCase();
  if (!email) return { error: 'signin' };
  return { email };
}
