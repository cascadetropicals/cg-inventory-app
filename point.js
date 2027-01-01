// Feedback button: tap the thing, the app takes the screenshot. Same way as in the CRM, CT App, Count Cycle and Avail CG (copied from there).
// 1. A dark bar asks what the feedback is about. 2. The tap makes a screenshot with that thing outlined. 3. Problem, Idea or Confusing, one line of text, Send.
// The monthly questions are separate (feedback.js). Server side: feedback() in CGInventoryApp.gs.
import { VERSION } from './config.js';
import { api } from './api.js';
import { t, getLang } from './i18n.js';
import { shrink, images } from './feedback.js';

const LIMIT = 10000, MAX_CHARS = 900000, EDGE = 1400, MARK = '#d9730d', MAX = 3, KINDS = ['Problem', 'Idea', 'Confusing'];
const $ = (s, r = document) => r.querySelector(s);
const mk = (tag, props, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props || {})) k === 'text' ? e.textContent = v : e.setAttribute(k, v); e.append(...kids); return e; };
let screenName = () => '', stopPicking = null, entry = null, photos = [], form = null;   // entry = { id, kind, text }, photos = [{ b64, auto }]

export const isPointing = () => !!stopPicking || !!form;
export function startPointing(nameOfScreen) {                                 // the Feedback button
  if (isPointing()) return; screenName = nameOfScreen;
  entry = null; photos = []; pick();
}

/* ---------- what was tapped ---------- */
const cut = (s, n) => { const x = String(s || '').replace(/\s+/g, ' ').trim(); return x.length > n ? x.slice(0, n - 1) + '…' : x; };
function nameOf(e) {
  if (e.matches('.fld')) { const v = $('textarea,input,select', e); return cut($('label', e).textContent.replace('*', '') + (v && v.value ? ': ' + v.value : ''), 90); }
  if (e.matches('.tb .tr:not(.th) .c')) {                                     // table cell: column title and value
    const col = [...e.parentNode.children].indexOf(e), head = e.closest('.tb').querySelector('.th').children[col];
    return cut((head ? head.textContent.replace(/[↑↓]/g, '').trim() + ': ' : '') + (e.textContent.trim() || '-'), 90);
  }
  return cut(e.getAttribute('aria-label') || e.placeholder || e.textContent, 60);
}
function targetOf(node) {                                                     // the nearest thing a person would name
  if (!node || !node.closest) return null;
  const hit = node.closest('button,a,.opt') || node.closest('.fld,.tb .c,.searchbar,.fbar label,.already') || node.closest('.brand,.viewhead,.empty,.saveRow');
  return hit && nameOf(hit) ? hit : null;
}
function whereOf(e) {                                                         // Screen > plant > "thing", in the words on the screen
  const out = [e && e.closest('.top') ? t('ptTop') : screenName()];
  if (!e) return out.concat(t('ptWhole')).join(' > ');
  const row = e.closest('.tb .tr:not(.th)'), plant = row && $('.c1', row);
  if (plant && plant !== e) out.push(cut(plant.firstChild.textContent, 70));
  return out.concat(`"${nameOf(e)}"`).join(' > ');
}

