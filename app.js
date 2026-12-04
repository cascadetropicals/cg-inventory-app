import { VERSION, TZ, API_URL, GOOGLE_CLIENT_ID } from './config.js';
import { api, isDemo, setSession, setExpiredHandler } from './api.js';
import { t, setLang, getLang } from './i18n.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = n => Number(n).toLocaleString('en-US');                       // #,###
const store = { get: k => { try { return localStorage.getItem('cginv_' + k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem('cginv_' + k, v); } catch (e) { /* ignore */ } } };
const dtf = new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'numeric', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const fmt = ms => ms ? dtf.format(new Date(ms)) : t('never');                // always date + time, Pacific
const DAY = 864e5;

const ICON = {
  count: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', invAudit: '<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"/>',
  plug: '<path d="M12 3v8M8 7l4 4 4-4"/><path d="M5 14h14l-1.5 7h-11z"/>', plugAudit: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.5-4.5"/>',
  label: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.2"/>'
};
const TABS = [['count', 'tabCount'], ['invAudit', 'tabInvAudit'], ['plug', 'tabPlug'], ['plugAudit', 'tabPlugAudit'], ['label', 'tabLabel']];

const S = { user: '', view: 'count', data: null, f: { inv: new Set(), plug: new Set() }, rp: { size: 'All', loc: 'All' }, busy: false };

/* ---------- small UI helpers ---------- */
let toastTimer;
function toast(msg, kind = '') { const el = $('#toast'); el.textContent = msg; el.className = 'toast ' + kind; el.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 3200); }
function confirmBox(msg) {
  return new Promise(res => {
    const sh = $('#sheet'); sh.innerHTML = `<div class="box" role="dialog" aria-modal="true"><p>${esc(msg)}</p><button class="btn primary" data-r="1">${esc(t('yes'))}</button><button class="btn quiet" data-r="0">${esc(t('no'))}</button></div>`;
    sh.hidden = false; const done = v => { sh.hidden = true; sh.onclick = null; res(v); };
    sh.onclick = e => { const b = e.target.closest('[data-r]'); if (b) done(b.dataset.r === '1'); else if (e.target === sh) done(false); };
    sh.querySelector('.primary').focus();
  });
}
const setPill = txt => { $('#pill').textContent = txt; };

/* ---------- sign-in: tap your name, then Google (demo: a stub button) ---------- */
const ERR = { OFFLINE: 'errOffline', BAD_RESPONSE: 'errOffline', CHANGED: 'errChanged', NOPLANTNO: 'errPlantNo', BAD_QTY: 'errQty', BAD_PLANT: 'errPlant', BUSY: 'errBusy', BAD_TOKEN: 'errLogin', BAD_NAME: 'errName' };
const errText = code => ERR[code] ? t(ERR[code]) : `${t('errGeneric')} (${code})`;
const siMsg = m => { $('#siMsg').textContent = m || ''; };
async function showSignin() {
  $('#app').hidden = true; $('#signin').hidden = false; $('#siBrand').textContent = t('appName'); siMsg('');
  $('#siTitle').textContent = t('pickName'); $('#siHint').textContent = t('pickNameHint'); $('#siStep1').hidden = false; $('#siStep2').hidden = true;
  let names = await api.names();
  if (names.length) store.set('names', JSON.stringify(names));
  else { try { names = JSON.parse(store.get('names') || '[]'); } catch (e) { names = []; } }          // remembered list works offline
  $('#nameList').innerHTML = names.length ? names.map(n => `<button class="btn name" data-name="${esc(n)}">${esc(n)}</button>`).join('') : `<p class="muted">${esc(t('noNames'))}</p>`;
  const last = store.get('user');
  if (last && names.includes(last)) pickName(last);
}
function pickName(n) {                                // "Is this you?" on every open (shared tablets)
  $('#siStep1').hidden = true; $('#siStep2').hidden = false; $('#siIs').textContent = t('isThis'); $('#siName').textContent = n;
  $('#siGoogle').textContent = t(isDemo ? 'continueDemo' : 'yesMe'); $('#siGoogle').hidden = false; $('#gbox').hidden = true; siMsg('');
  $('#siBack').textContent = t('switchUser'); $('#siGoogle').dataset.name = n;
}
const isDark = () => document.documentElement.dataset.theme === 'dark' || (document.documentElement.dataset.theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
let gisLoad;
const loadGis = () => gisLoad || (gisLoad = new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = res; s.onerror = () => { gisLoad = null; rej(new Error('gis')); }; document.head.appendChild(s); }));
async function continueAs(name) {
  if (isDemo) return enter(name, '');
  const saved = store.get('sess_' + name);
  if (saved) return enter(name, saved);               // a valid session skips Google; an expired one comes back here
  showGoogle(name);
}
async function showGoogle(name) {
  const box = $('#gbox'); $('#siGoogle').hidden = true; box.hidden = false; box.innerHTML = ''; siMsg('');
  if (/^http:\/\/localhost/.test(API_URL)) {          // local test backend only: no Google involved
    box.innerHTML = `<button class="btn primary" id="siTest">${esc(t('testSignin'))}</button>`;
    $('#siTest').onclick = async () => { const r = await api.login('TEST', name); r.ok ? (store.set('sess_' + name, r.session), enter(name, r.session)) : siMsg(errText(r.error)); };
    return;
  }
  try { await loadGis(); } catch (e) { return siMsg(t('errOffline')); }
  google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: async resp => {
    siMsg(t('signingIn')); const r = await api.login(resp.credential, name);
    if (!r.ok) return siMsg(errText(r.error));
    store.set('sess_' + name, r.session); enter(name, r.session);
  } });
  google.accounts.id.renderButton(box, { theme: isDark() ? 'filled_black' : 'outline', size: 'large', shape: 'pill', text: 'continue_with', width: 280, locale: getLang() });
}
async function enter(name, sess) {
  S.user = name; store.set('user', name); setSession(sess);
  if (!await reload()) return;                        // reload() sends us back to sign-in if the session is over
  $('#signin').hidden = true; $('#app').hidden = false; render();
}
setExpiredHandler(async () => {                       // session over: forget it and ask for Google again right away
  const n = S.user; if (n) store.set('sess_' + n, ''); setSession(''); S.data = null;
  await showSignin(); if (n && !$('#siStep2').hidden) showGoogle(n);
});

