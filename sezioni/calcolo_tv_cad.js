// Calcolo impianto TV: componenti trascinabili, collegamenti con metri di cavo, livelli calcolati.
// La bozza resta su questo dispositivo; con Salva va nell'archivio centrale.
import { DERIVATORI, PARTITORI, opzioni, dati } from './calcolo_tv_componenti.js';
import { archivio } from './calcolo_tv_archivio.js';

// condominio di esempio (o gli ultimi dati della vecchia vista a piani)
const PREDEFINITI = () => ({
  segnale: 70, uscita: 98, cavo: 19, presa: 1, min: 55, max: 65, mux: 8,
  antenna: 10, dc: 5, dp: 5, da: 10, dpr: 15, scala: '',
  piani: [ // dall'alto verso il basso
    { tipo: 'DE6-20', app: 6, der: 'DE4-12', prese: 4 },
    { tipo: 'DE6-16', app: 6, der: 'DE4-12', prese: 4 },
    { tipo: 'PA6', app: 6, der: 'DE4-12', prese: 4 },
  ],
});


const num = v => { const s = String(v ?? '').trim().replace(',', '.'); return s === '' ? NaN : Number(s); };
const fmt = v => Number.isFinite(v) ? v.toLocaleString('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '–';
const DATI = [['segnale', 'Segnale antenna (dBµV)'], ['uscita', 'Uscita centrale (dBµV)'], ['cavo', 'Cavo: dB ogni 100 m'],
  ['presa', 'Perdita presa (dB)'], ['min', 'Minimo alla presa (dBµV)'], ['max', 'Massimo alla presa (dBµV)'], ['mux', 'Numero di mux']];
const CENTRALE = { uscitaMax: 120, guadagnoMax: 35, guadagnoMin: 15 }; // MBJ3r345U T2
// ELIKA 700 C (213229): 17 dBi, 470-694 MHz. Livello su 75 ohm = campo + guadagno - 20 log10(MHz) + 31,5; uso 694 MHz, il caso peggiore.
const ANTENNA = { nome: 'ELIKA 700 C', guadagno: 17, mhz: 694 };
// Guida CEI 100-7 (valori dal progetto CEI C.1313, 2022, base dell'edizione 2023):
// presa d'utente 45-74 dBµV in DVB-T (64QAM 2/3) e 46-74 in DVB-T2 (256QAM 3/4): uso 46-74, che vale per entrambi.
// Campo minimo all'antenna in banda V 48 dBµV/m, più 6 dB per gli impianti centralizzati con amplificatore.
const CEI = { min: '46', max: '74', campo: '54' };
const daCampo = e => Math.round((e + ANTENNA.guadagno - 20 * Math.log10(ANTENNA.mhz) + 31.5) * 10) / 10;
const R = 14; // raggio della presa

const uscite = n => n.m === 'antenna' || n.m === 'centrale' ? 1 : n.m === 'presa' ? 0 : DERIVATORI[n.m] ? DERIVATORI[n.m][2] : PARTITORI[n.m][1];
const larghezza = n => n.m === 'presa' ? 2 * R : n.m === 'antenna' ? 120 : n.m === 'centrale' ? 130 : DERIVATORI[n.m] ? 90 : Math.max(90, uscite(n) * 34);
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
  const segnaleBasso = ing => {
    const u = uMin <= uMax ? Math.min(d.uscita, uMin) : d.uscita, serve = Math.ceil((u - CENTRALE.guadagnoMax) * 10 - 1e-6) / 10;   // all'ingresso della centrale
    if (serve <= ing + 1e-6) return `Uscita più alta di quanto la centrale può dare (${fmt(ing + CENTRALE.guadagnoMax)} dBµV): abbassala, bastano ${fmt(u)} dBµV.`;
    const campo = Math.ceil((serve + d.segnale - ing - daCampo(0)) * 10 - 1e-6) / 10;
    return `Segnale d’antenna insufficiente: con ${fmt(ing)} dBµV in ingresso la centrale (${CENTRALE.guadagnoMax} dB) arriva a ${fmt(ing + CENTRALE.guadagnoMax)}, ma per le prese servono ${fmt(u)}. Occorrono almeno ${fmt(serve)} dBµV in ingresso, cioè circa ${fmt(campo)} dBµV/m di campo.`;
  };
  const uMin = collegate.length ? Math.ceil((d.uscita + Math.max(...collegate.map(p => d.min - p.v))) * 10 - 1e-6) / 10 : NaN;
  const uMax = collegate.length ? Math.floor((d.uscita + Math.min(...collegate.map(p => d.max - p.v))) * 10 + 1e-6) / 10 : NaN;
  const centrali = s.nodi.filter(n => n.m === 'centrale').map(n => {
    const guadagno = d.uscita - ingressi[n.id];
    return !Number.isFinite(ingressi[n.id]) ? 'Collega l’antenna alla centrale.'
      : d.uscita > CENTRALE.uscitaMax - (d.mux > 2 ? 7.5 * Math.log10(d.mux - 1) : 0) ? 'Uscita troppo alta per la centrale.'
      : guadagno > CENTRALE.guadagnoMax ? segnaleBasso(ingressi[n.id])
      : guadagno < CENTRALE.guadagnoMin ? `Segnale forte: serve un attenuatore da ${fmt(CENTRALE.guadagnoMin - guadagno)} dB.` : '';
  }).filter(Boolean);
  // uscita della centrale che porta tutte le prese nei limiti
  if (collegate.some(p => p.v < d.min - 1e-6 || p.v > d.max + 1e-6)) centrali.unshift(uMin <= uMax ? `Per avere tutte le prese nei limiti imposta l’uscita della centrale tra ${fmt(uMin)} e ${fmt(uMax)} dBµV.` : 'I livelli delle prese sono troppo diversi tra loro: cambia i derivatori.');
  return { d, liv, fili, ingressi, centrali, uscitaMin: uMin, prese: prese.length, scollegate: prese.length - collegate.length,
    basse: collegate.filter(p => p.v < d.min - 1e-6).length, alte: collegate.filter(p => p.v > d.max + 1e-6).length, collegate: collegate.length };
}

