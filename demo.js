// Demo backend: synthetic data in memory. Mirrors what the real Apps Script backend will do.
const DAY = 864e5;
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));

const BASE = ['Begonia maculata Silver Spot', 'Iresine herbstii Brilliantissima', 'Senecio rowleyanus', 'Callisia repens Pink Panther',
  'Aglaonema Suksom Jaipong', 'Alocasia reginula Black Velvet', 'Monstera deliciosa White Monster', 'Philodendron gloriosum Dark Form',
  'Ficus lyrata Bambino', 'Peperomia caperata Lima', 'Hoya cumingiana', 'Chlorophytum comosum Ocean', 'Aeonium Wheels of Fascination',
  'Adenium obesum', 'Anthurium dorayaki', 'Alternanthera ficoidea Snow Queen'];
export const GREENHOUSES = ['H1-1', 'H2', 'H2-1', 'H3', 'H3-1', 'H4', 'Cont 1', 'Cont 2'];
const NAMES = ['Ana (demo)', 'Luis (demo)', 'Rosa (demo)', 'Pedro (demo)'];

const finished = []; const plugs = []; const plantings = []; const writes = [];
BASE.forEach((b, i) => {
  ['2in', '4in', '6in'].forEach((sz, j) => {
    if ((i + j) % 3 === 2) return;
    const q = [0, 0, ri(1, 400), ri(1, 900), -ri(1, 30), ri(20, 300)][ri(0, 5)];
    finished.push({ item: `${b} - ${sz}`, plant: b, size: sz, code: `${sz[0]}${b.slice(0, 7).toLowerCase().replace(/\W/g, '')}`, barcode: String(860001000000 + i * 10 + j),
      qoh: q, lastCount: Date.now() - ri(1, 80) * DAY, lastPlant: rnd() < .2 ? null : Date.now() - ri(1, 90) * DAY, startQty: ri(0, 300), avail: ri(0, 200), avail2: ri(0, 100), lastNote: '' });
  });
  // plugs: the scanned number is the Plant # (AppSheet looks it up in Forms DD), so barcode = plantNo here
  plugs.push({ plant: b, plantNo: 1000 + i * 37, size: [50, 72, 105][i % 3], barcode: String(1000 + i * 37), qoh: [0, ri(50, 900), ri(100, 2000), -ri(1, 60)][i % 4],
    lastCount: Date.now() - ri(1, 70) * DAY, lastPlant: Date.now() - ri(1, 120) * DAY, startQty: ri(0, 500), lastNote: '' });
});
finished.forEach(f => { f.plantNo = 100 + BASE.indexOf(f.plant) * 11; });
for (let i = 0; i < 14; i++) {
  const f = finished[ri(0, finished.length - 1)]; const at = Date.now() - ri(1, 21 * 24) * 36e5;
  plantings.push({ key: `K${1000 + i}-${f.code}`, plant: f.item, qty: ri(20, 320), loc: GREENHOUSES[ri(0, 5)], plantedAt: at, employee: NAMES[ri(0, 3)], size: f.size, countedAt: i === 3 ? Date.now() - 36e5 : null });
}

const clone = x => JSON.parse(JSON.stringify(x));
const norm = s => String(s || '').trim().toLowerCase();

export const demo = {
  async names() { return NAMES.slice(); },
  async load() { return clone({ ok: true, items: [['Aloe nueva - 4in', '860009999999']], plants: [['Aloe nueva', '9999']], finished, plugs, plantings, greenhouses: GREENHOUSES }); },
  async save(ops) { const results = []; for (const o of ops) { const r = o.t === 'zero' ? await demo.setZero(o.kind, o.key, o.fp) : await demo.addCount(o.kind, o.rec); results.push({ id: o.id, ...r }); } return { ok: true, results }; },
  // Every write carries what the user saw (fp). The backend writes only if the row still matches (playbook 4.4).
  async addCount(kind, rec) {
    const list = kind === 'plug' ? plugs : finished; const row = list.find(r => norm(kind === 'plug' ? r.plant : r.item) === norm(rec.plant));
        const w = { kind, at: Date.now(), by: rec.by, ...rec }; writes.push(w);
    if (row) { row.qoh = Number(rec.qty); row.lastCount = w.at; row.lastNote = rec.notes || ''; }
    const qc = /^Quick Count (.+)$/.exec(rec.notes || ''); const pl = qc && plantings.find(x => x.key === qc[1]);   // the sheet formula marks it counted
    if (pl) pl.countedAt = w.at;
    window.__demoWrites = writes; return { ok: true };
  },
  async setZero(kind, key, fp, by) {
    const row = (kind === 'plug' ? plugs : finished).find(r => (kind === 'plug' ? r.plant : r.item) === key);
    if (!row || `${row.qoh}|${row.lastCount}` !== fp) return { ok: false, error: 'CHANGED' };
    writes.push({ kind: kind + '-zero', key, by, at: Date.now() }); window.__demoWrites = writes;
    row.qoh = 0; row.lastCount = Date.now(); row.lastNote = 'zero'; return { ok: true };
  }
};
