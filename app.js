import { VERSION, TZ, API_URL, GOOGLE_CLIENT_ID } from './config.js';
import { api, isDemo, setSession, setExpiredHandler } from './api.js';
import { t, setLang, getLang } from './i18n.js';
import { startScan, preload } from './scan.js';
import { startFeedback } from './feedback.js';
import { startPointing, isPointing } from './point.js';
import { newsBadge, newsCount, newsList } from './whatsnew.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = n => Number(n).toLocaleString('en-US');                       // #,###
const store = { get: k => { try { return localStorage.getItem('cginv_' + k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem('cginv_' + k, v); } catch (e) { /* ignore */ } } };
const dtf = new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'numeric', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const fmt = ms => ms ? dtf.format(new Date(ms)) : t('never');                // always date + time, Pacific
const norm = s => String(s ?? '').toLowerCase();
const DAY = 864e5;

// Same icon style as the Planting app's bottom bar (24 px line icons)
const ICON = {
  count: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', invAudit: '<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"/>',
  plug: '<path d="M6 11h12l-1.5 9h-9z"/><path d="M12 11V5"/><path d="M12 8c-3 0-4-2-4-4 3 0 4 1 4 4zM12 8c0-2 1-3 4-3 0 2-1 3-4 3z"/>', plugAudit: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.5-4.5"/>',
  label: '<path d="M3 12l9-9h8v8l-9 9z"/><circle cx="16" cy="8" r="1.4"/>'
};
const TABS = [['count', 'tabCount'], ['invAudit', 'tabInvAudit'], ['plug', 'tabPlug'], ['plugAudit', 'tabPlugAudit'], ['label', 'tabLabel']];

const S = { user: '', view: 'count', data: null, f: { inv: new Set(), plug: new Set() }, rp: { size: 'All', loc: 'All' }, q: '', status: 'saved', queue: [], sent: {}, syncForm: null };
const day = ms => new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'numeric', day: 'numeric', year: 'numeric' }).format(new Date(ms));   // Pacific day
const jget = (k, d) => { try { return JSON.parse(store.get(k)) ?? d; } catch (e) { return d; } };

