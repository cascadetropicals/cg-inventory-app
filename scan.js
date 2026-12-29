// Barcode scanning with the phone camera. Uses the phone's own reader where it exists (Android), otherwise zxing-wasm (iPhone), stored in this folder. No picture leaves the phone.
let native = null, zx = null;
const FORMATS = ['upc_a', 'ean_13', 'upc_e', 'code_128', 'qr_code'];
async function nativeReader() {
  try { if (!('BarcodeDetector' in window)) return null; const f = await BarcodeDetector.getSupportedFormats(); if (!f.includes('upc_a') && !f.includes('ean_13')) return null; return new BarcodeDetector({ formats: FORMATS.filter(x => f.includes(x)) }); } catch (e) { return null; }
}
function loadZx() {
  return zx || (zx = new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'zxing-reader.js'; s.onload = ok; s.onerror = no; document.head.append(s); })
    .then(() => ZXingWASM.prepareZXingModule({ overrides: { locateFile: (p, x) => p.endsWith('.wasm') ? new URL('zxing_reader.wasm', location.href).href : x + p }, fireImmediately: true })).catch(e => { zx = null; throw e; }));
}
async function reader() {                                                    // returns a function: canvas -> text or ''
  if (native === null) native = await nativeReader() || false;
  if (native) return async c => ((await native.detect(c))[0] || {}).rawValue || '';
  await loadZx();
  return async c => { const r = await ZXingWASM.readBarcodes(c.getContext('2d').getImageData(0, 0, c.width, c.height), { formats: ['UPCA', 'EAN13', 'UPCE', 'Code128', 'QRCode'], tryHarder: true, maxNumberOfSymbols: 1 }); return r[0] && r[0].isValid ? r[0].text : ''; };
}
export async function preload() { try { await reader(); } catch (e) { /* offline: loaded on the first scan */ } }
export const cleanCode = s => { const c = String(s || '').trim(); return /^0\d{12}$/.test(c) ? c.slice(1) : c; };   // a UPC read as EAN-13 has an extra 0 in front
// Runs until onCode(code) returns true or stop() is called. Throws 'NOCAM' or 'NOREADER'.
export async function startScan(video, onCode) {
  let stream, on = true;
  const stop = () => { on = false; if (stream) stream.getTracks().forEach(t => t.stop()); video.srcObject = null; };
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } }); } catch (e) { throw new Error('NOCAM'); }
  let read; try { read = await reader(); } catch (e) { stop(); throw new Error('NOREADER'); }
  video.srcObject = stream; await video.play().catch(() => {});
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
  (async () => {
    while (on) {
      const w = video.videoWidth, h = video.videoHeight;
      if (w && !document.hidden) {
        const k = Math.min(1, 1280 / w); c.width = Math.round(w * k); c.height = Math.round(h * k); g.drawImage(video, 0, 0, c.width, c.height);
        let code = ''; try { code = cleanCode(await read(c)); } catch (e) { /* next frame */ }
        if (on && code && onCode(code)) return stop();
      }
      await new Promise(r => setTimeout(r, 90));
    }
  })();
  return stop;
}
