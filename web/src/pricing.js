import '@fontsource/kalam/700.css';
import '@fontsource/atkinson-hyperlegible/400.css';
import '@fontsource/atkinson-hyperlegible/700.css';
import './styles/base.css';
import './styles/landing.css';
import { passInfo, refreshPass, startCheckout, claimPass, formatExpiry } from './core/pass.js';
import { serverHealth } from './core/tts.js';

const status = document.getElementById('pass-status');
const btn = document.getElementById('buy-btn');
const note = document.getElementById('buy-note');
const show = (html, kind = 'ok') => { status.hidden = false; status.className = `pass-status ${kind}`; status.innerHTML = html; };

function showActive(info) {
  show(`<strong>Your Week Pass is active</strong> until ${formatExpiry(info.exp)}. Exports from this browser have no watermark. <a href="/app.html">Make a video</a>`);
  btn.textContent = 'Add another week later';
  btn.disabled = true;
}

async function init() {
  const params = new URLSearchParams(location.search);
  if (params.get('return') === '1') {
    const paymentId = params.get('payment_id');
    const st = params.get('status');
    history.replaceState(null, '', '/pricing.html');
    if (st && st !== 'succeeded') {
      show(st === 'processing' ? 'Your payment is processing. Refresh this page in a minute.' : 'The payment didn\'t go through, so you haven\'t been charged. You can try again below.', 'warn');
    } else if (paymentId) {
      show('Confirming your payment…', 'info');
      try { showActive(await claimPass(paymentId)); return; }
      catch (e) { show(`${e.message} Your payment ID is <code>${paymentId.replace(/[^\w-]/g, '')}</code>. Keep it in case you need help.`, 'warn'); }
    }
  }

  const local = passInfo();
  if (local.active) showActive(local);
  refreshPass().then((info) => { if (info.active) showActive(info); else if (local.active) location.reload(); });

  const health = await serverHealth();
  if (health.price) document.getElementById('price').textContent = health.price;
  if (!health.payments && !passInfo().active) {
    btn.disabled = true;
    btn.textContent = 'Week Pass opens soon';
    note.textContent = 'Payments are being set up. Everything else is free to use right now.';
  }
}

document.getElementById('buy').addEventListener('submit', async (e) => {
  e.preventDefault();
  btn.disabled = true; btn.textContent = 'Opening checkout…';
  try { await startCheckout(document.getElementById('buy-email').value.trim()); }
  catch (err) { show(err.message, 'warn'); btn.disabled = false; btn.textContent = 'Get the Week Pass'; }
});

document.getElementById('restore').addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = document.getElementById('restore-id').value.trim();
  if (!id) return;
  show('Checking your payment…', 'info');
  try { showActive(await claimPass(id)); } catch (err) { show(err.message, 'warn'); }
});

init();
