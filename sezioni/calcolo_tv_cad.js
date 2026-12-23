// Calcolo impianto TV, vista "Disegno": componenti trascinabili, collegamenti con metri di cavo, livelli calcolati.
// I dati restano su questo dispositivo.
import { PREDEFINITI } from './calcolo_tv_schema.js';
import { DERIVATORI, PARTITORI, opzioni, dati } from './calcolo_tv_componenti.js';

const num = v => { const s = String(v ?? '').trim().replace(',', '.'); return s === '' ? NaN : Number(s); };
const fmt = v => Number.isFinite(v) ? v.toLocaleString('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '–';
const DATI = [['segnale', 'Segnale antenna (dBµV)'], ['uscita', 'Uscita centrale (dBµV)'], ['cavo', 'Cavo: dB ogni 100 m'],
  ['presa', 'Perdita presa (dB)'], ['min', 'Minimo alla presa (dBµV)'], ['max', 'Massimo alla presa (dBµV)'], ['mux', 'Numero di mux']];
const CENTRALE = { uscitaMax: 120, guadagnoMax: 35, guadagnoMin: 15 }; // MBJ3r345U T2
const R = 14; // raggio della presa

const uscite = n => n.m === 'antenna' || n.m === 'centrale' ? 1 : n.m === 'presa' ? 0 : DERIVATORI[n.m] ? DERIVATORI[n.m][2] : PARTITORI[n.m][1];
const larghezza = n => n.m === 'presa' ? 2 * R : n.m === 'antenna' ? 64 : n.m === 'centrale' ? 130 : DERIVATORI[n.m] ? 80 : Math.max(80, uscite(n) * 34);
const file = n => Math.ceil(uscite(n) / 2);
const altezza = n => n.m === 'presa' ? 2 * R : DERIVATORI[n.m] ? Math.max(44, file(n) * 36) : 44;
// porte di uscita 0..u-1. Derivatore: derivate ai lati (pari a sinistra, dispari a destra), porta u = passante, sotto. Gli altri: tutte sotto.
export function porta(n, p) {
  const u = uscite(n), w = larghezza(n), h = altezza(n);
  if (!DERIVATORI[n.m]) return { x: n.x - w / 2 + w * (p + .5) / u, y: n.y + h, scala: 14 + 8 * Math.min(p, u - 1 - p) };
  if (p === u) return { x: n.x, y: n.y + h };
  const lato = p % 2 ? 1 : -1;
  return { x: n.x + lato * w / 2, y: n.y + h * (Math.floor(p / 2) + .5) / file(n), lato };
}
const porte = n => Array.from({ length: uscite(n) + (DERIVATORI[n.m] ? 1 : 0) }, (_, p) => p);

export function calcolaDisegno(s) {
  const d = Object.fromEntries(DATI.map(([k]) => [k, num(s[k])]));
  const nodi = new Map(s.nodi.map(n => [n.id, n])), liv = {}, fili = {}, visti = new Set();
  const perdCavo = f => num(f.m) * d.cavo / 100;
  const scendi = (n, ingresso) => {
    if (visti.has(n.id)) return; visti.add(n.id);
    liv[n.id] = n.m === 'presa' ? ingresso - d.presa : ingresso;
    for (const f of s.fili.filter(f => f.a === n.id)) {
      const u = uscite(n);
      const perdita = n.m === 'centrale' ? 0 : DERIVATORI[n.m] ? DERIVATORI[n.m][f.p === u ? 0 : 1] : PARTITORI[n.m][0];
      const arrivo = ingresso - perdita - perdCavo(f), b = nodi.get(f.b);
      fili[f.id] = arrivo;
      if (b) scendi(b, arrivo);
    }
  };
  s.nodi.filter(n => n.m === 'centrale').forEach(n => scendi(n, d.uscita));
  const ingressi = {};
  s.fili.forEach(f => { if (nodi.get(f.a)?.m === 'antenna') ingressi[f.b] = d.segnale - perdCavo(f); });
  const prese = s.nodi.filter(n => n.m === 'presa').map(n => ({ id: n.id, v: liv[n.id] }));
  const collegate = prese.filter(p => Number.isFinite(p.v));
  const centrali = s.nodi.filter(n => n.m === 'centrale').map(n => {
    const guadagno = d.uscita - ingressi[n.id];
    return !Number.isFinite(ingressi[n.id]) ? 'Collega l’antenna alla centrale.'
      : d.uscita > CENTRALE.uscitaMax - (d.mux > 2 ? 7.5 * Math.log10(d.mux - 1) : 0) ? 'Uscita troppo alta per la centrale.'
      : guadagno > CENTRALE.guadagnoMax ? `Guadagno insufficiente: servono ${fmt(guadagno)} dB, la centrale ne dà ${CENTRALE.guadagnoMax}.`
      : guadagno < CENTRALE.guadagnoMin ? `Segnale forte: serve un attenuatore da ${fmt(CENTRALE.guadagnoMin - guadagno)} dB.` : '';
  }).filter(Boolean);
  return { d, liv, fili, ingressi, centrali, prese: prese.length, scollegate: prese.length - collegate.length,
    basse: collegate.filter(p => p.v < d.min).length, alte: collegate.filter(p => p.v > d.max).length, collegate: collegate.length };
}

// Regole di collegamento: antenna solo nella centrale, niente anelli, un cavo per porta.
export function collega(s, a, p, b) {
  const A = s.nodi.find(n => n.id === a), B = s.nodi.find(n => n.id === b);
  if (!A || !B || a === b || B.m === 'antenna') return 'Collegamento non possibile.';
  if ((A.m === 'antenna') !== (B.m === 'centrale')) return 'L’antenna si collega solo alla centrale.';
  for (let x = a, i = 0; x && i < 999; i++) { x = s.fili.find(f => f.b === x)?.a; if (x === b) return 'Il collegamento creerebbe un anello.'; }
  const vecchio = s.fili.find(f => f.b === b);
  s.fili = s.fili.filter(f => f.b !== b && !(f.a === a && f.p === p));
  const metri = vecchio?.m ?? (A.m === 'antenna' ? 10 : B.m === 'presa' ? 15 : A.m === 'centrale' ? 5 : 10);
  s.fili.push({ id: s.prossimo++, a, p, b, m: metri });
  return '';
}

const vuoto = () => ({ segnale: 60, uscita: '95,5', cavo: 19, presa: 1, min: 55, max: 74, mux: 8, prossimo: 1, nodi: [], fili: [] });
const nodo = (s, m, x, y) => { const n = { id: s.prossimo++, m, x, y }; s.nodi.push(n); return n; };
const unisci = (s, a, p, b, m) => { if (!collega(s, a.id, p, b.id)) s.fili.at(-1).m = m; };
const presaA = (s, n, p, metri, dist = 50) => { const q = porta(n, p); const pr = nodo(s, 'presa', q.x + q.lato * dist, q.y - R); unisci(s, n, p, pr, metri); };
export function esempio() {
  const s = vuoto(), a = nodo(s, 'antenna', 300, 0), c = nodo(s, 'centrale', 300, 80), pa = nodo(s, 'PA2', 300, 170);
  unisci(s, a, 0, c, 0); unisci(s, c, 0, pa, 10);
  const sx = nodo(s, 'DE2-10', 150, 270); unisci(s, pa, 0, sx, 120); presaA(s, sx, 0, 0);
  let prima = pa, p = 1;
  [['DE2-22', 270, 5, 1], ['DE4-18', 360, 10, 4], ['DE4-18', 480, 20, 4], ['DE4-18', 600, 20, 4], ['DE2-10', 720, 40, 2]].forEach(([m, y, metri, prese]) => {
    const n = nodo(s, m, 430, y); unisci(s, prima, p, n, metri);
    for (let i = 0; i < prese; i++) presaA(s, n, i, 0);
    prima = n; p = uscite(n);
  });
  return s;
}
// Ridisegna l'impianto a piani come componenti liberi
export function daSchema(q) {
  const s = vuoto(); ['segnale', 'uscita', 'cavo', 'presa', 'min', 'max', 'mux'].forEach(k => s[k] = q[k]);
  const SLOT = 310, a = nodo(s, 'antenna', 0, 0), c = nodo(s, 'centrale', 0, 80);
  unisci(s, a, 0, c, q.antenna);
  let prima = c, p0 = 0, y = 180;
  if (PARTITORI[q.scala]) { const n = nodo(s, q.scala, 0, y); unisci(s, c, 0, n, 0); prima = n; y += 100; }
  q.piani.forEach((p, i) => {
    const piano = nodo(s, p.tipo, 0, y), der = !!DERIVATORI[p.tipo], ya = y + altezza(piano) + 60, coppie = Math.ceil(p.app / 2);
    unisci(s, prima, p0, piano, i ? q.dp : q.dc);
    let basso = ya;
    for (let k = 0; k < p.app; k++) {
      const x = der ? (k % 2 ? 1 : -1) * SLOT * (coppie - Math.floor(k / 2) - .4) : SLOT * (k - (p.app - 1) / 2);
      const app = nodo(s, p.der, Math.round(x / 10) * 10, ya);
      if (k < uscite(piano)) unisci(s, piano, k, app, q.da);
      for (let j = 0; j < p.prese; j++) {
        if (DERIVATORI[p.der] && j < uscite(app)) presaA(s, app, j, q.dpr, 54);
        else { const pr = nodo(s, 'presa', app.x + (j - (p.prese - 1) / 2) * 50, ya + 120); if (j < uscite(app)) unisci(s, app, j, pr, q.dpr); basso = ya + 80; }
      }
      basso = Math.max(basso, ya + altezza(app));
    }
    prima = piano; p0 = der ? uscite(piano) : -1; y = basso + 80;
  });
  return s;
}

const CSS = `
.cad{display:flex;flex-direction:column;gap:var(--gap)}
.cad-barra{display:flex;flex-wrap:wrap;gap:8px}
.cad-barra .btn,.cad-barra select{min-height:var(--tap);flex:1 1 130px;justify-content:center;border-radius:var(--radius-s)}
.cad select,.cad input{min-height:var(--tap);min-width:0;width:100%;padding:0 12px;border-radius:var(--radius-s);border:1px solid var(--line-2);background:var(--card);color:var(--text)}
.cad-tela{position:relative;height:min(68vh,640px);min-height:380px;border:1px solid var(--line-2);border-radius:var(--radius-s);overflow:hidden;background:var(--card)}
.cad-tela svg{width:100%;height:100%;display:block;touch-action:none;user-select:none;-webkit-user-select:none;cursor:grab}
.cad-zoom{position:absolute;right:8px;bottom:8px;display:flex;gap:8px}
.cad-zoom .btn{min-width:var(--tap);min-height:var(--tap);justify-content:center;background:var(--card)}
.cad svg text{fill:var(--text);font-size:11px;font-weight:600;pointer-events:none}
.cad .alone{stroke:var(--card);stroke-width:4px;paint-order:stroke}
.cad .nodo>rect,.cad .nodo>circle.corpo{fill:var(--card);stroke:var(--text);stroke-width:1.5}
.cad .nodo{cursor:move} .cad .sel>rect,.cad .sel>circle.corpo{stroke:var(--accent,#a0521b);stroke-width:3.5}
.cad .filo{fill:none;stroke:var(--text);stroke-width:1.5}
.cad .filo.sel{stroke:var(--accent,#a0521b);stroke-width:4}
.cad .presa-filo{fill:none;stroke:transparent;stroke-width:16;cursor:pointer}
.cad .porta{fill:var(--card);stroke:var(--text);stroke-width:1.5}
.cad .porta.on{fill:var(--accent,#a0521b)}
.cad .tocco{fill:transparent;cursor:crosshair}
.cad svg text.ok{fill:var(--ok,#1e7d46)} .cad svg text.no{fill:var(--err,#c0392b)} .cad svg text.lieve{fill:var(--text-2);font-weight:400}
.cad .scheda{display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end}
.cad .scheda .campo{flex:1 1 180px} .cad .scheda .btn{min-height:var(--tap)}
.cad .campi{grid-template-columns:repeat(auto-fill,minmax(min(100%,135px),1fr))}
.cad .campo{justify-content:flex-end}
.cad .avviso{margin:0} .cad .avviso+.avviso{margin-top:8px} .cad p{margin:0}`;

export async function monta(el, ctx) {
  const { esc, profilo } = ctx;
  const K = 'fusaro-calcolo-tv-cad-' + (profilo?.id || 'anteprima');
  let s = esempio();
  try { const x = JSON.parse(localStorage.getItem(K) || 'null'); if (x?.nodi?.length && x.nodi.every(n => ['antenna', 'centrale', 'presa'].includes(n.m) || DERIVATORI[n.m] || PARTITORI[n.m])) s = { ...s, ...x }; } catch {}
  if (!document.getElementById('tv-css-cad')) {
    const st = document.createElement('style'); st.id = 'tv-css-cad'; st.textContent = CSS; document.head.appendChild(st);
  }
  el.innerHTML = `<div class="cad">
    <p class="sotto">Trascina i componenti. Per collegare: tocca un pallino di uscita, poi il componente da alimentare (o trascina il cavo).</p>
    <div class="cad-barra">
      <select id="cad-nuovo" aria-label="Aggiungi componente"><option value="">+ Aggiungi…</option><option value="presa">Presa TV</option>${opzioni('', 'tutti', true)}<option value="antenna">Antenna</option><option value="centrale">Centrale</option></select>
      <button type="button" class="btn" id="cad-annulla">Annulla</button>
      <button type="button" class="btn" id="cad-importa">Carica dallo schema a piani</button>
      <button type="button" class="btn" id="cad-esempio">Esempio</button>
    </div>
    <div class="cad-tela"><svg id="cad-svg" role="application" aria-label="Disegno dell’impianto"></svg>
      <div class="cad-zoom"><button type="button" class="btn" data-z="-1" aria-label="Riduci">−</button><button type="button" class="btn" data-z="0">Adatta</button><button type="button" class="btn" data-z="1" aria-label="Ingrandisci">+</button></div></div>
    <section class="card" id="cad-scheda"></section>
    <div id="cad-ris" aria-live="polite"></div>
    <section class="card"><div class="campi">${DATI.map(([k, l]) => `<div class="campo"><label for="cad-${k}">${l}</label><input id="cad-${k}" data-k="${k}" type="text" inputmode="decimal" value="${esc(String(s[k]))}"></div>`).join('')}</div></section>
  </div>`;
  const $ = q => el.querySelector(q), svg = $('#cad-svg');
  let v = { x: 0, y: 0, k: 1 }, sel = null, uscita = null, gesto = null, avviso = '';
  const dita = new Map(), storia = [];
  const salva = () => { try { localStorage.setItem(K, JSON.stringify(s)); } catch {} };
  const ricorda = (copia = JSON.stringify(s)) => { storia.push(copia); if (storia.length > 50) storia.shift(); };
  const perId = id => s.nodi.find(n => n.id === id);

  // punto di arrivo: le prese alimentate da un lato si collegano di fianco, il resto da sopra
  const arrivo = (a, B) => B.m === 'presa' && a.lato ? { x: B.x - a.lato * R, y: B.y + R, fianco: true } : { x: B.x, y: B.y };
  function percorso(a, b) {
    if (a.lato) {
      const oltre = (b.x - a.x) * a.lato, x = a.x + a.lato * 14;
      if (b.fianco) return oltre > 0 ? `M${a.x} ${a.y}H${(a.x + b.x) / 2}V${b.y}H${b.x}` : `M${a.x} ${a.y}H${x}V${b.y - 26}H${b.x - a.lato * 12}V${b.y}H${b.x}`;
      return oltre > 14 && b.y > a.y ? `M${a.x} ${a.y}H${b.x}V${b.y}` : `M${a.x} ${a.y}H${x}V${b.y - 14}H${b.x}V${b.y}`;
    }
    const m = a.y + (a.scala || 14);
    if (b.x === a.x && b.y > a.y) return `M${a.x} ${a.y}V${b.y}`;
    return b.y > m + 10 ? `M${a.x} ${a.y}V${m}H${b.x}V${b.y}` : `M${a.x} ${a.y}V${m}H${(a.x + b.x) / 2}V${b.y - 14}H${b.x}V${b.y}`;
  }
  function disegna() {
    const r = calcolaDisegno(s), o = [];
    const passo = 20 * v.k;
    o.push(`<defs><pattern id="cad-griglia" width="${passo}" height="${passo}" x="${v.x}" y="${v.y}" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" style="fill:var(--line-2)"/></pattern></defs><rect data-fondo width="100%" height="100%" fill="url(#cad-griglia)"/><g transform="translate(${v.x} ${v.y}) scale(${v.k})">`);
    const scritte = [];
    for (const f of s.fili) {
      const A = perId(f.a), B = perId(f.b); if (!A || !B) continue;
      const a = porta(A, f.p), b = arrivo(a, B), d = percorso(a, b);
      o.push(`<path class="filo${sel?.f === f.id ? ' sel' : ''}" d="${d}"/><path class="presa-filo" data-f="${f.id}" d="${d}"/>`);
      if (num(f.m) !== 0 || B.m !== 'presa') scritte.push(b.fianco ? `<text class="alone lieve" x="${(a.x + b.x) / 2}" y="${b.y - 4}" text-anchor="middle">${esc(String(f.m))} m</text>`
        : `<text class="alone lieve" x="${b.x + 6}" y="${b.y - 8}">${esc(String(f.m))} m</text>`);
    }
    if (gesto?.tipo === 'cavo' && gesto.punto) o.push(`<path class="filo sel" d="${percorso(porta(perId(gesto.n), gesto.p), gesto.punto)}"/>`);
    for (const n of s.nodi) {
      const w = larghezza(n), x = n.x - w / 2, l = r.liv[n.id];
      o.push(`<g class="nodo${sel?.n === n.id ? ' sel' : ''}" data-n="${n.id}">`);
      if (n.m === 'presa') {
        const cavo = s.fili.find(f => f.b === n.id), lato = cavo && perId(cavo.a) ? porta(perId(cavo.a), cavo.p).lato : 0;
        o.push(`<circle class="corpo" cx="${n.x}" cy="${n.y + R}" r="${R}"/><path class="filo" d="M${n.x - R} ${n.y + R}h${2 * R}"/>`);
        o.push(`<text class="alone ${!Number.isFinite(l) ? 'lieve' : l < r.d.min || l > r.d.max ? 'no' : 'ok'}" x="${n.x + (lato || 0) * (R + 5)}" y="${n.y + (lato ? R + 4 : 2 * R + 13)}" text-anchor="${lato ? lato > 0 ? 'start' : 'end' : 'middle'}">${fmt(l)}</text>`);
      } else {
        o.push(`<rect x="${x}" y="${n.y}" width="${w}" height="${altezza(n)}" rx="6"/>`);
        const titolo = n.m === 'antenna' ? 'Antenna' : n.m === 'centrale' ? 'Centrale' : n.m;
        const sotto = n.m === 'antenna' ? `${fmt(r.d.segnale)}` : n.m === 'centrale' ? `${Number.isFinite(r.ingressi[n.id]) ? fmt(r.ingressi[n.id]) : '?'} → ${fmt(r.d.uscita)}` : Number.isFinite(l) ? `${fmt(l)} dBµV` : 'scollegato';
        o.push(`<text x="${n.x}" y="${n.y + altezza(n) / 2 - 3}" text-anchor="middle">${titolo}</text><text class="lieve" x="${n.x}" y="${n.y + altezza(n) / 2 + 11}" text-anchor="middle">${sotto}</text>`);
      }
      o.push('</g>');
      for (const p of porte(n)) {
        const q = porta(n, p), usata = s.fili.some(f => f.a === n.id && f.p === p);
        const acceso = uscita?.n === n.id && uscita.p === p;
        o.push(`<circle class="porta${usata || acceso ? ' on' : ''}" cx="${q.x}" cy="${q.y}" r="${acceso ? 8 : 5}"/>`);
        if (!usata && (DERIVATORI[n.m] || PARTITORI[n.m])) o.push(`<text class="lieve alone" x="${q.x + (q.lato || 0) * 8}" y="${q.y + (q.lato ? 4 : 17)}" text-anchor="${q.lato ? q.lato > 0 ? 'start' : 'end' : 'middle'}">75Ω</text>`);
        o.push(`<circle class="tocco" data-porta="${p}" data-di="${n.id}" cx="${q.x}" cy="${q.y}" r="${Math.min(17, Math.max(12, 16 / v.k))}"/>`);
      }
    }
    svg.innerHTML = o.join('') + scritte.join('') + '</g>';
    const errori = [r.basse && `${r.basse} sotto il minimo`, r.alte && `${r.alte} sopra il massimo`, r.scollegate && `${r.scollegate} non collegat${r.scollegate === 1 ? 'a' : 'e'}`].filter(Boolean);
    const t = avviso ? ['warn', avviso] : !r.prese ? ['warn', 'Aggiungi almeno una presa.'] : errori.length ? ['err', `Prese: ${r.prese}. ${errori.join(', ')}.`] : ['ok', `Tutte le ${r.prese} prese sono nei limiti.`];
    const html = [t, ...(avviso ? [] : r.centrali.map(x => ['warn', x]))].map(x => `<div class="avviso avviso-${x[0]}"><p>${esc(x[1])}</p></div>`).join('');
    if ($('#cad-ris').innerHTML !== html) $('#cad-ris').innerHTML = html;
  }
  function scheda() {
    const c = $('#cad-scheda'), n = sel?.n && perId(sel.n), f = sel?.f && s.fili.find(x => x.id === sel.f);
    if (n) {
      const cambia = DERIVATORI[n.m] || PARTITORI[n.m];
      c.innerHTML = `<div class="scheda">${cambia ? `<div class="campo"><label for="cad-modello">Modello</label><select id="cad-modello">${opzioni(n.m)}</select></div><p class="sotto" style="flex:1 1 220px">${dati(n.m)}</p>` : `<p><b>${n.m === 'presa' ? 'Presa TV' : n.m === 'antenna' ? 'Antenna' : 'Centrale'}</b></p>`}
        ${s.fili.some(x => x.b === n.id) ? '<button type="button" class="btn" id="cad-stacca">Scollega ingresso</button>' : ''}
        ${n.m !== 'antenna' && n.m !== 'centrale' ? '<button type="button" class="btn" id="cad-copia">Duplica</button>' : ''}
        <button type="button" class="btn" id="cad-elimina"><i class="ti ti-trash" aria-hidden="true"></i>Elimina</button></div>`;
    } else if (f) {
      c.innerHTML = `<div class="scheda"><div class="campo"><label for="cad-metri">Metri di cavo</label><input id="cad-metri" type="text" inputmode="decimal" value="${esc(String(f.m))}"></div>
        <button type="button" class="btn" id="cad-elimina"><i class="ti ti-trash" aria-hidden="true"></i>Elimina cavo</button></div>`;
    } else c.innerHTML = '<p class="sotto">Tocca un componente o un cavo per modificarlo.</p>';
  }
  const tutto = () => { disegna(); scheda(); salva(); };

  const locale = e => { const b = svg.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
  const mondo = p => ({ x: (p.x - v.x) / v.k, y: (p.y - v.y) / v.k });
  function zoom(f, p) {
    const k = Math.min(2.5, Math.max(.2, v.k * f)); v.x = p.x - (p.x - v.x) * k / v.k; v.y = p.y - (p.y - v.y) * k / v.k; v.k = k;
  }
  function adatta(minimo = .2) {
    const q = svg.getBoundingClientRect(), b = { width: q.width, height: q.height - 62 }; if (!b.width || !s.nodi.length) return; // 62: fascia dei pulsanti zoom
    const x0 = Math.min(...s.nodi.map(n => n.x - larghezza(n) / 2)) - 50, x1 = Math.max(...s.nodi.map(n => n.x + larghezza(n) / 2)) + 50;
    const y0 = Math.min(...s.nodi.map(n => n.y)) - 20, y1 = Math.max(...s.nodi.map(n => n.y + altezza(n))) + 30;
    v.k = Math.max(minimo, Math.min(1.4, b.width / (x1 - x0), b.height / (y1 - y0)));
    v.x = (b.width - (x1 - x0) * v.k) / 2 - x0 * v.k; v.y = Math.max(0, (b.height - (y1 - y0) * v.k) / 2) - y0 * v.k;
  }
  const bersaglio = e => {
    const t = document.elementFromPoint(e.clientX, e.clientY); if (!t || !svg.contains(t)) return {};
    return { porta: t.closest('[data-porta]'), nodo: t.closest('[data-n]'), filo: t.closest('[data-f]') };
  };
  function prova(a, p, b) {
    const prima = JSON.stringify(s); avviso = collega(s, a, p, b);
    if (!avviso) { ricorda(prima); sel = { n: b }; }
    uscita = null;
  }

  svg.addEventListener('contextmenu', e => e.preventDefault());
  svg.addEventListener('pointerdown', e => {
    e.preventDefault(); try { svg.setPointerCapture(e.pointerId); } catch {}
    const p = locale(e); dita.set(e.pointerId, p);
    if (dita.size === 2) { const [a, b] = [...dita.values()]; gesto = { tipo: 'pizzico', dist: Math.hypot(a.x - b.x, a.y - b.y) }; return; }
    const h = bersaglio(e);
    if (h.porta) gesto = { tipo: 'cavo', n: Number(h.porta.dataset.di), p: Number(h.porta.dataset.porta), da: p };
    else if (h.nodo) { const n = perId(Number(h.nodo.dataset.n)); gesto = { tipo: 'nodo', n: n.id, da: p, x: n.x, y: n.y, copia: JSON.stringify(s) }; }
    else gesto = { tipo: 'vista', da: p, x: v.x, y: v.y, f: h.filo ? Number(h.filo.dataset.f) : null };
  });
  svg.addEventListener('pointermove', e => {
    if (!dita.has(e.pointerId) || !gesto) return;
    const p = locale(e); dita.set(e.pointerId, p);
    if (gesto.tipo === 'pizzico') {
      if (dita.size < 2) return;
      const [a, b] = [...dita.values()], dist = Math.hypot(a.x - b.x, a.y - b.y);
      zoom(dist / (gesto.dist || dist), { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }); gesto.dist = dist; return disegna();
    }
    const dx = p.x - gesto.da.x, dy = p.y - gesto.da.y;
    if (!gesto.mosso && Math.hypot(dx, dy) < 6) return;
    gesto.mosso = true; avviso = '';
    if (gesto.tipo === 'nodo') { const n = perId(gesto.n); n.x = Math.round((gesto.x + dx / v.k) / 10) * 10; n.y = Math.round((gesto.y + dy / v.k) / 10) * 10; }
    else if (gesto.tipo === 'vista') { v.x = gesto.x + dx; v.y = gesto.y + dy; }
    else gesto.punto = mondo(p);
    disegna();
  });
  const fine = e => {
    if (!dita.delete(e.pointerId) || !gesto) return;
    const g = gesto;
    if (g.tipo === 'pizzico') { if (!dita.size) gesto = null; return; }
    gesto = null;
    if (e.type === 'pointercancel') return tutto();
    avviso = '';
    if (g.tipo === 'cavo') {
      if (g.mosso) { const h = bersaglio(e); if (h.nodo) prova(g.n, g.p, Number(h.nodo.dataset.n)); else uscita = null; }
      else { uscita = uscita?.n === g.n && uscita.p === g.p ? null : { n: g.n, p: g.p }; sel = null; }
    } else if (g.tipo === 'nodo') {
      if (g.mosso) { ricorda(g.copia); sel = { n: g.n }; }
      else if (uscita && uscita.n !== g.n) prova(uscita.n, uscita.p, g.n);
      else sel = { n: g.n };
    } else if (!g.mosso) { sel = g.f ? { f: g.f } : null; uscita = null; }
    tutto();
  };
  svg.addEventListener('pointerup', fine);
  svg.addEventListener('pointercancel', fine);
  svg.addEventListener('wheel', e => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, locale(e)); disegna(); }, { passive: false });

  el.firstElementChild.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    avviso = '';
    if (b.dataset.z !== undefined) {
      const r = svg.getBoundingClientRect(), z = Number(b.dataset.z);
      if (z) zoom(z > 0 ? 1.3 : 1 / 1.3, { x: r.width / 2, y: r.height / 2 }); else adatta();
      return disegna();
    }
    const n = sel?.n && perId(sel.n);
    if (b.id === 'cad-annulla') {
      if (!storia.length) return;
      s = JSON.parse(storia.pop()); sel = uscita = null;
      DATI.forEach(([k]) => $('#cad-' + k).value = s[k]);
      return tutto();
    }
    ricorda();
    if (b.id === 'cad-importa' || b.id === 'cad-esempio') {
      let q = PREDEFINITI();
      try { const x = JSON.parse(localStorage.getItem('fusaro-calcolo-tv2-' + (profilo?.id || 'anteprima')) || 'null'); if (x?.piani) q = { ...q, ...x }; } catch {}
      s = b.id === 'cad-esempio' ? esempio() : daSchema(q); sel = uscita = null;
      DATI.forEach(([k]) => $('#cad-' + k).value = s[k]);
      adatta(); return tutto();
    }
    if (b.id === 'cad-elimina') {
      if (sel.f) s.fili = s.fili.filter(f => f.id !== sel.f);
      else { s.nodi = s.nodi.filter(x => x.id !== sel.n); s.fili = s.fili.filter(f => f.a !== sel.n && f.b !== sel.n); }
      sel = null;
    } else if (b.id === 'cad-stacca') s.fili = s.fili.filter(f => f.b !== n.id);
    else if (b.id === 'cad-copia') sel = { n: nodo(s, n.m, n.x + 40, n.y + 60).id };
    else return;
    tutto();
  });
  el.firstElementChild.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'cad-nuovo' && t.value) {
      ricorda();
      const r = svg.getBoundingClientRect(), c = mondo({ x: r.width / 2, y: r.height / 2 });
      let x = Math.round(c.x / 10) * 10, y = Math.round(c.y / 10) * 10;
      while (s.nodi.some(n => Math.abs(n.x - x) < 50 && Math.abs(n.y - y) < 50)) x += 60;
      sel = { n: nodo(s, t.value, x, y).id }; t.value = ''; avviso = ''; tutto();
    } else if (t.id === 'cad-modello') {
      ricorda(); const n = perId(sel.n), vecchio = { ...n }; n.m = t.value;
      // il passante resta passante; i cavi su porte che non esistono più vengono tolti
      s.fili = s.fili.filter(f => {
        if (f.a !== n.id) return true;
        if (DERIVATORI[vecchio.m] && f.p === uscite(vecchio)) { f.p = uscite(n); return !!DERIVATORI[n.m]; }
        return f.p < uscite(n);
      });
      tutto();
    }
  });
  let prima = null;
  el.firstElementChild.addEventListener('focusin', e => { if (e.target.matches('input')) prima = JSON.stringify(s); });
  el.firstElementChild.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.k) s[t.dataset.k] = t.value;
    else if (t.id === 'cad-metri') s.fili.find(f => f.id === sel.f).m = t.value;
    else return;
    if (prima) { ricorda(prima); prima = null; }
    disegna(); salva();
  });
  adatta(); tutto();
  new ResizeObserver(() => { if (svg.isConnected && svg.clientWidth) disegna(); }).observe(svg);
}
