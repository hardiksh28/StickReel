import { track } from './track.js';
// Week Pass on the client: a signed token from our server, kept in localStorage.
// The server signs it after Dodo confirms the payment; here we only store, check expiry,
// and re-verify the signature with the server once per page load.
const KEY = 'stickreel:pass';
const SESSION_KEY = 'stickreel:checkout-session';
const API = (import.meta.env?.VITE_API_URL || '').replace(/\/$/, '');

const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
const write = (v) => { try { v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY); } catch { /* private mode */ } };

export function passInfo() {
  const p = read();
  if (!p?.token || !p.exp) return { active: false };
  return { active: p.exp > Date.now(), exp: p.exp };
}
export const passActive = () => passInfo().active;

async function post(path, body) {
  const res = await fetch(`${API}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `HTTP ${res.status}`), { status: res.status });
  return data;
}

/** Re-check the stored token's signature with the server (drops forged or expired passes). */
export async function refreshPass() {
  const p = read();
  if (!p?.token) return passInfo();
  try {
    const v = await post('/api/pass/verify', { token: p.token });
    if (!v.valid) write(null); else write({ token: p.token, exp: v.exp });
  } catch { /* offline: keep the local copy until its expiry */ }
  return passInfo();
}

export async function startCheckout(email) {
  track('pass_checkout_started');
  const d = await post('/api/pass/checkout', { email });
  try { sessionStorage.setItem(SESSION_KEY, d.session_id || ''); localStorage.setItem(SESSION_KEY, d.session_id || ''); } catch { /* noop */ }
  location.href = d.checkout_url;
}

/** Called on /pricing.html?return=1&payment_id=…&status=… after Dodo's checkout. */
export async function claimPass(paymentId) {
  let sessionId = '';
  try { sessionId = localStorage.getItem(SESSION_KEY) || ''; } catch { /* noop */ }
  const d = await post('/api/pass/claim', { payment_id: paymentId, session_id: sessionId });
  write({ token: d.token, exp: d.exp });
  try { localStorage.removeItem(SESSION_KEY); } catch { /* noop */ }
  return passInfo();
}

export const formatExpiry = (exp) => new Date(exp).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
