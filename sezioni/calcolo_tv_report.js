// Calcolo impianto TV: esportazione in PDF, Word ed Excel con la grafica dei report Fusaro.
import { buildPDF, buildDOCX, buildXLSX } from '../shared/report.js';
import { COMPONENTI } from './calcolo_tv_componenti.js';

const C = (label, w = 1, x = {}) => ({ label, w, ...x });
const it = (v, d = 1) => Number.isFinite(v) ? v.toLocaleString('it-IT', { minimumFractionDigits: d, maximumFractionDigits: d }) : '–';
const TITOLO = 'Calcolo impianto TV';

// Qualsiasi immagine (logo o disegno) diventa PNG: va bene in tutti e tre i formati
async function png(src, w, h) {
  const im = new Image(); im.src = src; await im.decode();
  const cv = document.createElement('canvas'); cv.width = Math.round(w || im.naturalWidth); cv.height = Math.round(h || im.naturalHeight);
  const g = cv.getContext('2d'); if (w) { g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); }
  g.drawImage(im, 0, 0, cv.width, cv.height);
  const b = await new Promise(r => cv.toBlob(r, 'image/png'));
  return { bytes: new Uint8Array(await b.arrayBuffer()), w: cv.width, h: cv.height };
}
async function logo(imp) {
  let d = null;
  const sel = String(imp?.logoCop ?? imp?.logo ?? '');
  if (sel.startsWith('data:')) d = sel;
  else if (sel.startsWith('lib:')) d = Object.keys(imp).filter(k => /^logos/.test(k) && Array.isArray(imp[k])).flatMap(k => imp[k]).find(x => x?.id === sel.slice(4))?.d;
  if (!d) { try { d = JSON.parse(localStorage.getItem('fusaro-logo') || 'null')?.d; } catch {} }
  for (const s of [d, new URL('../shared/logo-fusaro.png', import.meta.url).href]) if (s) { try { return { ...await png(s), mime: 'image/png', mm: 55, align: 'left' }; } catch {} }
  return null;
}

// d = { nome, lavoro, autore, impresa, dati: [[voce, valore]], esito: [], prese, cavi, distinta, svg, w, h }
export async function esporta(formato, d) {
  const L = await logo(d.impresa), l = d.lavoro || {}, i = d.impresa || {};
  const data = new Date().toLocaleDateString('it-IT');
  const testa = [['Azienda', [i.rag || 'FUSARO IMPIANTI SRL', [[i.via, i.civ].filter(Boolean).join(' '), [i.cap, i.comune, i.prov && `(${i.prov})`].filter(Boolean).join(' ')].filter(Boolean).join(', ')].filter(Boolean).join(' - ')],
    ['Redatto da', d.autore || '–'], ['Data', data], ['Disegno', d.nome],
    ...(l.job ? [['Lavoro', [l.job, l.descr].filter(Boolean).join(' - ')]] : []), ...(l.cliente ? [['Cliente', l.cliente]] : []), ...(l.indirizzo ? [['Indirizzo', l.indirizzo]] : [])];
  const prese = { columns: [C('Presa', .5), C('Collegata a', 1.4), C('Cavo dalla centrale m', 1, { r: 1 }), C('Perdita dB', .8, { r: 1 }), C('Livello dBµV', .9, { r: 1 }), C('Esito', .8)], rows: d.prese };
  const cavi = { columns: [C('Da', 1.4), C('A', 1.4), C('Metri', .6, { r: 1 }), C('Perdita dB', .7, { r: 1 })], rows: d.cavi };
  const cod = m => COMPONENTI.find(c => c[1] === m);
  const dist = { columns: [C('Descrizione', 2.4), C('Modello', 1), C('Codice', .8), C('Q.tà', .5, { r: 1 }), C('U.M.', .4)],
    rows: d.distinta.map(([desc, mod, q, um]) => [desc, mod, cod(mod)?.[2] || (mod === 'MBJ3r345U T2' ? '223615' : ''), q, um]) };
  const NOTE = ['Livelli calcolati in banda TV con le perdite dichiarate nelle schede tecniche Fracarro. I livelli reali vanno verificati con il misuratore di campo.',
    'Schema di massima: non sostituisce il progetto. Chiudere con 75 ohm le uscite libere e la fine di ogni montante.'];
  const nome = ['Calcolo impianto TV', l.job, d.nome, new Date().toISOString().slice(0, 10)].filter(Boolean).join('_').replace(/[^\p{L}\p{N}\-.]+/gu, '_').replace(/_+/g, '_').slice(0, 120);
  const piede = [TITOLO, l.job && 'Lavoro ' + l.job, d.nome, data].filter(Boolean).join(' · ');
  if (formato === 'xlsx') {
    const head = t => ({ title: `${TITOLO} - ${t}`, sub: [l.job && 'Lavoro ' + l.job, l.cliente, d.nome, data].filter(Boolean).join(' · '), logo: L });
    const n = v => Number.isFinite(v) ? Math.round(v * 10) / 10 : v;
    return { nome: nome + '.xlsx', blob: new Blob([buildXLSX([
      { name: 'Dati', columns: [C('Voce'), C('Valore')], rows: [...testa, ...d.dati, ...d.esito.map(x => ['Esito', x]), ...NOTE.map(x => ['Nota', x])], head: head('dati') },
      { name: 'Prese', ...prese, rows: prese.rows.map(r => r.map(n)), head: head('livelli alle prese') },
      { name: 'Cavi', ...cavi, rows: cavi.rows.map(r => r.map(n)), head: head('cavi') },
      { name: 'Distinta', ...dist, head: head('distinta materiali') }])], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }) };
  }
  // disegni larghi: PDF in A3 e Word in orizzontale, così le scritte restano leggibili
  const largo = d.w / d.h > 1.25, k = Math.min(3, 4500 / Math.max(d.w, d.h));
  const im = await png('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(d.svg), d.w * k, d.h * k);
  const B = [...(L ? [{ t: 'logo', ...L }] : []), { t: 'title', text: TITOLO }, { t: 'kv', items: testa },
    { t: 'h1', text: 'Esito' }, ...d.esito.map(text => ({ t: 'p', text })), { t: 'kv', items: d.dati }, ...NOTE.map(text => ({ t: 'note', text })), { t: 'break' },
    { t: 'h1', text: 'Schema di distribuzione' }, { t: 'image', ...im, caption: 'Sui cavi i metri, accanto alle prese il livello in dBµV.' },
    { t: 'h1', text: 'Livelli alle prese' }, { t: 'table', ...prese }, { t: 'h1', text: 'Distinta materiali' }, { t: 'table', ...dist },
    { t: 'h1', text: 'Cavi' }, { t: 'table', ...cavi }];
  const op = { landscape: largo, a3: largo && d.w > 900, footer: piede, title: `${TITOLO} · ${d.nome}`, fs: 1.1 };
  if (formato === 'docx') return { nome: nome + '.docx', blob: new Blob([buildDOCX(B, op)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }) };
  return { nome: nome + '.pdf', blob: await buildPDF(B, op) };
}
export function scarica({ nome, blob }) {
  const u = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = u; a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 10000);
}
