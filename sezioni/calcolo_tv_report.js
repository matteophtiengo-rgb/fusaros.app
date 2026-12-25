// Calcolo impianto TV: esportazione in PDF, Word ed Excel con la grafica dei report Fusaro.
import { buildDOCX, buildXLSX, loadPdfLib, pdfSafe } from '../shared/report.js';
import { COMPONENTI, AMPLI, ALIM } from './calcolo_tv_componenti.js';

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
  const prese = { columns: [C('Presa', .5), C('Collegata a', 1.4), C('Cavo dall’amplificazione m', 1, { r: 1 }), C('Perdita dB', .8, { r: 1 }), C('Livello dBµV', .9, { r: 1 }), C('Esito', .8)], rows: d.prese };
  const cavi = { columns: [C('Da', 1.4), C('A', 1.4), C('Metri', .6, { r: 1 }), C('Perdita dB', .7, { r: 1 })], rows: d.cavi };
  const cod = m => COMPONENTI.find(c => c[1] === m);
  const dist = { columns: [C('Descrizione', 2.4), C('Modello', 1), C('Codice', .8), C('Q.tà', .5, { r: 1 }), C('U.M.', .4)],
    rows: d.distinta.map(([desc, mod, q, um]) => [desc, mod, cod(mod)?.[2] || (AMPLI[mod] || ALIM[mod])?.codice || ({ 'MBJ3r345U T2': '223615', 'ELIKA 700 C': '213229' }[mod] || ''), q, um]) };
  const NOTE = ['Livelli calcolati in banda TV con le perdite dichiarate nelle schede tecniche Fracarro. I livelli reali vanno verificati con il misuratore di campo.',
    'Schema di massima: non sostituisce il progetto. Chiudere con 75 ohm le uscite libere e la fine di ogni montante.'];
  const v = k => d.dati.find(x => x[0].startsWith(k))?.[1];
  if (v('Minimo') === '46' && v('Massimo') === '74') NOTE.unshift('Limiti alla presa secondo la guida CEI 100-7: 45-74 dBµV in DVB-T (64QAM 2/3), 46-74 dBµV in DVB-T2 (256QAM 3/4).');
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
  if (formato === 'a4' || formato === 'a3') return { nome: nome.replace('Calcolo', 'Schema') + '_' + formato.toUpperCase() + '.pdf', blob: await soloSchema({ L, im, d, l, data, a3: formato === 'a3' }) };
  const B = [...(L ? [{ t: 'logo', ...L }] : []), { t: 'title', text: TITOLO }, { t: 'kv', items: testa },
    { t: 'h1', text: 'Esito' }, ...d.esito.map(text => ({ t: 'p', text })), { t: 'kv', items: d.dati }, ...NOTE.map(text => ({ t: 'note', text })), { t: 'break' },
    { t: 'h1', text: 'Schema di distribuzione' }, { t: 'image', ...im, caption: 'Sui cavi i metri, accanto alle prese il livello in dBµV.' },
    { t: 'h1', text: 'Livelli alle prese' }, { t: 'table', ...prese }, { t: 'h1', text: 'Distinta materiali' }, { t: 'table', ...dist },
    { t: 'h1', text: 'Cavi' }, { t: 'table', ...cavi }];
  const op = { landscape: largo, footer: piede, title: `${TITOLO} · ${d.nome}`, fs: 1.1 };
  if (formato === 'docx') return { nome: nome + '.docx', blob: new Blob([buildDOCX(B, op)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }) };
  return { nome: nome + '.pdf', blob: await paginaUnica({ L, im, testa, dist, piede, note: NOTE, d }) };
}
// Solo lo schema, a tutta pagina, da stampare: foglio A4 o A3, verticale o orizzontale secondo come il disegno viene più grande.
async function soloSchema({ L, im, d, l, data, a3 }) {
  const { PDFDocument, StandardFonts, rgb } = await loadPdfLib(), doc = await PDFDocument.create();
  const [a, b] = a3 ? [841.89, 1190.55] : [595.28, 841.89], M = 24, GIU = 12;
  // avviso in rosso sul foglio se l'impianto non è a posto (prima lo schema stampava solo i livelli, in verde)
  const male = !/^Tutte/.test(d.esito[0]), F = await doc.embedFont(StandardFonts.Helvetica), FB = await doc.embedFont(StandardFonts.HelveticaBold);
  const righe = !male ? [] : d.esito.slice(0, 4).flatMap(t => { const o = []; let q = ''; for (const p of String(t).split(/\s+/)) { const c = q ? q + ' ' + p : p; if (q && FB.widthOfTextAtSize(pdfSafe(c), 8.5) > a - 2 * M - 12) { o.push(q); q = p; } else q = c; } return [...o, q]; });
  const SU = 34 + (righe.length ? righe.length * 11 + 12 : 0);
  const scala = (w, h) => Math.min((w - 2 * M) / d.w, (h - 2 * M - SU - GIU) / d.h);
  const [PW, PH] = scala(a, b) >= scala(b, a) ? [a, b] : [b, a], k = Math.min(scala(PW, PH), 2);
  const pg = doc.addPage([PW, PH]);
  const INK = rgb(.09, .13, .15), MUTE = rgb(.36, .41, .45), ROSSO = rgb(.69, .13, .1);
  doc.setTitle(pdfSafe('Schema impianto TV - ' + d.nome)); doc.setCreator('FUSARO IMPIANTI');
  let sx = M;
  if (L) { const w = Math.min(110, 24 * L.w / L.h), h = w * L.h / L.w; pg.drawImage(await doc.embedPng(L.bytes), { x: M, y: PH - M - h, width: w, height: h }); sx += w + 16; }
  const destra = (t, y, f, s, c) => { let q = pdfSafe(t); const max = PW - M - sx; if (f.widthOfTextAtSize(q, s) > max) { while (q.length > 1 && f.widthOfTextAtSize(q + '...', s) > max) q = q.slice(0, -1); q += '...'; } pg.drawText(q, { x: PW - M - f.widthOfTextAtSize(q, s), y, size: s, font: f, color: c }); };
  destra('Schema impianto TV - ' + d.nome, PH - M - 11, FB, 11, INK);
  destra([l.job && 'Lavoro ' + l.job, l.cliente, l.descr, data].filter(Boolean).join(' - '), PH - M - 23, F, 7.5, MUTE);
  pg.drawLine({ start: { x: M, y: PH - M - 29 }, end: { x: PW - M, y: PH - M - 29 }, thickness: 1, color: rgb(.64, .32, .1) });
  if (righe.length) {
    pg.drawRectangle({ x: M, y: PH - M - 35 - righe.length * 11 - 6, width: PW - 2 * M, height: righe.length * 11 + 6, borderColor: ROSSO, borderWidth: 1, color: rgb(1, .95, .94) });
    righe.forEach((t, i) => pg.drawText(pdfSafe(t), { x: M + 6, y: PH - M - 35 - 10 - i * 11, size: 8.5, font: FB, color: ROSSO }));
  }
  const w = d.w * k, h = d.h * k, spazio = PH - 2 * M - SU - GIU;
  pg.drawImage(await doc.embedPng(im.bytes), { x: (PW - w) / 2, y: M + GIU + (spazio - h) / 2, width: w, height: h });
  pg.drawText(pdfSafe('Sui cavi i metri, accanto alle prese il livello in dBµV. Schema di massima: non sostituisce il progetto.'), { x: M, y: M - 4, size: 6.5, font: F, color: MUTE });
  return new Blob([await doc.save()], { type: 'application/pdf' });
}
// PDF in una pagina sola: intestazione, disegno il più grande possibile, dati e distinta in basso.
// A4 verticale o orizzontale secondo la forma del disegno; A3 orizzontale per gli impianti molto larghi.
async function paginaUnica({ L, im, testa, dist, piede, note, d }) {
  const { PDFDocument, StandardFonts, rgb } = await loadPdfLib(), doc = await PDFDocument.create();
  const largo = d.w / d.h > 1.05, a3 = d.w > 1300;
  const [PW, PH] = a3 ? [1190.55, 841.89] : largo ? [841.89, 595.28] : [595.28, 841.89];
  const F = await doc.embedFont(StandardFonts.Helvetica), FB = await doc.embedFont(StandardFonts.HelveticaBold), pg = doc.addPage([PW, PH]);
  const INK = rgb(.09, .13, .15), MUTE = rgb(.36, .41, .45), ACC = rgb(.64, .32, .1), HEAD = rgb(.17, .21, .25), LINE = rgb(.75, .79, .82), ZEB = rgb(.955, .965, .97);
  const OK = rgb(.12, .49, .27), NO = rgb(.69, .21, .17), M = 30, CW = PW - 2 * M;
  doc.setTitle(pdfSafe(`${TITOLO} - ${d.nome}`)); doc.setCreator('FUSARO IMPIANTI');
  const tx = (t, x, y, s = 8, f = F, c = INK) => pg.drawText(pdfSafe(t), { x, y, size: s, font: f, color: c });
  const lar = (t, s, f = F) => f.widthOfTextAtSize(pdfSafe(t), s);
  const riga = (y, c = LINE, sp = .5, x0 = M, x1 = M + CW) => pg.drawLine({ start: { x: x0, y }, end: { x: x1, y }, thickness: sp, color: c });
  const aCapo = (t, w, s, f = F) => { const o = []; let l = ''; for (const p of String(t).split(/\s+/)) { const c = l ? l + ' ' + p : p; if (l && lar(c, s, f) > w) { o.push(l); l = p; } else l = c; } return [...o, l]; };
  // intestazione
  let y = PH - M;
  if (L) { const li = await doc.embedPng(L.bytes), h = 32, w = Math.min(150, h * L.w / L.h); pg.drawImage(li, { x: M, y: y - w * L.h / L.w, width: w, height: w * L.h / L.w }); }
  tx(TITOLO, M + CW - lar(TITOLO, 16, FB), y - 14, 16, FB); tx(d.nome, M + CW - lar(d.nome, 9), y - 28, 9, F, MUTE);
  y -= 40; riga(y, ACC, 1.2); y -= 4;
  // dati del lavoro su due colonne
  const voci = testa.filter(([k]) => k !== 'Disegno'), col = (CW - 20) / 2, yy = [y, y];
  voci.forEach(([k, v], i) => { const c = k === 'Lavoro' || k === 'Cliente' || k === 'Indirizzo' ? 0 : 1, x = M + c * (col + 20), r = aCapo(v, col - 62, 8);
    tx(k, x, yy[c] - 9, 8, FB); r.forEach((l, j) => tx(l, x + 62, yy[c] - 9 - j * 10, 8)); yy[c] -= r.length * 10 + 2; });
  y = Math.min(...yy) - 4; riga(y); y -= 4;
  d.esito.forEach((t, i) => aCapo(t, CW, 9, FB).forEach(l => { tx(l, M, y - 9, 9, FB, i || !/^Tutte/.test(t) ? NO : OK); y -= 12; }));
  const alto = y - 4;
  // in basso: piè di pagina, note, dati e distinta
  tx(piede, M, 18, 6.5, F, MUTE);
  let b = 30; [...note].reverse().forEach(n => { aCapo(n, CW, 6.5).reverse().forEach(l => { tx(l, M, b, 6.5, F, MUTE); b += 8; }); });
  b += 6;
  const righe = dist.rows, rh = Math.min(11, Math.max(7.5, (PH * .27) / (righe.length + 1))), s = Math.min(7.5, rh - 2.6), wd = Math.min(200, CW * .32), xd = M + wd + 18, wt = CW - wd - 18;
  const H = Math.max(righe.length + 1, d.dati.length + 1) * rh, cima = b + H;
  const tab = (x, w, tit, rows, ws, dx) => {
    pg.drawRectangle({ x, y: cima - rh, width: w, height: rh, color: HEAD });
    const cella = (t, i, yb, f, c) => { let x0 = x + ws.slice(0, i).reduce((a, q) => a + q, 0) * w, q = String(t), max = ws[i] * w - 6; while (q.length > 1 && lar(q, s, f) > max) q = q.slice(0, -1); tx(q, dx.includes(i) ? x0 + ws[i] * w - 3 - lar(q, s, f) : x0 + 3, yb + (rh - s) / 2 + .8, s, f, c); };
    tit.forEach((t, i) => cella(t, i, cima - rh, FB, rgb(1, 1, 1)));
    rows.forEach((r, k) => { const yb = cima - rh * (k + 2); if (k % 2) pg.drawRectangle({ x, y: yb, width: w, height: rh, color: ZEB }); r.forEach((t, i) => cella(typeof t === 'number' ? t.toLocaleString('it-IT') : t, i, yb, F, INK)); riga(yb, LINE, .3, x, x + w); });
  };
  tab(M, wd, ['Dati di calcolo', ''], d.dati, [.76, .24], [1]);
  tab(xd, wt, dist.columns.map(c => c.label), righe, [.46, .22, .14, .1, .08], [3]);
  // disegno: tutto lo spazio che resta
  const di = await doc.embedPng(im.bytes), sp = alto - cima - 12, k = Math.min(CW / d.w, sp / d.h, 1.25), w = d.w * k, h = d.h * k;
  pg.drawImage(di, { x: M + (CW - w) / 2, y: cima + 6 + (sp - h) / 2, width: w, height: h });
  return new Blob([await doc.save()], { type: 'application/pdf' });
}
export function scarica({ nome, blob }) {
  const u = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = u; a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 10000);
}