/* ---------- picking ---------- */
function pick(back) {                                                         // back = the place the form was about, when "Pick something else" was tapped
  const off = new AbortController(), frame = mk('div', { class: 'pickbox', 'data-fbui': '', hidden: '' }), text = mk('b', { role: 'status', text: t('ptTap') });
  const whole = mk('button', { type: 'button', class: 'all', text: t('ptWhole') }), cancel = mk('button', { type: 'button', text: t('ptCancel') });
  const bar = mk('div', { class: 'pickbar', 'data-fbui': '', role: 'region', 'aria-label': t('fbTitle') }, text, whole, cancel);
  const own = e => !!(e.target.closest && e.target.closest('[data-fbui]')), on = (n, f) => document.addEventListener(n, f, { capture: true, signal: off.signal, passive: false });
  const show = x => { frame.hidden = !x; if (!x) return; const r = x.getBoundingClientRect(); Object.assign(frame.style, { left: r.left - 3 + 'px', top: r.top - 3 + 'px', width: r.width + 6 + 'px', height: r.height + 6 + 'px' }); };
  const stop = () => { off.abort(); bar.remove(); frame.remove(); document.documentElement.classList.remove('picking'); if (stopPicking === stop) stopPicking = null; };
  const quit = () => { stop(); if (back) return openForm(back, null); entry = null; photos = []; };
  let chosen = false;
  const choose = async x => {
    if (chosen) return; chosen = true; show(x); text.textContent = t('ptShot'); whole.remove(); cancel.remove();
    const where = whereOf(x), shot = await screenshot(x); if (stopPicking !== stop) return; stop();
    photos = photos.filter(p => !p.auto); if (shot) photos.unshift(shot); photos = photos.slice(0, MAX);   // a new pick replaces the old screenshot, own photos stay
    openForm(where, !!shot);
  };
  whole.addEventListener('click', () => choose(null)); cancel.addEventListener('click', quit);
  // Nothing behind the tap may react: every press is caught before the app sees it, so picking never saves or changes a count. Scrolling still works.
  on('click', e => { if (own(e)) return; e.preventDefault(); e.stopImmediatePropagation(); choose(targetOf(e.target)); });
  for (const n of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'dblclick', 'touchstart', 'touchend', 'touchmove', 'submit', 'input', 'change'])
    on(n, e => { if (own(e)) return; e.stopImmediatePropagation(); if (n === 'mousedown' || n === 'submit') e.preventDefault(); });
  on('mouseover', e => { if (!chosen) show(own(e) ? null : targetOf(e.target)); }); on('scroll', () => { if (!chosen) show(null); });
  on('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); if (!chosen) quit(); }
    else if (!own(e) && e.key !== 'Tab') { e.preventDefault(); e.stopImmediatePropagation(); }
  });
  stopPicking = stop; document.documentElement.classList.add('picking'); document.body.append(frame, bar); whole.focus({ preventScroll: true });
}