/* ---------- data ---------- */
async function reload() {
  const d = await api.load();
  if (d && d.ok === false) { if (d.error !== 'SESSION_EXPIRED') toast(errText(d.error), 'err'); return false; }
  S.data = d; return true;
}

/* ---------- shell ---------- */
function renderShell() {
  document.title = t('appName'); $('#brandTxt').textContent = t('appName'); setPill(S.user);
  $('#demoBar').hidden = !isDemo; $('#demoBar').textContent = t('demo');
  $('#tabs').innerHTML = TABS.map(([id, k]) => `<button class="tab" data-tab="${id}" aria-current="${S.view === id}"><svg viewBox="0 0 24 24">${ICON[id]}</svg><span>${esc(t(k))}</span></button>`).join('');
}
function render() {
  renderShell(); const v = $('#view');
  if (!S.data) { v.innerHTML = `<p class="muted">${esc(t('loading'))}</p>`; return; }
  v.innerHTML = { count: () => formView('count'), plug: () => formView('plug'), label: () => formView('label'), invAudit: () => auditView('inv'), plugAudit: () => auditView('plug'), recent: recentView }[S.view]();
  if (['count', 'plug', 'label'].includes(S.view)) bindForm(S.view);
}
function renderMenu() {
  const th = store.get('theme') || 'auto', lg = getLang();
  $('#menu').innerHTML = `<div class="panel" role="dialog" aria-modal="true">
    <button class="btn" data-go="recent">${esc(t('recent'))}</button>
    <h2>${esc(t('language'))}</h2><div class="seg"><button class="btn" data-lang="es" aria-pressed="${lg === 'es'}">Español</button><button class="btn" data-lang="en" aria-pressed="${lg === 'en'}">English</button></div>
    <h2>${esc(t('theme'))}</h2><div class="seg">${[['auto', 'themeAuto'], ['light', 'themeLight'], ['dark', 'themeDark']].map(([k, l]) => `<button class="btn" data-theme="${k}" aria-pressed="${th === k}">${esc(t(l))}</button>`).join('')}</div>
    <h2>${esc(S.user)}</h2><button class="btn" data-act="switch">${esc(t('switchUser'))}</button><button class="btn" data-act="signout">${esc(t('signOut'))}</button>
    <p class="muted" style="font-size:.75rem;margin:10px 0 0">${esc(VERSION)}${isDemo ? ' · demo' : ''}</p></div>`;
  $('#menu').hidden = false;
}

