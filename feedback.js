// Feedback popup: same questions, timing and photo handling as the other apps. Opens by itself about once a month, never while someone is counting.
import { TZ, VERSION } from './config.js';
import { api } from './api.js';
import { t, getLang } from './i18n.js';
const R = { days: 3, cooldown: 30, snooze: 7, closes: 2, wait: 20000, quiet: 7000, photos: 3, edge: 1400, quality: .78 };
const $ = s => document.querySelector(s), K = 'cginv_fb_';
const get = k => { try { return localStorage.getItem(K + k); } catch (e) { return null; } }, set = (k, v) => { try { localStorage.setItem(K + k, v); } catch (e) { /* private mode */ } };
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let t0 = Date.now(), touched = Date.now(), shown = false, A = null, app = null;
['pointerdown', 'keydown', 'input'].forEach(e => addEventListener(e, () => { touched = Date.now(); }, true));
const open = () => !!$('#fb');

function due() {
  if (shown || open() || !app.idle() || document.hidden) return false;
  if (Date.now() - t0 < R.wait || Date.now() - touched < R.quiet) return false;
  if ((get('days') || '').split(',').filter(Boolean).length < R.days) return false;
  if (get('month') === today().slice(0, 7) && Number(get('closed') || 0) >= R.closes) return false;
  if (Date.now() < Number(get('snooze') || 0) || Date.now() - Number(get('last') || 0) < R.cooldown * 864e5) return false;
  return !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
}
export function startFeedback(hooks) {                                       // hooks: idle(), sheet(title), close(), toast(text)
  app = hooks;
  new MutationObserver(() => { t0 = Date.now(); }).observe($('#app'), { attributes: true, attributeFilter: ['hidden'] });   // the 20 s count from signing in, not from opening the page
  document.addEventListener('paste', e => { if (!open()) return; const f = images(e.clipboardData?.files); if (f.length) { e.preventDefault(); add(f); } });
  document.addEventListener('dragover', e => { if (open()) e.preventDefault(); });
  document.addEventListener('drop', e => { if (open()) { e.preventDefault(); add(images(e.dataTransfer?.files)); } });
  const file = document.createElement('input'); file.type = 'file'; file.accept = 'image/*'; file.multiple = true; file.hidden = true; file.id = 'fbFile'; document.body.append(file);
  file.addEventListener('change', () => { const f = images(file.files); file.value = ''; add(f); });
  setInterval(() => { if (app.idle()) { const d = (get('days') || '').split(',').filter(Boolean), n = today(); if (!d.includes(n)) set('days', [...d, n].slice(-60).join(',')); } if (due()) showFeedback(true); }, 5000);
}
export const images = l => [...(l || [])].filter(f => /^image\//.test(f.type));
export const shrink = f => new Promise((ok, no) => {
  const i = new Image(), u = URL.createObjectURL(f);
  i.onload = () => { const k = Math.min(1, R.edge / Math.max(i.width, i.height)), c = document.createElement('canvas'); c.width = Math.round(i.width * k); c.height = Math.round(i.height * k);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(i, 0, 0, c.width, c.height); URL.revokeObjectURL(u); ok(c.toDataURL('image/jpeg', R.quality).split(',')[1]); };
  i.onerror = () => { URL.revokeObjectURL(u); no(); }; i.src = u;
});
async function add(files) {
  for (const f of files) { if (!open()) return; if (A.photos.length >= R.photos) { app.toast(t('fbMax')); break; } try { A.photos.push(await shrink(f)); } catch (e) { app.toast(t('fbBad')); } }
  if (open() && files.length) { A.step = 2; draw(); }
}
export function showFeedback(auto) {
  if (open()) return; if (auto) shown = true;
  if (!A) A = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), q1: 0, q2: 0, q3: '', photos: [] };   // a closed or failed answer is kept until it is sent
  A.step = 0; A.auto = auto; app.sheet(t('fbTitle'));
  $('#overlay .body').innerHTML = '<div id="fb"></div>'; draw();
  const ov = $('#overlay'); ov.onclick = e => { if (e.target === ov || e.target.closest('[data-x]')) dismiss(); };
}
function dismiss() {
  if (A.auto) { const m = today().slice(0, 7); set('closed', String((get('month') === m ? Number(get('closed') || 0) : 0) + 1)); set('month', m); set('snooze', String(Date.now() + R.snooze * 864e5)); }
  app.close();
}
function draw() {
  const el = $('#fb'), s = A.step, q = s === 0 ? 'q1' : 'q2', cam = '<svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/></svg>';
  const pics = A.photos.map((p, i) => `<div class="fbpic"><img alt="" src="data:image/jpeg;base64,${p}"><button type="button" data-del="${i}" aria-label="${esc(t('fbDel'))}">✕</button></div>`).join('');
  el.innerHTML = s < 2
    ? `<p class="fbq">${esc(t(s === 0 ? 'fbQ1' : 'fbQ2'))}</p><div class="fbscale" role="radiogroup">${t('fbScale').map((x, i) => `<button type="button" role="radio" aria-checked="${A[q] === i + 1}" data-s="${i + 1}"><i></i>${i + 1} – ${esc(x)}</button>`).join('')}</div>
      <div class="fbfoot"><button type="button" class="btn sm" data-photo>${cam}${esc(t('fbPhoto'))}</button><button type="button" class="btn sm" data-skip>${esc(t('fbSkip'))}</button></div>`
    : `<label class="fbq" for="fbText">${esc(t('fbQ3'))}</label><textarea id="fbText" maxlength="500">${esc(A.q3)}</textarea><button type="button" class="btn fbbig" data-photo>${cam}${esc(t('fbPhoto'))}</button>
      ${pics ? `<div class="fbpics">${pics}</div>` : ''}<p class="fbhint">${esc(t('fbPaste'))}</p><div class="fbfoot"><button type="button" class="btn sm" data-back>${esc(t('fbBack'))}</button><button type="button" class="btn primary" data-send>${esc(t('fbSend'))}</button></div>`;
  $('#fbText')?.addEventListener('input', e => { A.q3 = e.target.value; });
  el.onclick = e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.s) { A[q] = Number(d.s); A.step++; draw(); } else if ('skip' in d) { A.step++; draw(); } else if ('back' in d) { A.step = 0; draw(); }
    else if ('photo' in d) $('#fbFile').click(); else if (d.del) { A.photos.splice(Number(d.del), 1); draw(); } else if ('send' in d) send(b);
  };
}
async function send(b) {
  if (!A.q1 && !A.q2 && !A.q3.trim() && !A.photos.length) return app.toast(t('fbEmpty'));
  b.disabled = true; b.textContent = t('fbSending');
  const r = await api.feedback({ id: A.id, q1: A.q1 || '', q2: A.q2 || '', q3: A.q3, photos: A.photos, lang: getLang(), ver: VERSION });
  if (!r.ok) { if (open()) { b.disabled = false; b.textContent = t('fbSend'); } return app.toast(t('fbFail')); }
  A = null; set('last', String(Date.now())); if (open()) app.close(); app.toast(t('fbThanks'));
}