// Numeri: prese 1, 2, 3… e sigle D1/S1 di derivatori e partitori, seguendo i cavi dalla centrale
export function numera(s) {
  const nomi = {}, visti = new Set(); let p = 0, d = 0, k = 0;
  const vai = n => {
    if (!n || visti.has(n.id)) return; visti.add(n.id);
    nomi[n.id] = n.m === 'presa' ? String(++p) : n.m === 'antenna' ? ANTENNA.nome : n.m === 'centrale' ? 'Centrale' : (DERIVATORI[n.m] ? 'D' + ++d : 'S' + ++k) + ' · ' + n.m;
    s.fili.filter(f => f.a === n.id).sort((a, b) => a.p - b.p).forEach(f => vai(s.nodi.find(x => x.id === f.b)));
  };
  ['antenna', 'centrale'].forEach(m => s.nodi.filter(n => n.m === m).forEach(vai));
  s.nodi.forEach(vai);
  return nomi;
}
export function datiReport(s) {
  const r = calcolaDisegno(s), nomi = numera(s), d = r.d, perId = id => s.nodi.find(n => n.id === id);
  const metriDa = id => { let m = 0; for (let x = id, i = 0; i < 999; i++) { const f = s.fili.find(y => y.b === x), a = f && perId(f.a); if (!a) return m; m += num(f.m); if (a.m === 'centrale') return m; x = f.a; } };
  const prese = s.nodi.filter(n => n.m === 'presa').sort((a, b) => nomi[a.id] - nomi[b.id]).map(n => {
    const f = s.fili.find(x => x.b === n.id), l = r.liv[n.id];
    return Number.isFinite(l) ? [nomi[n.id], nomi[f.a], metriDa(n.id), d.uscita - l, l, l < d.min - 1e-6 ? 'BASSO' : l > d.max + 1e-6 ? 'ALTO' : 'OK'] : [nomi[n.id], f ? nomi[f.a] : '–', '', '', '', 'Scollegata'];
  });
  const come = n => n.m === 'presa' ? 'Presa ' + nomi[n.id] : nomi[n.id];
  const cavi = s.fili.filter(f => perId(f.a) && perId(f.b)).map(f => [come(perId(f.a)), come(perId(f.b)), num(f.m), num(f.m) * d.cavo / 100]);
  const conta = {}; s.nodi.forEach(n => conta[n.m] = (conta[n.m] || 0) + 1);
  const ordine = [...Object.keys(PARTITORI), ...Object.keys(DERIVATORI)].filter(m => conta[m]);
  const libere = s.nodi.filter(n => DERIVATORI[n.m] || PARTITORI[n.m]).reduce((t, n) => t + porte(n).filter(p => !s.fili.some(f => f.a === n.id && f.p === p)).length, 0);
  const distinta = [conta.antenna && ['Antenna UHF Fracarro', 'ELIKA 700 C', conta.antenna, 'n.'], conta.centrale && ['Centrale di testa Fracarro', 'MBJ3r345U T2', conta.centrale, 'n.'],
    ...ordine.map(m => [PARTITORI[m] ? `Partitore Fracarro ${PARTITORI[m][1]} vie` : `Derivatore Fracarro ${DERIVATORI[m][2]} ${DERIVATORI[m][2] === 1 ? 'via' : 'vie'}`, m, conta[m], 'n.']),
    conta.presa && ['Presa TV', '', conta.presa, 'n.'], libere && ['Chiusura 75 ohm', '', libere, 'n.'],
    ['Cavo coassiale 75 ohm (senza sfridi)', '', Math.round(cavi.reduce((t, c) => t + (c[2] || 0), 0) * 10) / 10, 'm']].filter(Boolean);
  const err = [r.basse && `${r.basse} sotto il minimo`, r.alte && `${r.alte} sopra il massimo`, r.scollegate && `${r.scollegate} non collegat${r.scollegate === 1 ? 'a' : 'e'}`].filter(Boolean);
  return { prese, cavi, distinta, esito: [err.length ? `Prese: ${r.prese}. ${err.join(', ')}.` : `Tutte le ${r.prese} prese sono nei limiti.`, ...r.centrali],
    dati: [...(Number.isFinite(num(s.campo)) ? [['Campo TV in zona (dBµV/m)', String(s.campo).replace('.', ',')]] : []), ...DATI.map(([k, l]) => [l, String(s[k]).replace('.', ',')])] };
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

const vuoto = () => ({ campo: CEI.campo, segnale: String(daCampo(num(CEI.campo))).replace('.', ','), uscita: '88,8', cavo: 19, presa: 1, min: CEI.min, max: CEI.max, mux: 8, prossimo: 1, nodi: [], fili: [] });
const nodo = (s, m, x, y) => { const n = { id: s.prossimo++, m, x, y }; s.nodi.push(n); return n; };
const unisci = (s, a, p, b, m) => { if (!collega(s, a.id, p, b.id)) s.fili.at(-1).m = m; };
const presaA = (s, n, p, metri, dist = 50) => { const q = porta(n, p); const pr = nodo(s, 'presa', q.x + q.lato * dist, q.y - R); unisci(s, n, p, pr, metri); };
export function esempio() {
  const s = vuoto(), a = nodo(s, 'antenna', 300, 0), c = nodo(s, 'centrale', 300, 80), pa = nodo(s, 'PA2', 300, 170);
  unisci(s, a, 0, c, 0); unisci(s, c, 0, pa, 10);
  const sx = nodo(s, 'DE2-10', 150, 270); unisci(s, pa, 0, sx, 120); presaA(s, sx, 0, 15);
  let prima = pa, p = 1;
  [['DE2-22', 270, 5, 1], ['DE4-18', 360, 10, 4], ['DE4-18', 480, 20, 4], ['DE4-18', 600, 20, 4], ['DE2-10', 720, 40, 2]].forEach(([m, y, metri, prese]) => {
    const n = nodo(s, m, 430, y); unisci(s, prima, p, n, metri);
    for (let i = 0; i < prese; i++) presaA(s, n, i, 15);
    prima = n; p = uscite(n);
  });
  return s;
}
// Limiti e segnale della guida; uscita della centrale = la più bassa che tiene tutte le prese sopra il minimo
function valoriCei(s) {
  s.min = CEI.min; s.max = CEI.max; s.campo = CEI.campo; s.segnale = String(daCampo(num(CEI.campo))).replace('.', ',');
  const u = calcolaDisegno(s).uscitaMin;
  if (Number.isFinite(u)) s.uscita = String(u).replace('.', ',');
  return s;
}
const base = () => { const s = vuoto(), a = nodo(s, 'antenna', 200, 0), c = nodo(s, 'centrale', 200, 80); unisci(s, a, 0, c, 5); return s; };
// Ridisegna l'impianto a piani come componenti liberi
export function daSchema(q) {
  const s = vuoto(); ['cavo', 'presa', 'mux'].forEach(k => s[k] = q[k]);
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
  return valoriCei(s);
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
.cad-metri{position:absolute;z-index:3;display:flex;align-items:center;gap:4px;padding:6px;background:var(--card);border:1px solid var(--line-2);border-radius:var(--radius-s);box-shadow:0 6px 20px rgba(0,0,0,.25)}
.cad-metri .btn{width:var(--tap);min-height:var(--tap);padding:0;justify-content:center;font-size:20px}
.cad .cad-metri input{width:76px;text-align:center;font-weight:600;padding:0 4px}
.cad-metri span{padding:0 6px 0 2px;color:var(--text-2)}
.cad .eti{fill:var(--card);stroke:var(--line-2);stroke-width:1;cursor:pointer}
.cad .eti.sel{stroke:var(--accent,#a0521b);stroke-width:2.5}
.cad .riquadro{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:12px var(--gap)}
.cad .riquadro .campo{margin:0;justify-content:flex-start}
.cad-lav{display:flex;align-items:center;gap:8px;min-height:var(--tap);padding:6px 6px 6px 12px;border:1px solid var(--line-2);border-radius:var(--radius-s);background:var(--card)}
.cad-lav div{flex:1;min-width:0} .cad-lav b,.cad-lav small{display:block;overflow-wrap:anywhere} .cad-lav small{color:var(--text-2)}
.cad .voci{display:flex;flex-direction:column;gap:6px;margin-top:6px;max-height:300px;overflow:auto}
.cad .voci .riga b,.cad .voci .riga small{white-space:normal;overflow-wrap:anywhere}
.cad .azioni{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.cad .azioni .btn,.cad .azioni select{flex:1 1 130px;width:auto;min-height:var(--tap);justify-content:center}
.cad .stato{margin-top:8px;font-size:14px;color:var(--text-2)}
.cad-voce{display:flex;gap:6px} .cad-voce .riga{flex:1;min-width:0} .cad-voce>.btn{flex:none;min-height:56px}
.cad .avviso{margin:0} .cad .avviso+.avviso{margin-top:8px} .cad p{margin:0}`;

const nuovoDoc = () => ({ id: 'tv_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), nome: '', lavoro: null });

export async function monta(el, ctx) {
  const { esc, profilo } = ctx, A = archivio(ctx.sb);
  const K = 'fusaro-calcolo-tv-cad-' + (profilo?.id || 'anteprima');
  const valido = x => x?.nodi?.length >= 0 && x.fili && x.nodi.every(n => ['antenna', 'centrale', 'presa'].includes(n.m) || DERIVATORI[n.m] || PARTITORI[n.m]);
  let s = esempio(), pulita = '';   // pulita = contenuto dell'ultima versione salvata nell'archivio
  try { const x = JSON.parse(localStorage.getItem(K) || 'null'); if (valido(x) && x.nodi.length) s = { ...s, ...x }; pulita = localStorage.getItem(K + '-salvato') || ''; } catch {}
  s.doc ||= nuovoDoc();
  if (!document.getElementById('tv-css-cad')) {
    const st = document.createElement('style'); st.id = 'tv-css-cad'; st.textContent = CSS; document.head.appendChild(st);
  }
  const spento = ctx.solaLettura ? ' disabled title="Hai la sola lettura"' : '';
  el.innerHTML = `<div class="cad">
    <section class="card"><div class="riquadro">
        <div class="campo"><label for="cad-nome">Nome del disegno</label><input id="cad-nome" type="text" maxlength="120" placeholder="es. Scala A"></div>
        <div class="campo"><label for="cad-lavoro">Lavoro</label><div id="cad-lavoro-box"></div></div></div>
      <div class="azioni">
        <button type="button" class="btn btn-pri" id="cad-salva"${spento}>Salva</button>
        <button type="button" class="btn" id="cad-apri" aria-expanded="false">Apri…</button>
        <select id="cad-crea" aria-label="Nuovo disegno"><option value="">Nuovo…</option><option value="vuoto">Vuoto (antenna e centrale)</option><option value="montante">Esempio: due montanti con PA2</option><option value="piani">Esempio: condominio a piani</option></select>
        <select id="cad-esporta" aria-label="Esporta"><option value="">Esporta…</option><option value="a4">Schema da stampare, A4</option><option value="a3">Schema da stampare, A3</option><option value="pdf">PDF con dati e distinta</option><option value="docx">Word</option><option value="xlsx">Excel</option></select>
      </div>
      <p class="stato" id="cad-stato" aria-live="polite"></p><div id="cad-elenco" hidden></div></section>
    <p class="sotto">Trascina i componenti. Tocca i metri per cambiarli. Per collegare: tocca un pallino di uscita, poi il componente da alimentare.</p>
    <div class="cad-barra">
      <select id="cad-nuovo" aria-label="Aggiungi componente"><option value="">+ Aggiungi…</option><option value="presa">Presa TV</option>${opzioni('', 'tutti', true)}<option value="antenna">Antenna</option><option value="centrale">Centrale</option></select>
      <button type="button" class="btn" id="cad-annulla">Annulla</button>
    </div>
    <div class="cad-tela"><svg id="cad-svg" role="application" aria-label="Disegno dell’impianto"></svg>
      <div class="cad-metri" id="cad-pop" hidden><button type="button" class="btn" data-m="-1" aria-label="Un metro in meno">−</button><input id="cad-metri" type="text" inputmode="decimal" aria-label="Metri di cavo"><span>m</span><button type="button" class="btn" data-m="1" aria-label="Un metro in più">+</button></div>
      <div class="cad-zoom"><button type="button" class="btn" data-z="-1" aria-label="Riduci">−</button><button type="button" class="btn" data-z="0">Adatta</button><button type="button" class="btn" data-z="1" aria-label="Ingrandisci">+</button></div></div>
    <section class="card" id="cad-scheda"></section>
    <div id="cad-ris" aria-live="polite"></div>
    <section class="card"><p class="sotto" style="margin-bottom:8px">Guida CEI 100-7: alla presa 45–74 dBµV in DVB-T e 46–74 in DVB-T2. Campo minimo all’antenna 54 dBµV/m (48 in banda V, più 6 dB per impianto centralizzato). Segnale calcolato con ELIKA 700 C, 17 dBi, ben puntata, a 694 MHz.</p><button type="button" class="btn" id="cad-cei" style="margin-bottom:12px">Applica i valori CEI 100-7</button><div class="campi"><div class="campo"><label for="cad-campo">Campo TV in zona (dBµV/m)</label><input id="cad-campo" type="text" inputmode="decimal" placeholder="facoltativo"></div>${DATI.map(([k, l]) => `<div class="campo"><label for="cad-${k}">${l}</label><input id="cad-${k}" data-k="${k}" type="text" inputmode="decimal" value="${esc(String(s[k]))}"></div>`).join('')}</div></section>
  </div>`;
  const $ = q => el.querySelector(q), svg = $('#cad-svg');
  let v = { x: 0, y: 0, k: 1 }, sel = null, uscita = null, gesto = null, avviso = '';
  const dita = new Map(), storia = [];
  const senzaVersione = () => JSON.stringify({ ...s, doc: { ...s.doc, agg: undefined } });
  const salva = () => { try { localStorage.setItem(K, JSON.stringify(s)); } catch {} statoSalva(); };
  let messaggio = '';
  function statoSalva() {
    const x = $('#cad-stato'); if (!x) return;
    x.textContent = messaggio || (pulita && pulita === senzaVersione() ? 'Salvato nell’archivio.' : s.doc.agg ? 'Modifiche non ancora salvate nell’archivio.' : 'Bozza su questo dispositivo: premi Salva per metterla nell’archivio.');
  }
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
  const etichetta = (a, b, f) => { const w = String(f.m).length * 6.5 + 18; return b.fianco && Math.abs(a.y - b.y) < 60 && (b.x - a.x) * a.lato > 0 ? { x: (a.x + b.x) / 2, y: b.y - 9, w } : { x: b.x + w / 2 + 5, y: b.y - 13, w }; };
  let etichette = [];
  function contenuto(r, stampa) {
    const o = [], scritte = [], nomi = numera(s); etichette = [];
    for (const f of s.fili) {
      const A = perId(f.a), B = perId(f.b); if (!A || !B) continue;
      const a = porta(A, f.p), b = arrivo(a, B), d = percorso(a, b), e = etichetta(a, b, f), su = !stampa && sel?.f === f.id ? ' sel' : '';
      o.push(`<path class="filo${su}" d="${d}"/>${stampa ? '' : `<path class="presa-filo" data-f="${f.id}" d="${d}"/>`}`);
      etichette.push({ f: f.id, ...e });
      scritte.push(`<rect class="eti${su}" data-f="${f.id}" x="${e.x - e.w / 2}" y="${e.y - 8}" width="${e.w}" height="15" rx="5"/><text class="lieve" x="${e.x}" y="${e.y + 3.5}" text-anchor="middle">${esc(String(f.m))} m</text>`);
    }
    if (!stampa && gesto?.tipo === 'cavo' && gesto.punto) o.push(`<path class="filo sel" d="${percorso(porta(perId(gesto.n), gesto.p), gesto.punto)}"/>`);
    for (const n of s.nodi) {
      const w = larghezza(n), x = n.x - w / 2, l = r.liv[n.id];
      o.push(`<g class="nodo${!stampa && sel?.n === n.id ? ' sel' : ''}" data-n="${n.id}">`);
      if (n.m === 'presa') {
        const cavo = s.fili.find(f => f.b === n.id), lato = cavo && perId(cavo.a) ? porta(perId(cavo.a), cavo.p).lato : 0;
        o.push(`<circle class="corpo" cx="${n.x}" cy="${n.y + R}" r="${R}"/><text x="${n.x}" y="${n.y + R + 4}" text-anchor="middle">${nomi[n.id]}</text>`);
        o.push(`<text class="alone ${!Number.isFinite(l) ? 'lieve' : l < r.d.min - 1e-6 || l > r.d.max + 1e-6 ? 'no' : 'ok'}" x="${n.x + (lato || 0) * (R + 5)}" y="${n.y + (lato ? R + 4 : 2 * R + 13)}" text-anchor="${lato ? lato > 0 ? 'start' : 'end' : 'middle'}">${fmt(l)}</text>`);
      } else {
        o.push(`<rect x="${x}" y="${n.y}" width="${w}" height="${altezza(n)}" rx="6"/>`);
        const sotto = n.m === 'antenna' ? `${ANTENNA.guadagno} dBi · ${fmt(r.d.segnale)} dBµV` : n.m === 'centrale' ? `${Number.isFinite(r.ingressi[n.id]) ? fmt(r.ingressi[n.id]) : '?'} → ${fmt(r.d.uscita)}` : Number.isFinite(l) ? `${fmt(l)} dBµV` : 'scollegato';
        o.push(`<text x="${n.x}" y="${n.y + altezza(n) / 2 - 3}" text-anchor="middle">${nomi[n.id]}</text><text class="lieve" x="${n.x}" y="${n.y + altezza(n) / 2 + 11}" text-anchor="middle">${sotto}</text>`);
      }
      o.push('</g>');
      for (const p of porte(n)) {
        const q = porta(n, p), usata = s.fili.some(f => f.a === n.id && f.p === p);
        const acceso = !stampa && uscita?.n === n.id && uscita.p === p;
        o.push(`<circle class="porta${usata || acceso ? ' on' : ''}" cx="${q.x}" cy="${q.y}" r="${stampa ? 3 : acceso ? 8 : 5}"/>`);
        if (!usata && (DERIVATORI[n.m] || PARTITORI[n.m])) o.push(`<text class="lieve alone" x="${q.x + (q.lato || 0) * 8}" y="${q.y + (q.lato ? 4 : 17)}" text-anchor="${q.lato ? q.lato > 0 ? 'start' : 'end' : 'middle'}">75Ω</text>`);
        if (!stampa) o.push(`<circle class="tocco" data-porta="${p}" data-di="${n.id}" cx="${q.x}" cy="${q.y}" r="${Math.min(17, Math.max(12, 16 / v.k))}"/>`);
      }
    }
    return o.join('') + scritte.join('');
  }
  const limiti = () => ({ x0: Math.min(...s.nodi.map(n => n.x - larghezza(n) / 2)) - 50, x1: Math.max(...s.nodi.map(n => n.x + larghezza(n) / 2)) + 50,
    y0: Math.min(...s.nodi.map(n => n.y)) - 20, y1: Math.max(...s.nodi.map(n => n.y + altezza(n))) + 30 });
  // disegno in bianco e nero per i documenti, con colori fissi (non dipende dal tema)
  function svgStampa() {
    const b = limiti(), w = b.x1 - b.x0, h = b.y1 - b.y0;
    const st = 'text{font:600 11px Arial,Helvetica,sans-serif;fill:#162027}.lieve{fill:#46525a;font-weight:400}.ok{fill:#1e7d46}.no{fill:#b0352a}.alone{stroke:#fff;stroke-width:4px;paint-order:stroke}.nodo rect,.corpo{fill:#fff;stroke:#162027;stroke-width:1.5}.filo{fill:none;stroke:#162027;stroke-width:1.5}.porta{fill:#fff;stroke:#162027}.on{fill:#162027}.eti{fill:#fff}';
    return { w, h, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${b.x0} ${b.y0} ${w} ${h}" width="${w}" height="${h}"><style>${st}</style>${contenuto(calcolaDisegno(s), true)}</svg>` };
  }
  // riquadro dei metri, sopra il cavo scelto
  function popMetri(apri) {
    const pop = $('#cad-pop'), e = sel?.f && !gesto?.mosso && etichette.find(x => x.f === sel.f);
    pop.hidden = !e; if (!e) return;
    const f = s.fili.find(x => x.id === sel.f), i = $('#cad-metri');
    if (document.activeElement !== i || apri) i.value = String(f.m);
    const W = svg.clientWidth, H = svg.clientHeight, w = pop.offsetWidth, h = pop.offsetHeight, x = v.x + e.x * v.k, y = v.y + e.y * v.k;
    pop.style.left = Math.max(6, Math.min(W - w - 6, x - w / 2)) + 'px';
    pop.style.top = Math.max(6, Math.min(H - h - 6, y - h - 14 < 6 ? y + 16 : y - h - 14)) + 'px';
  }
  function disegna() {
    const r = calcolaDisegno(s), passo = 20 * v.k;
    svg.innerHTML = `<defs><pattern id="cad-griglia" width="${passo}" height="${passo}" x="${v.x}" y="${v.y}" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" style="fill:var(--line-2)"/></pattern></defs><rect data-fondo width="100%" height="100%" fill="url(#cad-griglia)"/><g transform="translate(${v.x} ${v.y}) scale(${v.k})">${contenuto(r)}</g>`;
    popMetri();
    const errori = [r.basse && `${r.basse} sotto il minimo`, r.alte && `${r.alte} sopra il massimo`, r.scollegate && `${r.scollegate} non collegat${r.scollegate === 1 ? 'a' : 'e'}`].filter(Boolean);
    const t = avviso ? ['warn', avviso] : !r.prese ? ['warn', 'Aggiungi almeno una presa.'] : errori.length ? ['err', `Prese: ${r.prese}. ${errori.join(', ')}.`] : ['ok', `Tutte le ${r.prese} prese sono nei limiti.`];
    const aZero = s.fili.filter(f => perId(f.b)?.m === 'presa' && !num(f.m)).length;
    const html = [t, ...(avviso ? [] : r.centrali.map(x => ['warn', x]))].map(x => `<div class="avviso avviso-${x[0]}"><p>${esc(x[1])}</p></div>`).join('')
      + (aZero ? `<div class="avviso avviso-warn"><p>${aZero === 1 ? 'Una presa ha' : aZero + ' prese hanno'} il cavo a 0 m.<br><button type="button" class="btn" id="cad-quindici" style="margin-top:8px">Metti 15 m</button></p></div>` : '');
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
      const nomi = numera(s), a = perId(f.a), b = perId(f.b), sorelle = b.m === 'presa' ? s.fili.filter(x => x.a === a.id && perId(x.b)?.m === 'presa').length : 0;
      c.innerHTML = `<div class="scheda"><p style="flex:1 1 220px"><b>Cavo ${esc(nomi[a.id])} – ${b.m === 'presa' ? 'presa ' : ''}${esc(nomi[b.id])}</b><br><span class="sotto">Cambia i metri nel riquadro sul disegno.</span></p>
        ${sorelle > 1 ? `<button type="button" class="btn" id="cad-uguali">Stessi metri alle ${sorelle} prese</button>` : ''}
        ${b.m === 'presa' ? '<button type="button" class="btn" id="cad-tutte">Stessi metri a tutte le prese</button>' : ''}
        <button type="button" class="btn" id="cad-elimina">Elimina cavo</button></div>`;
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
    const { x0, x1, y0, y1 } = limiti();
    v.k = Math.max(minimo, Math.min(1.4, b.width / (x1 - x0), b.height / (y1 - y0)));
    v.x = (b.width - (x1 - x0) * v.k) / 2 - x0 * v.k; v.y = Math.max(0, (b.height - (y1 - y0) * v.k) / 2) - y0 * v.k;
  }
  const bersaglio = e => {
    const t = document.elementFromPoint(e.clientX, e.clientY); if (!t || !svg.contains(t)) return {};
    if (t.closest('.eti')) return { filo: t };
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
    } else if (!g.mosso) {
      const m = mondo(g.da), vicina = g.f ? null : etichette.map(q => [q.f, Math.hypot(Math.max(0, Math.abs(q.x - m.x) - q.w / 2), q.y - m.y) * v.k]).sort((a, b) => a[1] - b[1])[0];
      const f = g.f || (vicina && vicina[1] < 20 ? vicina[0] : null);
      sel = f ? { f } : null; uscita = null;
    }
    tutto(); popMetri(true);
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
      const era = s.doc; s = JSON.parse(storia.pop()); sel = uscita = null; messaggio = '';
      if (s.doc.id === era.id) s.doc.agg = era.agg;
      campi(); return tutto();
    }
    if (b.id === 'cad-salva') return salvaArchivio();
    if (b.dataset.forza !== undefined) return salvaArchivio(true);
    if (b.id === 'cad-copia-doc') { ricorda(); s.doc = { ...nuovoDoc(), nome: (s.doc.nome || 'Disegno') + ' (copia)', lavoro: s.doc.lavoro }; campi(); return salvaArchivio(); }
    if (b.id === 'cad-apri') return elenco();
    if (b.dataset.apri) return apriDisegno(b.dataset.apri);
    if (b.dataset.via) return eliminaDisegno(b);
    if (b.dataset.lav !== undefined) { ricorda(); s.doc.lavoro = trovati[Number(b.dataset.lav)]; campi(); return salva(); }
    if (b.id === 'cad-lav-via') { ricorda(); s.doc.lavoro = null; campi(); salva(); return $('#cad-lavoro')?.focus(); }
    if (b.dataset.m) { const f = s.fili.find(x => x.id === sel?.f); if (!f) return; ricorda(); f.m = String(Math.max(0, Math.round(((num(f.m) || 0) + Number(b.dataset.m)) * 10) / 10)).replace('.', ','); $('#cad-metri').value = f.m; disegna(); return salva(); }
    if (b.id === 'cad-cei') { ricorda(); valoriCei(s); campi(); return tutto(); }
    if (b.id === 'cad-quindici') { ricorda(); s.fili.forEach(f => { if (perId(f.b)?.m === 'presa' && !num(f.m)) f.m = 15; }); return tutto(); }
    if (!['cad-uguali', 'cad-tutte', 'cad-elimina', 'cad-stacca', 'cad-copia'].includes(b.id)) return;
    ricorda();
    if (b.id === 'cad-uguali' || b.id === 'cad-tutte') { const f = s.fili.find(x => x.id === sel.f), ogni = b.id === 'cad-tutte'; s.fili.forEach(x => { if ((ogni || x.a === f.a) && perId(x.b)?.m === 'presa') x.m = f.m; }); return tutto(); }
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
    if (t.id === 'cad-crea' && t.value) {
      let q = PREDEFINITI();
      try { const x = JSON.parse(localStorage.getItem('fusaro-calcolo-tv2-' + (profilo?.id || 'anteprima')) || 'null'); if (x?.piani) q = { ...q, ...x }; } catch {}
      const tipo = t.value; t.value = ''; ricorda();
      s = tipo === 'montante' ? esempio() : tipo === 'piani' ? daSchema(q) : base(); s.doc = nuovoDoc();
      sel = uscita = null; pulita = ''; avviso = ''; messaggio = 'Nuovo disegno. Con Annulla torni a quello di prima.'; campi(); adatta(); tutto(); messaggio = '';
    } else if (t.id === 'cad-esporta' && t.value) { const f = t.value; t.value = ''; esportaDisegno(f); }
    else if (t.id === 'cad-nuovo' && t.value) {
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
    if (t.id === 'cad-lavoro') return cercaLavori(t.value);
    if (t.id === 'cad-cerca') return mostraElenco(t.value);
    if (t.id === 'cad-nome') s.doc.nome = t.value;
    else if (t.id === 'cad-campo') { s.campo = t.value; if (Number.isFinite(num(t.value))) $('#cad-segnale').value = s.segnale = String(daCampo(num(t.value))).replace('.', ','); }
    else if (t.dataset.k) { s[t.dataset.k] = t.value; if (t.dataset.k === 'segnale') $('#cad-campo').value = s.campo = ''; }
    else if (t.id === 'cad-metri' && s.fili.some(f => f.id === sel?.f)) s.fili.find(f => f.id === sel.f).m = t.value.trim() || '0';
    else return;
    if (prima) { ricorda(prima); prima = null; }
    disegna(); salva();
  });
  el.firstElementChild.addEventListener('keydown', e => {
    if (e.target.id === 'cad-metri' && ['Enter', 'Escape'].includes(e.key)) { e.preventDefault(); e.target.blur(); sel = null; tutto(); }
  });
  $('#cad-metri').addEventListener('focus', e => e.target.select());

  // ---- Nome, lavoro, archivio, esportazione ----
  let trovati = [], lavori = null, righe = [];
  function campi() {
    $('#cad-nome').value = s.doc.nome || ''; $('#cad-campo').value = s.campo ?? '';
    DATI.forEach(([k]) => $('#cad-' + k).value = s[k]);
    const l = s.doc.lavoro;
    $('#cad-lavoro-box').innerHTML = l ? `<div class="cad-lav"><div><b>${esc([l.job, l.descr].filter(Boolean).join(' · '))}</b>${l.cliente || l.indirizzo ? `<small>${esc([l.cliente, l.indirizzo].filter(Boolean).join(' · '))}</small>` : ''}</div><button type="button" class="btn" id="cad-lav-via">Cambia</button></div>`
      : '<input id="cad-lavoro" type="text" autocomplete="off" placeholder="Cerca numero, cantiere o cliente"><div class="voci" id="cad-lav-voci"></div>';
  }
  async function cercaLavori(testo) {
    const q = testo.trim().toLowerCase();
    lavori ||= A.lavori().catch(() => []);
    const tutti = await lavori, voci = $('#cad-lav-voci'); if (!voci || $('#cad-lavoro').value !== testo) return;
    trovati = q ? tutti.filter(l => q.split(/\s+/).every(p => [l.job, l.descr, l.cliente, l.indirizzo].join(' ').toLowerCase().includes(p))).slice(0, 8) : [];
    if (q && !trovati.some(l => l.job.toLowerCase() === q)) trovati.push({ job: testo.trim(), descr: '', cliente: '', indirizzo: '', libero: true });
    voci.innerHTML = trovati.map((l, i) => `<button type="button" class="riga" data-lav="${i}"><span class="riga-testo"><b>${l.libero ? `Usa «${esc(l.job)}» come numero di lavoro` : esc([l.job, l.descr].filter(Boolean).join(' · '))}</b>${l.cliente ? `<small>${esc(l.cliente)}</small>` : ''}</span></button>`).join('');
  }
  const pulisciLavoro = l => l ? { job: l.job, descr: l.descr || '', cliente: l.cliente || '', indirizzo: l.indirizzo || '' } : null;
  let occupato = false;
  async function salvaArchivio(forza) {
    if (occupato || ctx.solaLettura) return;
    if (!s.doc.nome.trim()) { if (s.doc.lavoro) { s.doc.nome = 'Impianto TV'; campi(); } else { messaggio = 'Scrivi un nome per il disegno, poi premi Salva.'; statoSalva(); messaggio = ''; return $('#cad-nome').focus(); } }
    occupato = true; messaggio = 'Salvataggio…'; statoSalva(); messaggio = '';
    const doc = s.doc;
    try {
      const v0 = await A.versione(doc.id);
      if (v0 && v0 !== doc.agg && !forza) {
        $('#cad-stato').innerHTML = 'Questo disegno è stato modificato da un altro dispositivo. <span class="azioni"><button type="button" class="btn" data-forza>Sovrascrivi</button><button type="button" class="btn" id="cad-copia-doc">Salva come copia</button></span>';
        return;
      }
      const { agg, ...d } = doc, dati = JSON.parse(JSON.stringify({ ...s, doc: { ...d, lavoro: pulisciLavoro(d.lavoro) } }));
      const firma = senzaVersione();
      await A.salva(doc.id, { ...dati, job: d.lavoro?.job || '', nome: d.nome, autore: profilo?.nome || '' });
      doc.agg = await A.versione(doc.id);
      pulita = firma; try { localStorage.setItem(K + '-salvato', pulita); } catch {}
      salva(); if (!$('#cad-elenco').hidden) { await carica(); }
    } catch (err) { $('#cad-stato').textContent = 'Non salvato: ' + err.message + '. La bozza resta su questo dispositivo.'; }
    finally { occupato = false; }
  }
  async function carica() { righe = (await A.elenco()).sort((a, b) => String(b.aggiornato).localeCompare(String(a.aggiornato))); mostraElenco($('#cad-cerca')?.value || ''); }
  async function elenco() {
    const x = $('#cad-elenco'), b = $('#cad-apri');
    x.hidden = !x.hidden; b.setAttribute('aria-expanded', !x.hidden); if (x.hidden) return;
    x.innerHTML = '<div class="campo" style="margin:12px 0 0"><label for="cad-cerca">Disegni salvati</label><input id="cad-cerca" type="text" autocomplete="off" placeholder="Cerca per nome, lavoro o cliente"></div><div class="voci" id="cad-voci"><p class="sotto">Caricamento…</p></div>';
    try { await carica(); } catch (err) { $('#cad-voci').textContent = 'Elenco non disponibile: ' + err.message; }
  }
  function mostraElenco(testo) {
    const q = testo.trim().toLowerCase(), v = righe.filter(r => { const d = r.dati?.doc || {}, l = d.lavoro || {}; return !q || [d.nome, l.job, l.descr, l.cliente].join(' ').toLowerCase().includes(q); });
    $('#cad-voci').innerHTML = v.map(r => { const d = r.dati.doc || {}, l = d.lavoro; return `<div class="cad-voce"><button type="button" class="riga" data-apri="${esc(r.id)}"><span class="riga-testo"><b>${esc(d.nome || 'Senza nome')}</b><small>${esc([l ? 'Lavoro ' + l.job : 'Senza lavoro', l?.cliente, new Date(r.aggiornato).toLocaleDateString('it-IT')].filter(Boolean).join(' · '))}</small></span></button>${ctx.solaLettura ? '' : `<button type="button" class="btn" data-via="${esc(r.id)}">Elimina</button>`}</div>`; }).join('') || `<p class="sotto">${righe.length ? 'Nessun disegno trovato.' : 'Nessun disegno salvato.'}</p>`;
  }
  function apriDisegno(id) {
    const r = righe.find(x => x.id === id); if (!r) return;
    if (!valido(r.dati)) { $('#cad-stato').textContent = 'Questo disegno usa componenti che non ci sono: ricarica la pagina.'; return; }
    const sospese = pulita !== senzaVersione(); ricorda();
    const { job, nome, autore, ...d } = JSON.parse(JSON.stringify(r.dati));
    s = { ...vuoto(), ...d }; s.doc = { ...s.doc, id: r.id }; pulita = senzaVersione(); s.doc.agg = r.aggiornato;
    try { localStorage.setItem(K + '-salvato', pulita); } catch {}
    sel = uscita = null; avviso = ''; elenco(); campi(); adatta();
    messaggio = sospese ? 'Aperto. Il disegno di prima non era salvato: con Annulla lo riprendi.' : ''; tutto(); messaggio = '';
  }
  async function eliminaDisegno(b) {
    if (!b.dataset.sicuro) { b.dataset.sicuro = '1'; b.textContent = 'Confermi?'; b.classList.add('btn-err'); setTimeout(() => { if (b.isConnected) { delete b.dataset.sicuro; b.textContent = 'Elimina'; b.classList.remove('btn-err'); } }, 4000); return; }
    try { await A.elimina(b.dataset.via); if (b.dataset.via === s.doc.id) { delete s.doc.agg; pulita = ''; salva(); } await carica(); } catch (err) { $('#cad-stato').textContent = 'Non eliminato: ' + err.message; }
  }
  async function esportaDisegno(formato) {
    messaggio = 'Preparo il documento…'; statoSalva(); messaggio = '';
    try {
      if (!s.nodi.length) throw new Error('il disegno è vuoto');
      const m = await import('./calcolo_tv_report.js'), impresa = await A.impresa().catch(() => null);
      m.scarica(await m.esporta(formato, { ...datiReport(s), ...svgStampa(), nome: s.doc.nome.trim() || 'Impianto TV', lavoro: s.doc.lavoro, autore: profilo?.nome || '', impresa }));
      statoSalva();
    } catch (err) { $('#cad-stato').textContent = 'Esportazione non riuscita: ' + (err?.message || 'libreria non caricata, controlla la connessione') + '.'; }
    finally { disegna(); }
  }
  campi(); adatta(); tutto();
  new ResizeObserver(() => { if (svg.isConnected && svg.clientWidth) disegna(); }).observe(svg);
}