/* ---------- forms: Counting / PlugCounting / LabelCounting ---------- */
const FORM = {
  count: { list: d => d.finished.map(r => r.item), label: 'item', gh: true, size: false, onhand: true },
  plug: { list: d => d.plugs.map(r => r.plant), label: 'plant', gh: true, size: true, onhand: true },
  label: { list: d => d.finished.map(r => r.item), label: 'item', gh: false, size: false, onhand: false }
};
function rowFor(kind, name) { const d = S.data, n = String(name).trim().toLowerCase(); return kind === 'plug' ? d.plugs.find(r => r.plant.toLowerCase() === n) : d.finished.find(r => r.item.toLowerCase() === n); }
function formView(kind) {
  const c = FORM[kind], d = S.data;
  return `<form class="form" id="form" novalidate autocomplete="off">
    <div class="field"><label for="f-upc">${esc(t('upc'))}</label><input id="f-upc" inputmode="numeric" pattern="[0-9]*"></div>
    <div class="field" id="w-plant"><label for="f-plant">${esc(t(c.label === 'item' ? 'item' : 'plant'))}</label><input id="f-plant" list="dl" autocapitalize="off"><datalist id="dl">${c.list(d).sort().map(x => `<option value="${esc(x)}">`).join('')}</datalist></div>
    <div class="field" id="w-qty"><label for="f-qty">${esc(t(kind === 'plug' ? 'qtyPlug' : 'qty'))}</label><input id="f-qty" inputmode="numeric" pattern="[0-9]*"></div>
    ${c.onhand ? `<div class="field"><label for="f-oh">${esc(t('onHand'))}</label><input id="f-oh" readonly tabindex="-1"></div>` : ''}
    <div class="${c.gh && c.size ? 'row2' : ''}">
      ${c.gh ? `<div class="field"><label for="f-gh">${esc(t('greenhouse'))}</label><select id="f-gh"><option value="">${esc(t('chooseOne'))}</option>${d.greenhouses.map(g => `<option>${esc(g)}</option>`).join('')}</select></div>` : ''}
      ${c.size ? `<div class="field"><label for="f-size">${esc(t('size'))}</label><select id="f-size"><option value="">${esc(t('chooseOne'))}</option><option>50</option><option>72</option><option>105</option></select></div>` : ''}
    </div>
    <div class="field"><label for="f-notes">${esc(t('notes'))}</label><textarea id="f-notes"></textarea></div>
    <button class="btn primary" type="submit" id="f-save">${esc(t('save'))}</button></form>`;
}
function bindForm(kind) {
  const f = $('#form'), plant = $('#f-plant'), upc = $('#f-upc'), oh = $('#f-oh');
  const sync = () => { const r = rowFor(kind, plant.value); if (oh) oh.value = r ? num(r.qoh) : ''; };
  plant.addEventListener('input', sync);
  if (S.prefill && kind === 'count') {            // arriving from Recent Plantings
    const pf = S.prefill; S.prefill = null; plant.value = pf.plant; $('#f-qty').value = pf.qty; $('#f-notes').value = pf.notes;
    const gh = $('#f-gh'); if (gh && [...gh.options].some(o => o.value === pf.gh)) gh.value = pf.gh; sync();
  }
  upc.addEventListener('input', () => {                                  // scanning a UPC fills the plant (Forms DD lookup)
    const v = upc.value.trim(); if (v.length < (kind === 'plug' ? 3 : 6)) return;
    const r = kind === 'plug' ? S.data.plugs.find(x => x.barcode === v) : S.data.finished.find(x => x.barcode === v);
    if (r) { plant.value = kind === 'plug' ? r.plant : r.item; sync(); $('#f-qty').focus(); }
  });
  f.addEventListener('submit', async e => {
    e.preventDefault(); if (S.busy) return;
    const qtyEl = $('#f-qty'), r = rowFor(kind, plant.value), qty = qtyEl.value.trim();
    $('#w-plant').classList.toggle('bad', !r); $('#w-qty').classList.toggle('bad', !/^\d+$/.test(qty));
    if (!r) return toast(t('errPlant'), 'err'); if (!/^\d+$/.test(qty)) return toast(t('errQty'), 'err');
    if (kind === 'plug' && !r.plantNo) return toast(t('errPlantNo'), 'err');
    const rec = { plant: kind === 'plug' ? r.plant : r.item, qty: Number(qty), upc: upc.value.trim(), by: S.user, notes: $('#f-notes').value.trim(),
      greenhouse: $('#f-gh')?.value || '', size: $('#f-size')?.value || '' };
    S.busy = true; $('#f-save').disabled = true; setPill('…');
    const res = await api.addCount(kind === 'label' ? 'label' : kind, rec);
    S.busy = false; setPill(S.user);
    if (!res.ok) { $('#f-save').disabled = false; return toast(errText(res.error), 'err'); }
    if (kind !== 'label') await reload();
    toast(`${t('saved')}: ${rec.plant} · ${num(rec.qty)}`, 'ok'); render(); $('#f-upc')?.focus();
  });
}

