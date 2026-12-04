// One door to the backend. Demo mode when API_URL is empty; otherwise POST text/plain (no CORS preflight).
import { API_URL } from './config.js';
import { demo } from './demo.js';

export const isDemo = !API_URL;
let session = '';
let onExpired = () => {};
export const setSession = s => { session = s || ''; };
export const setExpiredHandler = f => { onExpired = f; };

async function post(action, body) {
  let r;
  try { r = await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, session, ...body }) }); }
  catch (e) { return { ok: false, error: 'OFFLINE' }; }
  let j;
  try { j = await r.json(); } catch (e) { return { ok: false, error: 'BAD_RESPONSE' }; }
  if (j && j.error === 'SESSION_EXPIRED') onExpired();       // session over: the app goes back to sign-in
  return j || { ok: false, error: 'BAD_RESPONSE' };
}

export const api = {
  names: async () => isDemo ? demo.names() : ((await post('cfg', {})).names || []),
  login: (idToken, name) => post('login', { idToken, name }),
  load: () => isDemo ? demo.load() : post('load', {}),
  addCount: (kind, rec) => isDemo ? demo.addCount(kind, rec) : post('addCount', { kind, rec }),
  setZero: (kind, key, fp, by) => isDemo ? demo.setZero(kind, key, fp, by) : post('setZero', { kind, key, fp })
};