/* ---------- screenshot ---------- */
let library = null;
const loadLibrary = () => library || (library = new Promise((ok, no) => { const s = mk('script', { src: 'html2canvas.min.js?v=1.4.1' }); s.onload = ok; s.onerror = () => { library = null; s.remove(); no(new Error('load')); }; document.head.append(s); }));
// Long tables and lists: only the rows on the screen are copied (the audit has more than 1,000 rows, a phone would need far too long).
function offScreen() {
  const skip = new Set(), gaps = [];
  for (const sel of ['.tb', '#f-opts']) {
    const box = $(sel); if (!box || !box.getClientRects().length) continue;
    const rows = [...box.children].filter(r => !r.matches('.th')), seen = rows.filter(r => { const b = r.getBoundingClientRect(); return b.bottom > -60 && b.top < innerHeight + 60; });
    if (!seen.length || seen.length === rows.length) continue;
    const first = rows[0].getBoundingClientRect().top, a = seen[0].getBoundingClientRect().top, b = seen[seen.length - 1].getBoundingClientRect().bottom, last = rows[rows.length - 1].getBoundingClientRect().bottom;
    const keep = new Set(seen); rows.forEach(r => { if (!keep.has(r)) skip.add(r); });
    gaps.push({ sel, head: !!$('.th', box), above: a - first, below: last - b });
  }
  return { skip, gaps };
}
function prepareCopy(doc, gaps) {                                             // changes only the copy that is drawn, never the page itself
  const win = doc.defaultView;
  doc.head.append(Object.assign(doc.createElement('style'), { textContent: '*,*::before,*::after{animation:none!important;transition:none!important;content-visibility:visible!important;box-shadow:none!important;text-shadow:none!important}.logo{background-image:url(icon-192.png)!important}' }));
  const space = h => { const d = doc.createElement('div'); d.style.cssText = `height:${h}px;min-height:${h}px`; return d; };
  for (const g of gaps) { const box = $(g.sel, doc); if (!box) continue; box.insertBefore(space(g.above), g.head ? $('.th', box).nextSibling : box.firstChild); box.append(space(g.below)); }
  for (const sel of ['#list', '#f-opts', '#chips']) { const a = $(sel), b = $(sel, doc); if (a && b) { b.scrollTop = a.scrollTop; b.scrollLeft = a.scrollLeft; } }
  // Typed text in a field is drawn in the wrong place by the library: show it as a plain box instead.
  doc.querySelectorAll('input,textarea,select').forEach(x => {
    if (/^(checkbox|radio|file|hidden)$/.test(x.type)) return;
    const words = x.matches('select') ? (x.options[x.selectedIndex] || {}).text || '' : x.value || x.placeholder, cs = win.getComputedStyle(x), box = doc.createElement('div'), many = x.matches('textarea');
    for (const p of ['position', 'top', 'left', 'right', 'bottom', 'width', 'height', 'min-width', 'min-height', 'margin', 'padding', 'border', 'border-radius', 'box-sizing', 'flex', 'grid-area', 'z-index', 'background-color', 'color', 'font', 'letter-spacing']) box.style.setProperty(p, cs.getPropertyValue(p));
    if (!x.value) box.style.opacity = '.6';
    for (const [p, v] of [['display', 'flex'], ['align-items', many ? 'flex-start' : 'center'], ['white-space', many ? 'pre-wrap' : 'nowrap'], ['overflow', 'hidden'], ['overflow-wrap', 'anywhere'], ['justify-content', cs.textAlign === 'center' ? 'center' : 'flex-start']]) box.style.setProperty(p, v, 'important');
    box.textContent = words; x.replaceWith(box);
  });
}
function screenshot(target) {                                                 // the visible screen as JPEG, or null when it did not work (the form opens without it)
  const make = async () => {
    await loadLibrary(); if (target) target.setAttribute('data-fbpick', '');
    const w = innerWidth, h = innerHeight, scale = Math.min(2, EDGE / Math.max(w, h)), { skip, gaps } = offScreen(); let box = null;
    const c = await window.html2canvas(document.body, { x: 0, y: 0, width: w, height: h, windowWidth: w, windowHeight: h, scale, logging: false, backgroundColor: getComputedStyle(document.body).backgroundColor,
      ignoreElements: e => skip.has(e) || e.hasAttribute('data-fbui') || /^(DIALOG|NOSCRIPT)$/.test(e.tagName) || e.tagName === 'IFRAME' || e.id === 'toast',
      onclone: d => { prepareCopy(d, gaps); const m = $('[data-fbpick]', d); if (m) box = m.getBoundingClientRect(); } });   // the place is measured in the copy, so it is right in scrolled tables too
    if (box) { const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.strokeStyle = MARK; g.lineWidth = 3 * scale; const x = Math.max(2, box.left), y = Math.max(2, box.top), r = Math.min(w - 2, box.right), b = Math.min(h - 2, box.bottom); g.strokeRect(x * scale, y * scale, (r - x) * scale, (b - y) * scale); }
    let q = .78, u = c.toDataURL('image/jpeg', q); while (u.length > MAX_CHARS && q > .3) { q -= .15; u = c.toDataURL('image/jpeg', q); }
    return { b64: u.split(',')[1], auto: true };
  };
  return Promise.race([make().catch(e => { console.warn('Screenshot failed: ' + (e && e.message)); return null; }), new Promise(r => setTimeout(r, LIMIT, null))]).finally(() => { if (target) target.removeAttribute('data-fbpick'); });
}