/* ---------- audit tabs ---------- */
const NOT45 = 'f45', NEG = 'neg';
function auditRows(kind) {
  const d = S.data, f = S.f[kind], now = Date.now(), lim = now - 45 * DAY;
  const src = kind === 'inv' ? d.finished : d.plugs;
  return src.filter(r => {
    if (r.qoh === 0) return false;
    if (kind === 'inv' && r.lastNote === 'zero') return false;           // already zeroed by this action
    if (f.has(NOT45) && !(r.lastCount < lim && (r.lastPlant == null || r.lastPlant < lim))) return false;
    if (kind === 'inv') for (const s of ['2in', '4in', '6in']) if (f.has(s) && r.size !== s) return false;   // AppSheet ANDs every chip
    if (f.has(NEG) && !(r.qoh < 0)) return false;
    return true;
  }).sort((a, b) => (kind === 'inv' ? a.item : a.plant).localeCompare(kind === 'inv' ? b.item : b.plant));
}
function auditView(kind) {
  const f = S.f[kind], rows = auditRows(kind), total = (kind === 'inv' ? S.data.finished : S.data.plugs).filter(r => r.qoh !== 0).length;
  const chips = (kind === 'inv' ? [[NOT45, 'fNot45'], ['2in', 'f2'], ['4in', 'f4'], ['6in', 'f6'], [NEG, 'fNeg']] : [[NOT45, 'fNot45'], [NEG, 'fNeg']]);
  const rowHtml = r => {
    const name = kind === 'inv' ? r.item : r.plant, neg = r.qoh < 0;
    const extra = kind === 'inv' ? `<span>${esc(t('startQty'))} <b>${num(r.startQty)}</b></span><span>${esc(t('qtyAvail'))} <b>${num(r.avail)}</b></span><span>${esc(t('avail2'))} <b>${num(r.avail2)}</b></span><span>${esc(t('code'))} <b>${esc(r.code)}</b></span>` : `<span>${esc(t('startQty'))} <b>${num(r.startQty)}</b></span>`;
    return `<button class="item" data-zero="${esc(name)}" data-fp="${r.qoh}|${r.lastCount}"><span class="qoh ${neg ? 'neg' : ''}">${num(r.qoh)}</span><h3>${esc(name)}<span class="tag size">${esc(r.size)}</span></h3>
      <div class="meta"><span>${esc(t('lastCount'))} <b>${esc(fmt(r.lastCount))}</b></span><span>${esc(t('lastPlant'))} <b>${esc(fmt(r.lastPlant))}</b></span>${extra}</div></button>`;
  };
  return `<div class="chips">${chips.map(([id, k]) => `<button class="chip" data-chip="${id}" data-kind="${kind}" aria-pressed="${f.has(id)}">${esc(t(k))}</button>`).join('')}</div>
    <p class="count">${num(rows.length)} ${esc(t('shown'))} ${num(total)} ${esc(t('rows'))}</p>
    <div class="list">${rows.map(rowHtml).join('') || `<p class="muted">${esc(t('noRows'))}</p>`}</div>`;
}
async function zeroRow(kind, name, fp) {
  if (S.busy) return; if (!await confirmBox(t(kind === 'inv' ? 'setZeroQ' : 'setZeroPlugQ', name))) return;
  S.busy = true; setPill('…'); const res = await api.setZero(kind === 'inv' ? 'finished' : 'plug', name, fp, S.user); S.busy = false; setPill(S.user);
  if (!res.ok) { await reload(); render(); return toast(errText(res.error), 'err'); }
  await reload(); render(); toast(`${t('saved')}: ${name} → 0`, 'ok');
}

