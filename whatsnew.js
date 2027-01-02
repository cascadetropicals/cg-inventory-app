// WHAT'S NEW: at EVERY deploy add one short line on top per change people notice (n = highest n + 1, never reuse an n, keep 12).
// d = day of the deploy in Pacific time. General words, no version numbers, no names, no full stop. The green number sits on the user button.
import { getLang } from './i18n.js';
const WHATS_NEW = [
  { n: 6, d: '2026-12-31', en: 'Give feedback by tapping the screen', es: 'Da tu opinión tocando la pantalla' },
  { n: 5, d: '2026-12-29', en: 'Quantity on hand shows only CTG stock', es: 'La cantidad actual muestra solo el stock de CTG' },
  { n: 4, d: '2026-12-29', en: 'Audit lists you can sort by any column', es: 'Listas de auditoría que puedes ordenar por columna' },
  { n: 3, d: '2026-12-28', en: 'Scan barcodes with the phone camera', es: 'Escanea códigos de barras con la cámara del teléfono' },
  { n: 2, d: '2026-12-28', en: 'Counts are saved even without internet', es: 'Los conteos se guardan también sin internet' },
  { n: 1, d: '2026-12-28', en: 'Your location stays for the next plant', es: 'Tu ubicación se queda para la siguiente planta' },
];
const KEY = 'cginv_whatsNew', top = Math.max(0, ...WHATS_NEW.map(u => u.n));       // own key: all our apps share one address
function seen() { try { const v = localStorage.getItem(KEY); return v === null ? top - 3 : Number(v) || 0; } catch (e) { return top; } }   // first start: only the newest 3 count
export const newsCount = () => WHATS_NEW.filter(u => u.n > seen()).length;
export function newsBadge(el, onButton) {                                           // el = user button or menu point; call after every draw
  const n = newsCount(); let b = el.querySelector('.wn-b');
  if (!n) { if (b) b.remove(); return; }
  if (!b) { b = document.createElement('span'); b.className = 'wn-b' + (onButton ? ' top' : ''); b.setAttribute('aria-hidden', 'true'); el.append(b); }
  b.textContent = n;
}
export function newsList() {                                                        // rows for the app's own pop-up; opening it clears the number on this device
  const es = getLang() === 'es', was = seen(); try { localStorage.setItem(KEY, String(top)); } catch (e) {}
  return WHATS_NEW.map(u => `<div class="wn-r${u.n > was ? ' new' : ''}"><i></i><span>${es ? u.es : u.en}</span><time datetime="${u.d}">${new Date(u.d + 'T12:00:00').toLocaleDateString(es ? 'es-US' : 'en-US', { month: 'short', day: 'numeric' })}</time></div>`).join('');
}