/* ---------- form ---------- */
function openForm(where, shot) {                                              // shot: true = added, false = did not work, null = say nothing
  entry = entry || { id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), kind: '', text: '' };
  let sending = false, moved = false;
  const d = mk('dialog', { class: 'ptform', 'aria-labelledby': 'ptTitle' }), file = mk('input', { type: 'file', accept: 'image/*', multiple: '', hidden: '', id: 'ptFile' }), err = mk('p', { class: 'pterr', role: 'alert' }), say = m => { err.textContent = m; };
  const head = title => { const x = mk('button', { type: 'button', class: 'icon-btn sm', 'aria-label': t('close'), text: '✕' }); x.addEventListener('click', () => { if (!sending) d.close(); }); return mk('header', {}, mk('h2', { id: 'ptTitle', text: title }), x); };
  const again = mk('button', { type: 'button', class: 'btn sm', text: t('ptAgain') }); again.addEventListener('click', () => { moved = true; form = null; d.close(); pick(where); });
  const ta = mk('textarea', { id: 'ptText', rows: '3', maxlength: '500', 'aria-label': t('ptAsk'), placeholder: t('ptAsk' + entry.kind) }); ta.value = entry.text; ta.addEventListener('input', () => { entry.text = ta.value; say(''); });
  const kinds = mk('div', { class: 'ptkinds', role: 'group', 'aria-label': t('ptKind') }, ...KINDS.map(k => { const b = mk('button', { type: 'button', 'data-kind': k, 'aria-pressed': String(entry.kind === k), text: t('pt' + k) });
    b.addEventListener('click', () => { entry.kind = k; [...kinds.children].forEach(c => c.setAttribute('aria-pressed', String(c === b))); ta.placeholder = t('ptAsk' + k); say(''); }); return b; }));
  const info = mk('p', { class: 'ptinfo', text: t(shot ? 'ptShotIn' : 'ptNoShot') }); info.hidden = shot === null;
  const pics = mk('div', { class: 'fbpics' }), more = mk('button', { type: 'button', class: 'btn fbbig', text: t('fbPhoto') }); more.addEventListener('click', () => file.click());
  const draw = () => { more.hidden = photos.length >= MAX; pics.hidden = !photos.length; pics.replaceChildren(...photos.map((p, i) => { const x = mk('button', { type: 'button', 'aria-label': t('fbDel'), text: '✕' }); x.addEventListener('click', () => { if (sending) return; photos.splice(i, 1); if (p.auto) info.hidden = true; say(''); draw(); }); return mk('div', { class: 'fbpic' }, mk('img', { alt: '', src: 'data:image/jpeg;base64,' + p.b64 }), x); })); };
  const add = async list => { if (sending) return; say(''); for (const f of list) { if (photos.length >= MAX) { say(t('fbMax')); break; } try { photos.push({ b64: await shrink(f) }); } catch (e) { say(t('fbBad')); } } draw(); };
  file.addEventListener('change', () => { const l = images(file.files); file.value = ''; add(l); });
  const paste = e => { const l = images(e.clipboardData && e.clipboardData.files); if (l.length) { e.preventDefault(); add(l); } }; document.addEventListener('paste', paste, true);
  d.addEventListener('dragover', e => e.preventDefault()); d.addEventListener('drop', e => { e.preventDefault(); add(images(e.dataTransfer && e.dataTransfer.files)); });
  const go = mk('button', { type: 'button', class: 'btn primary big', id: 'ptSend', text: t('fbSend') });
  go.addEventListener('click', async () => {
    if (sending) return; if (!entry.kind) return say(t('ptNeedKind')); if (ta.value.trim().length < 3) { say(t('ptNeedText')); return ta.focus(); }
    sending = true; say(''); go.textContent = t('fbSending'); const all = [...d.querySelectorAll('button,textarea')]; all.forEach(b => { b.disabled = true; });
    const r = await api.feedback({ id: entry.id, kind: entry.kind, where, q3: ta.value.trim(), photos: photos.map(p => p.b64), lang: getLang(), ver: VERSION });
    sending = false;
    if (!r.ok) { all.forEach(b => { b.disabled = false; }); go.textContent = t('fbSend'); return say(t(r.error === 'FULL' ? 'ptFull' : 'fbFail')); }   // text and pictures stay
    const ok = mk('button', { type: 'button', class: 'btn primary big', text: 'OK' }); ok.addEventListener('click', () => d.close());
    d.replaceChildren(head(t('fbThanks')), mk('p', { text: t(r.lost ? 'ptLost' : 'ptSent') }), ok); ok.focus();
  });
  d.append(head(t('fbTitle')), mk('div', { class: 'ptabout' }, mk('b', { text: where }), again), mk('p', { class: 'ptq', text: t('ptKind') }), kinds, ta, info, pics, more, mk('p', { class: 'fbhint', text: t('fbPaste') }), file, err, go); draw();
  d.addEventListener('cancel', e => { if (sending) e.preventDefault(); });
  d.addEventListener('close', () => { document.removeEventListener('paste', paste, true); d.remove(); if (form === d) form = null; if (!moved) { entry = null; photos = []; } });
  form = d; document.body.append(d); d.showModal(); d.scrollTop = 0; d.focus();
}