/* ---------- menu view: Recent Plantings (last 21 days, built by the sheet) ---------- */
function recentView() {
  const d = S.data, sizes = ['All', ...new Set(d.plantings.map(p => p.size))], locs = ['All', ...new Set(d.plantings.map(p => p.loc))].sort((a, b) => a === 'All' ? -1 : b === 'All' ? 1 : a.localeCompare(b));
  const rows = d.plantings.filter(p => (S.rp.size === 'All' || p.size === S.rp.size) && (S.rp.loc === 'All' || p.loc === S.rp.loc))
    .sort((a, b) => (a.countedAt || 0) - (b.countedAt || 0) || b.plantedAt - a.plantedAt);     // uncounted first, newest planted first
  const sel = (id, label, opts, cur) => `<div class="field"><label for="${id}">${esc(label)}</label><select id="${id}">${opts.map(o => `<option value="${esc(o)}" ${o === cur ? 'selected' : ''}>${esc(o === 'All' ? t('all') : o)}</option>`).join('')}</select></div>`;
  return `<h1>${esc(t('recent'))}</h1><div class="filters">${sel('rp-size', t('rpSize'), sizes, S.rp.size)}${sel('rp-loc', t('rpLoc'), locs, S.rp.loc)}</div>
    <p class="count">${num(rows.length)} ${esc(t('rows'))}</p><div class="list">${rows.map(p => `<button class="item ${p.countedAt ? 'done' : ''}" data-use="${esc(p.key)}" data-q="${p.qty}" data-p="${esc(p.plant)}" data-l="${esc(p.loc)}" ${p.countedAt ? 'disabled' : ''}>
      <span class="qoh">${num(p.qty)}</span><h3>${esc(p.plant)}${p.countedAt ? `<span class="tag">${esc(t('counted'))} · ${esc(fmt(p.countedAt))}</span>` : ''}</h3>
      <div class="meta"><span>${esc(t('rpLoc'))} <b>${esc(p.loc)}</b></span><span>${esc(t('planted'))} <b>${esc(fmt(p.plantedAt))}</b></span><span>${esc(t('by'))} <b>${esc(p.employee)}</b></span></div></button>`).join('') || `<p class="muted">${esc(t('noRows'))}</p>`}</div>`;
}
async function useRow(el) {                    // like AppSheet: confirm, then the Counting form opens pre-filled; the user saves it
  const { use, q, p, l } = el.dataset;
  if (!await confirmBox(t('useQ', num(q), p, l, ''))) return;
  S.prefill = { plant: p, qty: q, gh: l, notes: 'Quick Count ' + use }; S.view = 'count'; render();
}

/* ---------- events ---------- */
document.addEventListener('click', async e => {
  const el = e.target.closest('button,[data-name]'); if (!el) { if (e.target.id === 'menu') $('#menu').hidden = true; return; }
  const d = el.dataset;
  if (d.name && el.closest('#nameList')) return pickName(d.name);
  if (el.id === 'siGoogle') return continueAs(d.name);
  if (el.id === 'siBack') { store.set('user', ''); return showSignin(); }
  if (el.id === 'menuBtn') return renderMenu();
  if (d.tab) { S.view = d.tab; return render(); }
  if (d.chip) { const s = S.f[d.kind]; s.has(d.chip) ? s.delete(d.chip) : s.add(d.chip); return render(); }
  if (d.zero) return zeroRow(S.view === 'invAudit' ? 'inv' : 'plug', d.zero, d.fp);
  if (d.use) return useRow(el);
  if (d.go) { $('#menu').hidden = true; S.view = d.go; return render(); }
  if (d.lang) { setLang(d.lang); store.set('lang', d.lang); renderMenu(); return render(); }
  if (d.theme) { store.set('theme', d.theme); if (d.theme === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = d.theme; return renderMenu(); }
  if (d.act === 'switch') { $('#menu').hidden = true; store.set('user', ''); setSession(''); S.data = null; return showSignin(); }
  if (d.act === 'signout') { $('#menu').hidden = true; store.set('sess_' + S.user, ''); store.set('user', ''); S.user = ''; setSession(''); S.data = null; return showSignin(); }
});
document.addEventListener('change', e => {
  if (e.target.id === 'rp-size') { S.rp.size = e.target.value; render(); } if (e.target.id === 'rp-loc') { S.rp.loc = e.target.value; render(); }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') { $('#menu').hidden = true; if (!$('#sheet').hidden) $('#sheet').click(); } });

/* ---------- start ---------- */
setLang(store.get('lang') || 'es');
if (store.get('theme') === 'auto') document.documentElement.removeAttribute('data-theme');
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
$('#demoBar').hidden = !isDemo; $('#demoBar').textContent = t('demo');
showSignin();