/* ---------- small UI helpers (look = Planting app) ---------- */
let toastTimer;
function toast(msg) { const el = $('#toast'); el.textContent = msg; el.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('on'), 4000); }
const PILL = { saved: 'stSaved', saving: 'stSaving', err: 'stErr', offline: 'stOffline' };
function setStatus(s) { S.status = s; const p = $('#pill'); p.className = 'pill ' + (s === 'saved' ? '' : s); const n = S.queue.length; $('#pillText').textContent = n && s === 'offline' ? t('waitingOff', n) : n && s === 'saving' ? t('waiting', n) : t(PILL[s]); }
function closeOverlay() { const ov = $('#overlay'); ov.hidden = true; ov.textContent = ''; document.body.style.overflow = ''; ov.onclick = null; }
function ask(question, yesLabel) {                                         // same dialog as Planting's choice sheets
  return new Promise(res => {
    $('#toast').classList.remove('on');                                     // a message must not cover the answer
    const ov = $('#overlay'), t0 = Date.now(), done = v => { if (v && Date.now() - t0 < 400) return; closeOverlay(); res(v); };   // a double tap on a row must not answer Yes
    ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><header><h2>${esc(question)}</h2><button class="icon-btn" type="button" data-r="0" aria-label="Close">✕</button></header>
      <div class="body choices"><button class="btn primary big choice" type="button" data-r="1">${esc(yesLabel || t('yes'))}</button><button class="btn big choice plain" type="button" data-r="0">${esc(t('no'))}</button></div></div>`;
    ov.hidden = false; document.body.style.overflow = 'hidden';
    ov.onclick = e => { const b = e.target.closest('[data-r]'); if (b) done(b.dataset.r === '1'); else if (e.target === ov) done(false); };
    ov.querySelector('.primary').focus();
  });
}

/* ---------- sign-in: choose your name, then Google (demo: a Continue button) ---------- */
const ERR = { OFFLINE: 'errOffline', BAD_RESPONSE: 'errOffline', CHANGED: 'errChanged', COUNTED: 'errCounted', BAD_LOCATION: 'errLoc', NO_ACCESS: 'errAccess', NOPLANTNO: 'errPlantNo', BAD_QTY: 'errQty', BAD_PLANT: 'errPlant', BUSY: 'errBusy', BAD_TOKEN: 'errLogin', BAD_NAME: 'errName' };
const errText = code => ERR[code] ? t(ERR[code]) : `${t('errGeneric')} (${code})`;
const pickedName = () => {                                                   // from the list, or typed under "Other name"
  const v = $('#nameSel').value; if (v !== '*') return v;
  const n = $('#nameOther').value.replace(/\s+/g, ' ').trim(); if (n.length < 2) return '';
  return [...$('#nameSel').options].map(o => o.value).find(o => o.toLowerCase() === n.toLowerCase()) || n;
};
const loginMsg = m => { $('#loginErr').textContent = m || ''; };
const localTest = /^http:\/\/localhost/.test(API_URL);
let gisLoad, gisReady = false;
const loadGis = () => gisLoad || (gisLoad = new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = res; s.onerror = () => { gisLoad = null; rej(new Error('gis')); }; document.head.appendChild(s); }));
function translateLogin() {
  $('#loginTitle').textContent = t('appName'); $('#loginSub').textContent = t('tagline'); $('#nameLbl').textContent = t('whoWorking');
  const first = $('#nameSel').options[0]; if (first) first.textContent = t('chooseName');
  const oth = $('#nameSel').querySelector('option[value="*"]'); if (oth) oth.textContent = t('otherName'); $('#otherLbl').textContent = t('typeName');
  $('#loginGo').textContent = localTest ? t('testSignin') : t('cont');
  document.querySelectorAll('#loginForm [data-lang]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lang === getLang())));
}
async function showLogin(msg) {
  $('#app').hidden = true; $('#login').hidden = false; loginMsg(msg); $('#gbox').hidden = true; $('#loginGo').hidden = true;
  let names = await api.names();
  if (names.length) store.set('names', JSON.stringify(names));
  else { try { names = JSON.parse(store.get('names') || '[]'); } catch (e) { names = []; } }          // remembered list works offline
  const sel = $('#nameSel'); sel.textContent = '';
  const add = (v, txt) => { const o = document.createElement('option'); o.value = v; o.textContent = txt; sel.append(o); };
  add('', t('chooseName')); names.forEach(n => add(n, n)); add('*', t('otherName')); $('#otherStep').hidden = true; $('#nameOther').value = '';
  if (!names.length) loginMsg(t('noNames'));
  sel.onchange = $('#nameOther').oninput = e => {
    const other = sel.value === '*'; $('#otherStep').hidden = !other; if (other && e.target === sel) $('#nameOther').focus();
    loginMsg(''); const has = !!pickedName();
    if (isDemo || localTest) { $('#gbox').hidden = true; $('#loginGo').hidden = !has; } else { $('#gbox').hidden = !has; if (has) setupGoogle(); }
  };
  translateLogin();
}
async function setupGoogle() {
  if (gisReady) return;
  try { await loadGis(); } catch (e) { return loginMsg(t('errOffline')); }
  google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, auto_select: false, cancel_on_tap_outside: false, callback: async resp => {
    const name = pickedName(); if (!name) return loginMsg(t('pickFirst'));
    loginMsg(t('signingIn')); const r = await api.login(resp.credential, name);
    if (!r.ok) return loginMsg(errText(r.error));
    store.set('sess', r.session); enter(name, r.session);
  } });
  const gw = Math.max(220, Math.min(380, ($('#loginForm').clientWidth || 340) - 44));
  google.accounts.id.renderButton($('#gbtn'), { theme: 'outline', size: 'large', text: 'continue_with', shape: 'rectangular', logo_alignment: 'left', width: gw, locale: getLang() });
  gisReady = true;
}
$('#loginForm').addEventListener('submit', async e => {                      // demo or local test backend only: no Google involved
  e.preventDefault(); const name = pickedName(); if (!name) return;
  if (isDemo) return enter(name, '');
  if (localTest) { const r = await api.login('TEST', name); r.ok ? (store.set('sess', r.session), enter(name, r.session)) : loginMsg(errText(r.error)); }
});
async function enter(name, sess) {
  S.user = name; store.set('user', name); setSession(sess); S.queue = jget('queue_' + name, []); S.sent = {};
  const cached = isDemo ? null : jget('data', null);                         // start at once with the last list on this phone, then refresh
  if (cached) { S.data = cached; showApp(); reload().then(ok => { if (ok) refreshView(); }); }
  else { loginMsg(t('loading')); if (!await reload()) return; showApp(); }
  if (S.queue.length) flush();
}
function showApp() { loginMsg(''); $('#login').hidden = true; $('#app').hidden = false; setStatus(S.queue.length ? 'saving' : 'saved'); render(); setTimeout(preload, 6000); }
async function leave() {                                                     // never leave records behind on a shared phone
  $('#menu').hidden = true;
  if (S.queue.length) { await flush(); if (S.queue.length) return toast(t('waitSend', S.queue.length)); }
  store.set('user', ''); store.set('sess', ''); S.user = ''; S.data = null; setSession(''); closeOverlay(); return showLogin();
}
setExpiredHandler(code => { store.set('sess', ''); setSession(''); closeOverlay(); showLogin(code === 'NO_ACCESS' ? t('errAccess') : ''); });   // waiting records stay on the phone under the person's name

/* ---------- data ---------- */
let loading = null;
function reload() { return loading || (loading = doLoad().finally(() => { loading = null; })); }
async function doLoad() {
  const d = await api.load();
  if (!d || d.ok === false) { if (d.error !== 'SESSION_EXPIRED' && d.error !== 'NO_ACCESS') { setStatus(d.error === 'OFFLINE' ? 'offline' : 'err'); if (!$('#login').hidden) loginMsg(errText(d.error)); else toast(errText(d.error)); } return false; }
  S.data = d; if (!isDemo) store.set('data', JSON.stringify(d)); if (!S.queue.length) setStatus('saved'); return true;
}
function refreshView() {                                                     // new data: never wipe a form while someone types
  if ($('#app').hidden || !S.data) return;
  if (FORM_VIEWS.includes(S.view)) { if (S.syncForm) S.syncForm(); else render(); return; }
  const l = $('#list'), top = l.scrollTop, left = l.scrollLeft; render(); l.scrollTop = top; l.scrollLeft = left;
}
async function refreshNow() {
  const b = $('#syncBtn'); b.classList.add('spin'); setStatus('saving'); await flush();
  const ok = await reload(); b.classList.remove('spin'); if (ok) refreshView();
}

/* ---------- saving: every record goes into a queue on the phone first and is sent in the background ---------- */
const saveQueue = () => store.set('queue_' + S.user, JSON.stringify(S.queue));
const newId = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
let flushing = null, retryT = 0, backoff = 0, lagT = 0;
function enqueue(op) {
  op.id = newId(); op.at = Date.now(); S.queue.push(op); saveQueue();
  if (op.mark) S.sent[op.mark] = op.at;                                      // hide / mark the row at once, the sheet needs a moment
  setStatus('saving'); flush();
}
function flush() { return flushing || (flushing = doFlush().finally(() => { flushing = null; })); }
async function doFlush() {
  clearTimeout(retryT);
  while (S.queue.length && S.user) {
    const who = S.user, batch = S.queue.slice(0, 20), now = Date.now();
    const r = await api.save(batch.map(o => ({ id: o.id, t: o.t, kind: o.kind, rec: o.rec, key: o.key, fp: o.fp, age: Math.max(0, now - o.at) })));
    if (S.user !== who) return;
    const res = r.ok ? r.results : [];
    if (!r.ok || !res.length) {
      if (r.error === 'SESSION_EXPIRED' || r.error === 'NO_ACCESS') return;
      backoff = Math.min(60000, backoff ? backoff * 2 : 2000); setStatus(r.error === 'OFFLINE' ? 'offline' : r.error === 'BUSY' ? 'saving' : 'err'); retryT = setTimeout(flush, backoff); return;
    }
    backoff = 0;
    const by = Object.fromEntries(res.map(x => [x.id, x])), failed = [];
    batch.forEach(o => { const x = by[o.id]; if (x && !x.ok) { failed.push([o, x.error]); if (o.mark) delete S.sent[o.mark]; } });
    S.queue = S.queue.filter(o => !by[o.id]); saveQueue(); setStatus(S.queue.length ? 'saving' : 'saved');
    if (failed.length) showFailed(failed);
  }
  clearTimeout(lagT); lagT = setTimeout(async () => { if (!S.queue.length && S.user && await reload()) refreshView(); }, 15000);   // the sheets recalculate first
}
function showFailed(list) {
  const rows = list.map(([o, e]) => `<div class="failrow"><b>${esc(o.key || o.rec.plant)}${o.rec ? ' · ' + num(o.rec.qty) : ' → 0'}</b>${o.rec && o.rec.greenhouse ? esc(o.rec.greenhouse) + ' · ' : ''}${esc(errText(e))}</div>`).join('');
  sheet(t('failTitle'), `<p>${esc(t('failHint'))}</p>${rows}`); refreshView();
}
function sheet(title, html) {
  $('#toast').classList.remove('on');
  const ov = $('#overlay');
  ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><header><h2>${esc(title)}</h2><button class="icon-btn sm" type="button" data-x aria-label="${esc(t('close'))}">✕</button></header><div class="body info">${html}</div></div>`;
  ov.hidden = false; document.body.style.overflow = 'hidden'; ov.onclick = e => { if (e.target === ov || e.target.closest('[data-x]')) closeOverlay(); };
}
addEventListener('online', () => { if (S.queue.length) flush(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.user && S.queue.length) flush(); });
setInterval(async () => { if (S.user && !document.hidden && !S.queue.length && $('#overlay').hidden && !$('#app').hidden && await reload()) refreshView(); }, 180000);

/* ---------- shell: header, tabs, list pane ---------- */
function renderTop() {
  document.title = t('appName'); $('#appTitle').textContent = t('appName');
  $('#whoami').innerHTML = `<b>${esc(S.user)}</b><span>${esc(t('appName'))}</span>`; $('#userInit').textContent = (S.user[0] || '?').toUpperCase();
  $('#demoBar').hidden = !isDemo; $('#demoBar').textContent = t('demo'); setStatus(S.status);
  $('#search').placeholder = t('search'); $('#syncBtn').setAttribute('aria-label', t('refreshNow')); $('#fbBtn').setAttribute('aria-label', t('fbTitle')); $('#fbBtn').title = t('fbTitle'); drawNews();
  const nav = $('#tabs'); nav.textContent = '';
  for (const [id, k] of TABS) {
    const b = document.createElement('button'); b.className = 'tab'; b.type = 'button'; b.setAttribute('role', 'tab'); b.dataset.tab = id; b.setAttribute('aria-selected', String(S.view === id)); b.title = t(k);
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[id]}</svg><span class="lb">${esc(t(k))}</span>`; nav.append(b);
  }
}
const FORM_VIEWS = ['count', 'plug', 'label'];
function render() {
  renderTop();
  const form = FORM_VIEWS.includes(S.view), recent = S.view === 'recent', audit = S.view === 'invAudit' || S.view === 'plugAudit';
  $('#main').classList.add('single'); $('#main').classList.toggle('wide', !form);
  $('#searchbar').hidden = form; $('#fbar').hidden = !recent; $('#chips').hidden = !audit;
  if (document.activeElement !== $('#search')) $('#search').value = S.q; $('#clearSearch').hidden = !S.q;
  const kind = S.view === 'invAudit' ? 'inv' : 'plug';
  $('#chips').innerHTML = audit ? (kind === 'inv' ? [[NOT45, 'fNot45'], ['2in', 'f2'], ['4in', 'f4'], ['6in', 'f6'], [NEG, 'fNeg']] : [[NOT45, 'fNot45'], [NEG, 'fNeg']])
    .map(([id, k]) => `<button class="chip" type="button" data-chip="${id}" data-kind="${kind}" aria-pressed="${S.f[kind].has(id)}">${esc(t(k))}</button>`).join('') : '';
  if (recent) renderFbar();
  renderList();
}
function renderList() {
  const list = $('#list'), head = $('#viewhead');
  S.syncForm = null;
  if (!S.data) { head.innerHTML = ''; list.innerHTML = `<div class="empty"><b>${esc(t('loading'))}</b></div>`; return; }
  list.scrollTop = 0; list.scrollLeft = 0;
  if (FORM_VIEWS.includes(S.view)) {
    head.innerHTML = `<span>${esc(t({ count: 'tabCount', plug: 'tabPlug', label: 'tabLabel' }[S.view]))}</span><span></span>`;
    list.innerHTML = formView(S.view); bindForm(S.view); return;
  }
  const rows = S.view === 'recent' ? recentRows() : auditRows(S.view === 'invAudit' ? 'inv' : 'plug');
  const total = S.view === 'recent' ? S.data.plantings.length : (S.view === 'invAudit' ? S.data.finished : S.data.plugs).filter(r => r.qoh !== 0).length;
  const title = S.view === 'recent' ? t('recent') : t(S.view === 'invAudit' ? 'tabInvAudit' : 'tabPlugAudit');
  head.innerHTML = `<span class="vt">${esc(S.view === 'recent' ? title : t('hintZero'))}<button class="info-btn" type="button" data-info aria-label="${esc(t('info'))}">i</button></span><span>${num(rows.length)} ${esc(t('shown'))} ${num(total)} ${esc(t('rows'))}</span>`;
  const kind = S.view === 'recent' ? 'recent' : S.view === 'invAudit' ? 'inv' : 'plug';
  list.innerHTML = rows.length ? `<div class="tb ${kind}" role="table">${tableHead(kind)}${rows.map(r => kind === 'recent' ? recentRow(r) : auditRow(r, kind)).join('')}</div>` : `<div class="empty"><b>${esc(t('noRows'))}</b></div>`;
}

/* ---------- menu (user button), like Planting ---------- */
function drawNews() { const b = $('#userBtn'), n = newsCount(); newsBadge(b, true); b.setAttribute('aria-label', t('userMenu') + (n ? ', ' + t('newsN', n) : '')); }   // green number = updates not read on this device
function openMenu() {
  const m = $('#menu'); m.innerHTML = `<div class="info">${esc(t('signedInAs', S.user))}</div>
    <button type="button" data-act="news">${esc(t('news'))}</button>
    <button type="button" data-go="recent">${esc(t('recent'))}</button>
    <a href="https://cascadetropicals.github.io/ctg-dash-app/">${esc(t('dash'))}</a>
    <button type="button" data-act="lang">${esc(t('langSwitch'))}</button>
    <button type="button" data-act="refresh">${esc(t('refreshNow'))}</button>
    <button type="button" data-act="feedback">${esc(t('fbTitle'))}</button>
    <button type="button" data-act="switch">${esc(t('switchUser'))}</button>
    <div class="info">${esc(VERSION)}${isDemo ? ' · demo' : ''}</div>`;
  newsBadge(m.querySelector('[data-act=news]')); m.hidden = false;
  setTimeout(() => document.addEventListener('click', function f(e) { if (!m.contains(e.target)) m.hidden = true; document.removeEventListener('click', f); }, { once: true }), 0);
}

/* ---------- forms: Counting / PlugCounting / LabelCounting ---------- */
const FORM = {
  count: { list: d => d.finished.map(r => r.item).concat(d.items.map(r => r[0])), label: 'item', gh: true, size: false, onhand: true },
  plug: { list: d => d.plugs.map(r => r.plant).concat(d.plants.map(r => r[0])), label: 'plant', gh: true, size: true, onhand: true },
  label: { list: d => d.finished.map(r => r.item).concat(d.items.map(r => r[0])), label: 'item', gh: false, size: false, onhand: false }
};
const isPlug = kind => FORM[kind].label === 'plant';
function rowFor(kind, name) {                                               // plants without an inventory row yet: quantity on hand stays empty
  const d = S.data, n = norm(name).trim(), extra = (list, k) => { const x = n && list.find(r => norm(r[0]).trim() === n); return x ? { [k]: x[0], barcode: x[1], plantNo: x[1], qoh: null } : undefined; };
  return isPlug(kind) ? d.plugs.find(r => norm(r.plant).trim() === n) || extra(d.plants, 'plant') : d.finished.find(r => norm(r.item).trim() === n) || extra(d.items, 'item');
}
function countedNote(item) {                                                 // same note as AppSheet "COUNTED TODAY"
  const n = norm(item).trim(), today = day(Date.now()), hit = S.data.plantings.filter(p => norm(p.plant).trim() === n && countedAt(p) && day(countedAt(p)) === today);
  return hit.length ? t('already', num(hit.reduce((a, p) => a + p.qty, 0)), [...new Set(hit.map(p => p.loc))].join(', ')) : '';
}
const countedAt = p => p.countedAt || S.sent['qc:' + p.key] || null;
const locKey = kind => 'loc_' + S.user + '_' + kind;                          // the location stays until this person picks another one
function formView(kind) {
  const c = FORM[kind], d = S.data, req = '<span class="req"> *</span>';
  return `<div class="formpage"><form id="form" novalidate autocomplete="off"><div class="sect" style="overflow:visible">
    <div class="fld"><label for="f-upc">${esc(t('upc'))}</label><div class="upcbox"><input id="f-upc" inputmode="numeric" pattern="[0-9]*"><button class="scanbtn" type="button" id="f-scan" aria-label="${esc(t('scan'))}"><svg viewBox="0 0 24 24"><path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3M7 8v8M10.5 8v8M14 8v8M17 8v8"/></svg></button></div></div>
    <div class="fld" id="w-plant"><label for="f-plant">${esc(t(c.label === 'item' ? 'item' : 'plant'))}${req}</label><div class="ta"><div class="tahead"><b>${esc(t(c.label === 'item' ? 'item' : 'plant'))}</b><button class="icon-btn sm" type="button" data-act="feedback" aria-label="${esc(t('fbTitle'))}"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-8 8H4l2-3.2A8 8 0 1 1 21 12z"/><path d="M9 10.5h8M9 14h5"/></svg></button><button class="icon-btn sm" type="button" id="f-close" aria-label="${esc(t('close'))}">✕</button></div><textarea id="f-plant" rows="1" autocapitalize="off" autocomplete="off" spellcheck="false" enterkeyhint="done" role="combobox" aria-autocomplete="list"></textarea><div class="opts" id="f-opts" hidden></div></div></div>
    ${kind === 'count' ? '<div class="already" id="f-already" hidden></div>' : ''}
    <div class="fld" id="w-qty"><label for="f-qty">${esc(t(isPlug(kind) ? 'qtyPlug' : 'qty'))}${req}</label><div class="stepper"><button type="button" data-step="-1" aria-label="−">−</button><input id="f-qty" inputmode="numeric" pattern="[0-9]*"><button type="button" data-step="1" aria-label="+">+</button></div></div>
    ${c.onhand ? `<div class="fld ro"><label for="f-oh">${esc(t('onHand'))}</label><input id="f-oh" readonly tabindex="-1"></div>` : ''}
    ${c.gh ? `<div class="fld"><label for="f-gh">${esc(t('greenhouse'))}</label><select id="f-gh"><option value="">${esc(t('chooseOne'))}</option>${d.greenhouses.map(g => `<option>${esc(g)}</option>`).join('')}</select></div>` : ''}
    ${c.size ? `<div class="fld"><label for="f-size">${esc(t('size'))}</label><select id="f-size"><option value="">${esc(t('chooseOne'))}</option><option>50</option><option>72</option><option>105</option></select></div>` : ''}
    <div class="fld"><label for="f-notes">${esc(t('notes'))}</label><textarea id="f-notes"></textarea></div>
  </div><div class="saveRow"><button class="btn primary big" type="submit" id="f-save">${esc(t('save'))}</button></div></form></div>`;
}
const isPhone = () => innerWidth < 900;
function fitPicker() {                                                       // phone: the open plant list fills the screen above the keyboard; computer: drop-down under the field
  const ta = document.querySelector('.ta'); if (!ta) return; const vv = window.visualViewport, full = ta.classList.contains('open') && isPhone();
  ta.style.height = full ? (vv ? vv.height : innerHeight) + 'px' : ''; ta.style.top = full && vv ? vv.offsetTop + 'px' : '';
  const p = ta.querySelector('textarea'); p.style.height = '0'; p.style.height = Math.max(46, p.scrollHeight + 3) + 'px';
}
if (window.visualViewport) { visualViewport.addEventListener('resize', fitPicker); visualViewport.addEventListener('scroll', fitPicker); }
function bindForm(kind) {
  const f = $('#form'), plant = $('#f-plant'), upc = $('#f-upc'), oh = $('#f-oh'), opts = $('#f-opts'), qtyEl = $('#f-qty');
  let names = [], from = null;
  const allNames = () => { if (from !== S.data) { from = S.data; names = [...new Set(FORM[kind].list(S.data))].sort((a, b) => a.localeCompare(b)); } return names; };
  const grow = () => { plant.style.height = '0'; plant.style.height = Math.max(46, plant.scrollHeight + 3) + 'px'; };   // the field grows, so a long name is always shown in full
  const sync = () => {
    grow();
    const r = rowFor(kind, plant.value); if (oh) oh.value = r && r.qoh != null ? num(r.qoh) : '';
    const al = $('#f-already'); if (al) { const m = r ? countedNote(r.item) : ''; al.textContent = m; al.hidden = !m; }
  };
  S.syncForm = sync;
  const gh = $('#f-gh'), last = gh && store.get(locKey(kind)); if (last && [...gh.options].some(o => o.value === last)) gh.value = last;
  let hi = -1;
  const closeOpts = () => { opts.hidden = true; plant.closest('.ta').classList.remove('open'); fitPicker(); };
  $('#f-close').addEventListener('click', () => { closeOpts(); plant.blur(); });
  let hits = [];
  const drawOpts = from => {                                                // 60 rows at a time, more while scrolling, so every plant can be reached
    if (!from) opts.textContent = '';
    opts.insertAdjacentHTML('beforeend', hits.slice(from, from + 60).map(n => `<div class="opt" role="option" data-v="${esc(n)}">${esc(n)}</div>`).join(''));
  };
  const openOpts = list => {
    hits = list; hi = -1; drawOpts(0); opts.hidden = false; plant.closest('.ta').classList.add('open'); fitPicker(); opts.scrollTop = 0;
    if (!list.length) opts.innerHTML = `<div class="empty">${esc(t('noRows'))}</div>`;
  };
  const showOpts = tapped => {                                              // typeahead like Planting's plant picker
    const q = norm(plant.value).trim(), w = q.split(/\s+/), found = q ? allNames().filter(n => { const x = norm(n); return w.every(y => x.includes(y)); }) : allNames(), exact = found.length === 1 && norm(found[0]) === q;
    if (!isPhone() && (!found.length || (exact && !tapped))) return closeOpts();
    openOpts(exact && tapped ? allNames() : found);                                   // tapping a chosen plant shows the whole list again
    if (exact && tapped) { const i = hits.indexOf(found[0]); while (opts.children.length <= i) drawOpts(opts.children.length); opts.children[i].classList.add('on'); opts.scrollTop = opts.children[i].offsetTop; }
  };
  opts.addEventListener('scroll', () => { if (opts.children.length < hits.length && opts.scrollTop + opts.clientHeight > opts.scrollHeight - 400) drawOpts(opts.children.length); }, { passive: true });
  const pick = v => { plant.value = v; closeOpts(); sync(); qtyEl.focus(); };
  plant.addEventListener('input', () => { if (/\n/.test(plant.value)) plant.value = plant.value.replace(/\s*\n\s*/g, ' '); sync(); showOpts(); });
  plant.addEventListener('click', () => { if (opts.hidden) showOpts(true); });   // after a save the field is ready to type, the list stays closed so the location is visible
  plant.addEventListener('keydown', e => {
    if (e.key === 'Enter' && hi < 0) { e.preventDefault(); if (rowFor(kind, plant.value)) pick(rowFor(kind, plant.value)[isPlug(kind) ? 'plant' : 'item']); return; }   // one line of text, no line breaks
    const os = [...opts.querySelectorAll('.opt')]; if (opts.hidden || !os.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); hi = (hi + (e.key === 'ArrowDown' ? 1 : -1) + os.length) % os.length; os.forEach((o, i) => o.classList.toggle('on', i === hi)); os[hi].scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter' && hi >= 0) { e.preventDefault(); pick(os[hi].dataset.v); }
    else if (e.key === 'Escape') closeOpts();
  });
  opts.addEventListener('touchmove', () => { if (document.activeElement === plant) plant.blur(); }, { passive: true });   // scrolling hides the keyboard: the whole screen is the list
  opts.addEventListener('mousedown', e => e.preventDefault());               // keep the keyboard open; never choose on touch, only on a finished tap (a swipe is no tap)
  opts.addEventListener('click', e => { const o = e.target.closest('.opt'); if (o) pick(o.dataset.v); });
  f.addEventListener('focusin', e => { if (!e.target.closest('.ta')) closeOpts(); });   // the list stays open when only the keyboard is hidden
  f.querySelectorAll('[data-step]').forEach(b => b.addEventListener('click', () => { qtyEl.value = Math.max(0, Number(qtyEl.value || 0) + Number(b.dataset.step)); }));
  if (S.prefill && kind === 'count') {            // arriving from Recent Plantings
    const pf = S.prefill; S.prefill = null; plant.value = pf.plant; qtyEl.value = pf.qty; $('#f-notes').value = pf.notes;
    if ([...gh.options].some(o => o.value === pf.gh)) gh.value = pf.gh; f.dataset.pre = '1'; sync();
  }
  // UPC typed or scanned -> plant (Forms DD lookup; plugs use the plant number). Returns how many plants have this code.
  const byCode = v => {
    const d = S.data, hit = [...new Set(isPlug(kind) ? [...d.plugs.filter(x => x.barcode === v).map(x => x.plant), ...d.plants.filter(x => x[1] === v).map(x => x[0])] : [...d.finished.filter(x => x.barcode === v).map(x => x.item), ...d.items.filter(x => x[1] === v).map(x => x[0])])];
    plant.value = hit.length === 1 ? hit[0] : ''; sync();                     // half-typed or unknown number: never keep an older match
    if (hit.length > 1) { toast(t('sharedCode')); openOpts(hit); } else closeOpts();
    return hit.length;
  };
  upc.addEventListener('input', () => { const v = upc.value.trim(); if (v && byCode(v) === 1 && !isPlug(kind)) qtyEl.focus(); });
  $('#f-scan').addEventListener('click', () => scanSheet(code => { const n = byCode(code); if (!n) return false; upc.value = code; if (n === 1) qtyEl.focus(); return true; }));
  f.addEventListener('submit', e => {
    e.preventDefault();
    const r = rowFor(kind, plant.value), qty = qtyEl.value.trim();
    $('#w-plant').classList.toggle('bad', !r); $('#w-qty').classList.toggle('bad', !/^\d+$/.test(qty));
    if (!r) return toast(t('errPlant')); if (!/^\d+$/.test(qty)) return toast(t('errQty'));
    if (isPlug(kind) && !r.plantNo) return toast(t('errPlantNo'));
    const rec = { plant: isPlug(kind) ? r.plant : r.item, qty: Number(qty), upc: upc.value.trim(), by: S.user, notes: $('#f-notes').value.trim(),
      greenhouse: $('#f-gh')?.value || '', size: $('#f-size')?.value || '' };
    if (gh && !f.dataset.pre) store.set(locKey(kind), rec.greenhouse);
    const qc = /^Quick Count (.+)$/.exec(rec.notes);
    enqueue({ t: 'count', kind, rec, mark: qc ? 'qc:' + qc[1] : '' });
    toast(`${t('saved')}: ${rec.plant} · ${num(rec.qty)}${rec.greenhouse ? ' · ' + rec.greenhouse : ''}`);
    if (f.dataset.pre) { S.view = 'recent'; return render(); }                // back to the list, like AppSheet
    render(); $('#f-plant').focus();
  });
}

/* ---------- camera ---------- */
async function scanSheet(onCode) {
  sheet(t('scan'), ''); const ov = $('#overlay'), body = ov.querySelector('.body');
  body.classList.remove('info'); body.innerHTML = `<div class="scanview"><video playsinline muted autoplay></video></div><div class="scanmsg" role="status">${esc(t('scanLoad'))}</div>`;
  const msg = body.querySelector('.scanmsg'), video = body.querySelector('video'), alive = () => document.contains(video);
  let stop = null; const done = () => { if (stop) stop(); };
  new MutationObserver((_, o) => { if (!alive()) { o.disconnect(); done(); } }).observe(ov, { childList: true });      // camera off as soon as the window closes, however it closes
  try {
    stop = await startScan(video, code => { if (!alive()) return true; if (!onCode(code)) { msg.textContent = t('scanUnknown', code); return false; } navigator.vibrate?.(60); closeOverlay(); return true; });
    if (!alive()) return done(); if (msg.textContent === t('scanLoad')) msg.textContent = t('scanHint');
  } catch (e) { if (alive()) { body.querySelector('.scanview').remove(); msg.textContent = t(e.message === 'NOCAM' ? 'scanNoCam' : 'scanNoReader'); } }
}

/* ---------- audit tabs ---------- */
const NOT45 = 'f45', NEG = 'neg';
function auditRows(kind) {
  const d = S.data, f = S.f[kind], now = Date.now(), lim = now - 45 * DAY, q = norm(S.q).trim();
  const src = kind === 'inv' ? d.finished : d.plugs;
  return src.filter(r => {
    if (r.qoh === 0) return false;
    if (Date.now() - (S.sent['zero:' + kind + ':' + (kind === 'inv' ? r.item : r.plant)] || 0) < 6e5) return false;   // just set to 0 here, the sheet is still recalculating
    if (kind === 'inv' && r.lastNote === 'zero') return false;           // already zeroed by this action
    if (f.has(NOT45) && !(r.lastCount < lim && (r.lastPlant == null || r.lastPlant < lim))) return false;
    if (kind === 'inv') for (const s of ['2in', '4in', '6in']) if (f.has(s) && r.size !== s) return false;   // AppSheet ANDs every chip
    if (f.has(NEG) && !(r.qoh < 0)) return false;
    if (q && !norm([kind === 'inv' ? r.item : r.plant, r.code, r.size].join(' ')).includes(q)) return false;
    return true;
  }).sort(byCol(kind));
}
/* Tables like AppSheet: head stays on top; check, name and quantity stay on the left while the other columns scroll sideways. A tap on a column title sorts. */
const when = ms => ms ? fmt(ms).replace(',', '') : '';
const COLS = {                                                              // [value of the row, column title, how to show it]
  inv: [[r => r.item, 'colItem'], [r => r.qoh, 'colQoh', num], [r => r.lastCount, 'lastCount', when], [r => r.lastPlant, 'lastPlant', when], [r => r.startQty, 'startQty', num], [r => r.avail, 'qtyAvail', num], [r => r.avail2, 'avail2', num], [r => r.size, 'size1'], [r => r.code, 'code']],
  plug: [[r => r.plant, 'colPlant'], [r => r.qoh, 'colQoh', num], [r => r.size, 'size1'], [r => r.lastCount, 'lastCount', when], [r => r.lastPlant, 'lastPlant', when], [r => r.startQty, 'startQty', num], [r => r.plantNo, 'plantNo']],
  recent: [[r => r.plant, 'colPlant'], [r => r.qty, 'colQty', num], [r => r.size, 'size1'], [r => r.loc, 'rpLoc'], [r => r.plantedAt, 'planted', when], [r => r.employee, 'employee']]
};
S.sort = { inv: [0, 1], plug: [0, 1], recent: null };
function byCol(kind) {
  const [i, dir] = S.sort[kind], get = COLS[kind][i][0];
  return (a, b) => { const x = get(a), y = get(b); if (x == null || x === '') return y == null || y === '' ? 0 : 1; if (y == null || y === '') return -1; return dir * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })); };
}
function tableHead(kind) {
  const so = S.sort[kind];
  return `<div class="tr th" role="row"><div class="c c0" role="columnheader"></div>${COLS[kind].map(([, k], i) => `<button type="button" class="c c${i + 1}" role="columnheader" data-sort="${i}">${esc(t(k))}${so && so[0] === i ? (so[1] > 0 ? ' ↑' : ' ↓') : ''}</button>`).join('')}</div>`;
}
const cells = (kind, r, extra) => COLS[kind].map(([get, , show], i) => { const v = get(r); return `<div class="c c${i + 1}${i === 1 && v < 0 ? ' neg' : ''}" role="cell">${esc(v == null || v === '' ? '' : show ? show(v) : v)}${i === 0 && extra ? extra : ''}</div>`; }).join('');
const CHECK = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.8 2.8L16 10"/></svg>';
function auditRow(r, kind) {
  const name = kind === 'inv' ? r.item : r.plant;
  return `<div class="tr" role="row"><div class="c c0"><button type="button" class="chk" data-zero="${esc(name)}" data-fp="${r.qoh}|${r.lastCount}" aria-label="${esc(t('setZeroQ', name))}">${CHECK}</button></div>${cells(kind, r)}</div>`;
}
async function zeroRow(kind, name, fp) {
  if (!await ask(t(kind === 'inv' ? 'setZeroQ' : 'setZeroPlugQ', name))) return;
  enqueue({ t: 'zero', kind: kind === 'inv' ? 'finished' : 'plug', key: name, fp, mark: 'zero:' + kind + ':' + name });
  refreshView(); toast(`${t('saved')}: ${name} → 0`);
}

/* ---------- menu view: Recent Plantings (last 21 days, built by the sheet) ---------- */
function recentRows() {
  const d = S.data, q = norm(S.q).trim();
  return d.plantings.filter(p => (S.rp.size === 'All' || p.size === S.rp.size) && (S.rp.loc === 'All' || p.loc === S.rp.loc) && (!q || norm([p.plant, p.loc, p.employee].join(' ')).includes(q)))
    .sort(S.sort.recent ? byCol('recent') : (a, b) => (countedAt(a) || 0) - (countedAt(b) || 0) || b.plantedAt - a.plantedAt);     // uncounted first, newest planted first
}
function renderFbar() {
  const d = S.data, sizes = ['All', ...new Set(d.plantings.map(p => p.size))], locs = ['All', ...new Set(d.plantings.map(p => p.loc))].sort((a, b) => a === 'All' ? -1 : b === 'All' ? 1 : a.localeCompare(b));
  const sel = (id, label, opts, cur) => `<label>${esc(label)}<select id="${id}">${opts.map(o => `<option value="${esc(o)}" ${o === cur ? 'selected' : ''}>${esc(o === 'All' ? t('all') : o)}</option>`).join('')}</select></label>`;
  $('#fbar').innerHTML = sel('rp-size', t('rpSize'), sizes, S.rp.size) + sel('rp-loc', t('rpLoc'), locs, S.rp.loc);
}
function recentRow(p) {
  const at = countedAt(p);
  return `<div class="tr ${at ? 'done' : ''}" role="row"><div class="c c0">${at ? '' : `<button type="button" class="chk ed" data-use="${esc(p.key)}" data-q="${p.qty}" data-p="${esc(p.plant)}" data-l="${esc(p.loc)}" aria-label="${esc(t('edit'))}"><svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg></button><button class="chk qc" type="button" data-quick="${esc(p.key)}" aria-label="${esc(t('quick'))}">${CHECK}</button>`}</div>${cells('recent', p, at ? `<span class="tag green">${esc(t('counted'))} · ${esc(when(at))}</span>` : '')}</div>`;
}
let quickAt = 0;
function quickCount(key) {                                                   // one tap, no question, like AppSheet "Quick count"
  if (Date.now() - quickAt < 700) return; quickAt = Date.now();              // the next row slides under the finger: a double tap must not count it too
  const p = S.data.plantings.find(x => x.key === key); if (!p || countedAt(p)) return;
  enqueue({ t: 'count', kind: 'count', rec: { plant: p.plant, qty: p.qty, upc: '', by: S.user, greenhouse: p.loc, size: '', notes: 'Quick Count ' + p.key }, mark: 'qc:' + p.key });
  toast(`${t('saved')}: ${p.plant} · ${num(p.qty)} · ${p.loc}`); refreshView();
}
function showInfo() {
  const v = S.view, on = v === 'recent' ? [S.rp.size, S.rp.loc].filter(x => x !== 'All') : [...S.f[v === 'invAudit' ? 'inv' : 'plug']].map(id => t({ [NOT45]: 'fNot45', [NEG]: 'fNeg', '2in': 'f2', '4in': 'f4', '6in': 'f6' }[id]));
  const rows = v === 'recent' ? recentRows() : auditRows(v === 'invAudit' ? 'inv' : 'plug'), all = v === 'recent' ? S.data.plantings : (v === 'invAudit' ? S.data.finished : S.data.plugs);
  const lines = [...(v === 'recent' ? t('infoRecent', day(Date.now() - 21 * DAY)) : t(v === 'invAudit' ? 'infoInv' : 'infoPlug', day(Date.now() - 45 * DAY))), t('infoFilters', on.join(', ') || t('none'))];
  if (S.q.trim()) lines.push(t('infoSearch', S.q.trim())); lines.push(t('infoShown', num(rows.length), num(all.length)));
  sheet(t({ recent: 'recent', invAudit: 'tabInvAudit', plugAudit: 'tabPlugAudit' }[v]), lines.map(l => `<p>${esc(l)}</p>`).join(''));
}
async function useRow(el) {                    // like AppSheet: confirm, then the Counting form opens pre-filled; the user saves it
  const { use, q, p, l } = el.dataset;
  if (!await ask(t('useQ', num(q), p, l, ''))) return;
  S.prefill = { plant: p, qty: q, gh: l, notes: 'Quick Count ' + use }; S.view = 'count'; render();
}

/* ---------- events ---------- */
document.addEventListener('click', e => { const o = $('#f-opts'); if (o && !o.hidden && !e.target.closest('.ta,#f-scan,#overlay,.ptform,[data-fbui]')) { o.hidden = true; o.closest('.ta').classList.remove('open'); fitPicker(); } });   // tap outside closes the plant list
document.addEventListener('click', async e => {
  const el = e.target.closest('button'); if (!el || el.closest('#fb')) return;
  const d = el.dataset;
  if (el.id === 'userBtn') { e.stopPropagation(); return openMenu(); }
  if (el.id === 'syncBtn' || el.id === 'pill') return refreshNow();
  if (el.id === 'clearSearch') { S.q = ''; $('#search').value = ''; return render(); }
  if (d.tab) { S.view = d.tab; S.q = ''; return render(); }
  if (d.chip) { const s = S.f[d.kind]; s.has(d.chip) ? s.delete(d.chip) : s.add(d.chip); return render(); }
  if (d.zero !== undefined) return zeroRow(S.view === 'invAudit' ? 'inv' : 'plug', d.zero, d.fp);
  if (d.sort) { const k = S.view === 'recent' ? 'recent' : S.view === 'invAudit' ? 'inv' : 'plug', i = Number(d.sort), so = S.sort[k], l = $('#list'), left = l.scrollLeft; S.sort[k] = [i, so && so[0] === i ? -so[1] : 1]; renderList(); l.scrollLeft = left; return; }
  if (d.quick) return quickCount(d.quick);
  if (d.info !== undefined) return showInfo();
  if (d.use) return useRow(el);
  if (d.go) { $('#menu').hidden = true; S.view = d.go; S.q = ''; return render(); }
  if (d.lang && el.closest('#loginForm')) { setLang(d.lang); store.set('lang', d.lang); return translateLogin(); }
  if (d.act === 'lang') { $('#menu').hidden = true; const l = getLang() === 'es' ? 'en' : 'es'; setLang(l); store.set('lang', l); return render(); }
  if (d.act === 'news') { $('#menu').hidden = true; sheet(t('news'), newsList()); return drawNews(); }
  if (d.act === 'refresh') { $('#menu').hidden = true; return refreshNow(); }
  if (d.act === 'feedback') { $('#menu').hidden = true; return startPointing(() => t({ count: 'tabCount', plug: 'tabPlug', label: 'tabLabel', invAudit: 'tabInvAudit', plugAudit: 'tabPlugAudit', recent: 'recent' }[S.view])); }
  if (d.act === 'switch') return leave();
});
document.addEventListener('change', e => {
  if (e.target.id === 'rp-size') { S.rp.size = e.target.value; render(); } if (e.target.id === 'rp-loc') { S.rp.loc = e.target.value; render(); }
});
$('#search').addEventListener('input', e => { S.q = e.target.value; $('#clearSearch').hidden = !S.q; renderList(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { $('#menu').hidden = true; if (!$('#overlay').hidden) $('#overlay').click(); } });

/* ---------- start ---------- */
startFeedback({ sheet: x => sheet(x, ''), close: closeOverlay, toast, idle: () => !isPointing() && !!S.user && !!S.data && !$('#app').hidden && $('#overlay').hidden && !S.queue.length && navigator.onLine && !$('#f-plant')?.value && !$('#f-qty')?.value });
setLang(store.get('lang') || 'es');
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
  let had = !!navigator.serviceWorker.controller;                          // a new service worker took over = new release: reload once, never while a dialog is open or a form is filled in
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!had) { had = true; return; }
    const go = () => { if (isPointing() || !$('#overlay').hidden || $('#f-plant')?.value || $('#f-qty')?.value) return setTimeout(go, 3000); location.reload(); }; go();
  });
}
{ const u = store.get('user'), s = store.get('sess'); if (u && (isDemo || s)) enter(u, s || ''); else showLogin(); }
