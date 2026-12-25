// Calcolo impianto TV: componenti trascinabili, collegamenti con metri di cavo, livelli calcolati.
// La bozza resta su questo dispositivo; con Salva va nell'archivio centrale.
import { DERIVATORI, PARTITORI, AMPLI, ALIM, opzioni, dati, SERIE, blocchi } from './calcolo_tv_componenti.js';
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
const CENTRALE = { uscitaMax: 120, guadagnoMax: 35, guadagnoMin: 15, tele: 100 }; // MBJ3r345U T2; tele = mA disponibili a 12 V per l'amplificatore da palo
// ELIKA 700 C (213229): 17 dBi, 470-694 MHz. Livello su 75 ohm = campo + guadagno - 20 log10(MHz) + 31,5; uso 694 MHz, il caso peggiore.
const ANTENNA = { nome: 'ELIKA 700 C', guadagno: 17, mhz: 694 };
// Guida CEI 100-7 (valori dal progetto CEI C.1313, 2022, base dell'edizione 2023):
// presa d'utente 45-74 dBµV in DVB-T (64QAM 2/3) e 46-74 in DVB-T2 (256QAM 3/4): uso 46-74, che vale per entrambi.
// Campo minimo all'antenna in banda V 48 dBµV/m, più 6 dB per gli impianti centralizzati con amplificatore.
const CEI = { min: '46', max: '74', campo: '54' };
const daCampo = e => Math.round((e + ANTENNA.guadagno - 20 * Math.log10(ANTENNA.mhz) + 31.5) * 10) / 10;
const R = 14; // raggio della presa

const uscite = n => n.m === 'antenna' || n.m === 'centrale' || AMPLI[n.m] ? 1 : ALIM[n.m] ? ALIM[n.m].uscite : n.m === 'presa' ? 0 : DERIVATORI[n.m] ? DERIVATORI[n.m][2] : PARTITORI[n.m][1];
const larghezza = n => n.m === 'presa' ? 2 * R : n.m === 'antenna' ? 120 : n.m === 'centrale' || AMPLI[n.m] || ALIM[n.m] ? 130 : DERIVATORI[n.m] ? 90 : Math.max(90, uscite(n) * 34);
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

// Chi può alimentare chi
export function puo(a, b) {
  if (b === 'antenna' || a === 'presa') return false;
  if (AMPLI[b]) return a === 'antenna';
  if (ALIM[b]) return !!AMPLI[a];
  if (b === 'centrale') return a === 'antenna' || !!AMPLI[a] || !!ALIM[a];
  return true;
}
const guadagnoDi = n => { const a = AMPLI[n.m], g = num(n.g); return Number.isFinite(g) ? Math.min(a.max, Math.max(a.min, g)) : a.max; };
const su = x => Math.ceil(x * 10 - 1e-6) / 10, giu = x => Math.floor(x * 10 + 1e-6) / 10;

export function calcolaDisegno(s) {
  const d = Object.fromEntries(DATI.map(([k]) => [k, num(s[k])]));
  const nodi = new Map(s.nodi.map(n => [n.id, n])), liv = {}, fili = {}, visti = new Set(), ingressi = {}, attivo = {};
  const perdCavo = f => num(f.m) * d.cavo / 100, meno = d.mux > 2 ? 7.5 * Math.log10(d.mux - 1) : 0;
  // liv = livello all'ingresso (alla presa: già tolta la perdita presa); attivo = apparecchio che regola il livello della presa
  const scendi = (n, ingresso, reg) => {
    if (visti.has(n.id)) return; visti.add(n.id);
    let esce = ingresso;
    if (n.m === 'centrale') { ingressi[n.id] = ingresso; esce = d.uscita; reg = n.id; }
    else if (AMPLI[n.m]) { ingressi[n.id] = ingresso; esce = ingresso + guadagnoDi(n); reg = n.id; }
    liv[n.id] = n.m === 'presa' ? ingresso - d.presa : n.m === 'centrale' ? d.uscita : ingresso; attivo[n.id] = reg;
    for (const f of s.fili.filter(f => f.a === n.id)) {
      const perdita = DERIVATORI[n.m] ? DERIVATORI[n.m][f.p === uscite(n) ? 0 : 1] : PARTITORI[n.m] ? PARTITORI[n.m][0] : ALIM[n.m] ? ALIM[n.m].perdita : 0;
      const arrivo = esce - perdita - perdCavo(f), b = nodi.get(f.b);
      fili[f.id] = arrivo;
      if (b) scendi(b, arrivo, reg);
    }
  };
  s.nodi.filter(n => n.m === 'antenna').forEach(n => scendi(n, d.segnale, null));
  s.nodi.filter(n => n.m === 'centrale').forEach(n => scendi(n, NaN, null));   // centrale senza antenna: vale l'uscita impostata
  const prese = s.nodi.filter(n => n.m === 'presa').map(n => ({ id: n.id, v: liv[n.id], reg: attivo[n.id] }));
  const collegate = prese.filter(p => Number.isFinite(p.v));
  const avvisi = [], campoPer = seg => fmt(su(seg - daCampo(0)));
  // regolatori: centrale e amplificatori, con le prese che dipendono da ciascuno
  const regolatori = s.nodi.filter(n => n.m === 'centrale' || AMPLI[n.m]).map(n => {
    const a = AMPLI[n.m], ing = ingressi[n.id], sue = collegate.filter(p => p.reg === n.id).map(p => p.v);
    const x = { id: n.id, nome: a ? n.m : 'Centrale', ampli: !!a, min: a ? a.min : CENTRALE.guadagnoMin, max: a ? a.max : CENTRALE.guadagnoMax, ing, g: a ? guadagnoDi(n) : d.uscita - ing, out: a ? ing + guadagnoDi(n) : d.uscita,
      utile: (a ? a.uscita : CENTRALE.uscitaMax) - meno, prese: sue.length, ok: sue.filter(v => v >= d.min - 1e-6 && v <= d.max + 1e-6).length, da: Math.min(...sue), a: Math.max(...sue) };
    // uscita che porta tutte le sue prese nei limiti
    const base = a && !Number.isFinite(ing) ? NaN : x.out;
    x.uMin = sue.length ? su(base + d.min - x.da) : NaN; x.uMax = sue.length ? giu(base + d.max - x.a) : NaN;
    return x;
  });
  for (const x of regolatori) {
    const male = x.ok < x.prese;
    if (x.ampli) {
      const figlio = nodi.get(s.fili.find(f => f.a === x.id)?.b), mA = AMPLI[x.nome].mA;
      if (!Number.isFinite(x.ing)) { avvisi.push(`Collega l’antenna all’amplificatore ${x.nome}.`); continue; }
      if (!figlio || !(ALIM[figlio.m] || figlio.m === 'centrale')) avvisi.push(`${x.nome}: manca l’alimentatore 12 V. Va sul cavo che scende dall’amplificatore, prima di partitori e derivatori.`);
      else if (mA > (ALIM[figlio.m]?.mA ?? CENTRALE.tele)) avvisi.push(`${x.nome} assorbe ${mA} mA: l’alimentazione non basta.`);
      if (x.out > x.utile + 1e-6) avvisi.push(`${x.nome}: uscita ${fmt(x.out)} dBµV troppo alta, il massimo utile è ${fmt(x.utile)}. Abbassa il guadagno.`);
      if (male) {
        const da = su(x.uMin - x.ing), a = giu(x.uMax - x.ing);
        avvisi.push(da > a ? 'I livelli delle prese sono troppo diversi tra loro: cambia i derivatori.'
          : da > x.max ? `Segnale d’antenna insufficiente: anche con ${x.nome} al massimo mancano ${fmt(da - x.max)} dB. All’antenna servono almeno ${fmt(d.segnale + da - x.max)} dBµV, cioè circa ${campoPer(d.segnale + da - x.max)} dBµV/m di campo${x.max < 42 ? ', oppure un amplificatore più potente' : ''}.`
          : a < x.min ? `Segnale troppo forte: serve un attenuatore da ${fmt(x.min - a)} dB.`
          : `Per avere tutte le prese nei limiti regola ${x.nome} tra ${fmt(Math.max(da, x.min))} e ${fmt(Math.min(a, x.max))} dB.`);
      }
    } else {
      if (male) avvisi.push(x.uMin <= x.uMax ? `Per avere tutte le prese nei limiti imposta l’uscita della centrale tra ${fmt(x.uMin)} e ${fmt(x.uMax)} dBµV.` : 'I livelli delle prese sono troppo diversi tra loro: cambia i derivatori.');
      if (!Number.isFinite(x.ing)) avvisi.push('Collega l’antenna alla centrale.');
      else if (d.uscita > x.utile) avvisi.push('Uscita troppo alta per la centrale.');
      else if (x.g > x.max + 1e-6) {
        const u = x.uMin <= x.uMax ? Math.min(d.uscita, x.uMin) : d.uscita, serve = su(u - x.max);   // all'ingresso della centrale
        avvisi.push(serve <= x.ing + 1e-6 ? `Uscita più alta di quanto la centrale può dare (${fmt(x.ing + x.max)} dBµV): abbassala, bastano ${fmt(u)} dBµV.`
          : `Segnale d’antenna insufficiente: con ${fmt(x.ing)} dBµV in ingresso la centrale (${x.max} dB) arriva a ${fmt(x.ing + x.max)}, ma per le prese servono ${fmt(u)}. Occorrono almeno ${fmt(serve)} dBµV in ingresso, cioè circa ${campoPer(serve + d.segnale - x.ing)} dBµV/m di campo${regolatori.some(y => y.ampli) ? '' : ', oppure un amplificatore da palo'}.`);
      } else if (x.g < x.min - 1e-6) avvisi.push(`Segnale forte: serve un attenuatore da ${fmt(x.min - x.g)} dB.`);
    }
  }
  const senza = collegate.filter(p => !p.reg);
  if (senza.some(p => p.v < d.min - 1e-6)) avvisi.push('Segnale basso senza amplificazione: aggiungi un amplificatore da palo con il suo alimentatore.');
  if (senza.some(p => p.v > d.max + 1e-6)) avvisi.push('Segnale troppo forte: serve un attenuatore.');
  const cen = regolatori.find(x => !x.ampli), livelli = collegate.map(p => p.v);
  return { d, liv, fili, ingressi, attivo, regolatori, centrali: avvisi, ingresso: cen?.ing, guadagno: cen ? cen.g : NaN, presaMin: Math.min(...livelli), presaMax: Math.max(...livelli), uscitaMin: cen ? cen.uMin : NaN,
    prese: prese.length, scollegate: prese.length - collegate.length, basse: collegate.filter(p => p.v < d.min - 1e-6).length, alte: collegate.filter(p => p.v > d.max + 1e-6).length, collegate: collegate.length };
}

// Numeri: prese 1, 2, 3… e sigle D1/S1 di derivatori e partitori, seguendo i cavi dalla centrale
export function numera(s) {
  const nomi = {}, visti = new Set(); let p = 0, d = 0, k = 0;
  const vai = n => {
    if (!n || visti.has(n.id)) return; visti.add(n.id);
    nomi[n.id] = n.m === 'presa' ? String(++p) : n.m === 'antenna' ? ANTENNA.nome : n.m === 'centrale' ? 'Centrale' : AMPLI[n.m] || ALIM[n.m] ? n.m : (DERIVATORI[n.m] ? 'D' + ++d : 'S' + ++k) + ' · ' + n.m;
    s.fili.filter(f => f.a === n.id).sort((a, b) => a.p - b.p).forEach(f => vai(s.nodi.find(x => x.id === f.b)));
  };
  ['antenna', 'centrale'].forEach(m => s.nodi.filter(n => n.m === m).forEach(vai));
  s.nodi.forEach(vai);
  return nomi;
}
const carico = n => !!(DERIVATORI[n.m] || PARTITORI[n.m] || (ALIM[n.m] && uscite(n) > 1));   // uscite libere da chiudere a 75 ohm
// Le prese risultano nei limiti solo con l'uscita impostata, ma l'impianto così non la può dare (segnale insufficiente,
// amplificatore senza alimentazione, uscita oltre il massimo…): nei fogli stampati va detto
export const soloSullaCarta = r => r.centrali.length > 0;
export function datiReport(s) {
  const r = calcolaDisegno(s), nomi = numera(s), d = r.d, perId = id => s.nodi.find(n => n.id === id);
  const metriDa = id => { let m = 0; for (let x = id, i = 0; i < 999; i++) { const f = s.fili.find(y => y.b === x), a = f && perId(f.a); if (!a) return m; m += num(f.m); if (a.id === r.attivo[id]) return m; x = f.a; } };
  const prese = s.nodi.filter(n => n.m === 'presa').sort((a, b) => nomi[a.id] - nomi[b.id]).map(n => {
    const f = s.fili.find(x => x.b === n.id), l = r.liv[n.id];
    return Number.isFinite(l) ? [nomi[n.id], nomi[f.a], metriDa(n.id), (r.regolatori.find(x => x.id === r.attivo[n.id])?.out ?? d.segnale) - l, l, l < d.min - 1e-6 ? 'BASSO' : l > d.max + 1e-6 ? 'ALTO' : soloSullaCarta(r) ? 'Da correggere' : 'OK'] : [nomi[n.id], f ? nomi[f.a] : '–', '', '', '', 'Scollegata'];
  });
  const come = n => n.m === 'presa' ? 'Presa ' + nomi[n.id] : nomi[n.id];
  const cavi = s.fili.filter(f => perId(f.a) && perId(f.b)).map(f => [come(perId(f.a)), come(perId(f.b)), num(f.m), num(f.m) * d.cavo / 100]);
  const conta = {}; s.nodi.forEach(n => conta[n.m] = (conta[n.m] || 0) + 1);
  const ordine = [...Object.keys(PARTITORI), ...Object.keys(DERIVATORI)].filter(m => conta[m]);
  const libere = s.nodi.filter(n => carico(n)).reduce((t, n) => t + porte(n).filter(p => !s.fili.some(f => f.a === n.id && f.p === p)).length, 0);
  const distinta = [conta.antenna && ['Antenna UHF Fracarro', 'ELIKA 700 C', conta.antenna, 'n.'], conta.centrale && ['Centrale di testa Fracarro', 'MBJ3r345U T2', conta.centrale, 'n.'],
    ...Object.keys(AMPLI).filter(m => conta[m]).map(m => ['Amplificatore da palo Fracarro 12 V', m, conta[m], 'n.']), ...Object.keys(ALIM).filter(m => conta[m]).map(m => ['Alimentatore Fracarro 12 V 200 mA', m, conta[m], 'n.']),
    ...ordine.map(m => [PARTITORI[m] ? `Partitore Fracarro ${PARTITORI[m][1]} vie` : `Derivatore Fracarro ${DERIVATORI[m][2]} ${DERIVATORI[m][2] === 1 ? 'via' : 'vie'}`, m, conta[m], 'n.']),
    conta.presa && ['Presa TV', '', conta.presa, 'n.'], libere && ['Chiusura 75 ohm', '', libere, 'n.'],
    ['Cavo coassiale 75 ohm (senza sfridi)', '', Math.round(cavi.reduce((t, c) => t + (c[2] || 0), 0) * 10) / 10, 'm']].filter(Boolean);
  const err = [r.basse && `${r.basse} sotto il minimo`, r.alte && `${r.alte} sopra il massimo`, r.scollegate && `${r.scollegate} non collegat${r.scollegate === 1 ? 'a' : 'e'}`].filter(Boolean);
  return { prese, cavi, distinta, esito: [err.length ? `Prese: ${r.prese}. ${err.join(', ')}.` : r.centrali.length ? 'IMPIANTO DA CORREGGERE: i livelli indicati alle prese non si raggiungono finché non si risolve quanto segue.' : `Tutte le ${r.prese} prese sono nei limiti.`, ...r.centrali],
    dati: [...(Number.isFinite(num(s.campo)) ? [['Campo TV in zona (dBµV/m)', String(s.campo).replace('.', ',')]] : []), ...DATI.filter(([k]) => k !== 'uscita' || conta.centrale).map(([k, l]) => [l, String(s[k]).replace('.', ',')]), ...r.regolatori.filter(x => Number.isFinite(x.g) && Number.isFinite(x.ing)).map(x => [`Guadagno ${x.nome} (dB)`, fmt(x.g)])] };
}

// Regole di collegamento: vedi puo(); niente anelli, un cavo per porta.
export function collega(s, a, p, b) {
  const A = s.nodi.find(n => n.id === a), B = s.nodi.find(n => n.id === b);
  if (!A || !B || a === b || B.m === 'antenna') return 'Collegamento non possibile.';
  if (!puo(A.m, B.m)) return AMPLI[B.m] ? 'L’amplificatore da palo va subito dopo l’antenna.' : ALIM[B.m] ? 'L’alimentatore va dopo l’amplificatore da palo.' : B.m === 'centrale' ? 'Alla centrale si collega l’antenna o l’amplificatore da palo.' : 'Collegamento non possibile.';
  for (let x = a, i = 0; x && i < 999; i++) { x = s.fili.find(f => f.b === x)?.a; if (x === b) return 'Il collegamento creerebbe un anello.'; }
  const vecchio = s.fili.find(f => f.b === b);
  s.fili = s.fili.filter(f => f.b !== b && !(f.a === a && f.p === p));
  const metri = vecchio?.m ?? (AMPLI[B.m] ? 2 : B.m === 'presa' ? 15 : A.m === 'antenna' ? 10 : ALIM[A.m] ? 1 : A.m === 'centrale' ? 5 : 10);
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
  calcolaDisegno(s).regolatori.forEach(x => { if (x.ampli && x.prese) minimo(s, x); });
  return s;
}
// guadagno più basso che tiene le prese dell'amplificatore sopra il minimo
function minimo(s, x) { const n = s.nodi.find(q => q.id === x.id); n.g = Math.min(x.max, Math.max(x.min, su(x.uMin - x.ing))); }
const conPalo = () => { const s = vuoto(), a = nodo(s, 'antenna', 200, 0), m = nodo(s, 'MAP2r3+U T2', 200, 100), l = nodo(s, 'MINIPOWER12P', 200, 200); unisci(s, a, 0, m, 2); unisci(s, m, 0, l, 10); return [s, l]; };
export function esempioCasa() {
  const [s, l] = conPalo(), p = nodo(s, 'PA4', 200, 300); unisci(s, l, 0, p, 1);
  for (let i = 0; i < 4; i++) { const q = posto(p, i, 'presa'); unisci(s, p, i, nodo(s, 'presa', q.x, q.y), 15); }
  return valoriCei(riordina(s));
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

// ---- Aggancio e ordine: posizioni pulite rispetto alla porta che alimenta ----
const PASSO = 56, DIST = 50;
export function posto(n, p, m) {
  const q = porta(n, p), u = uscite(n);
  if (m === 'presa') return q.lato ? { x: q.x + q.lato * DIST, y: q.y - R } : { x: q.x, y: q.y + 44 };
  if (q.lato) return { x: q.x + q.lato * 130, y: q.y + 70 };
  return { x: u > 1 && !DERIVATORI[n.m] ? n.x + (p - (u - 1) / 2) * 290 : q.x, y: q.y + PASSO };
}
const compatibile = (n, m) => puo(n.m, m);
const libera = (s, n, p) => !s.fili.some(f => f.a === n.id && f.p === p);
const ingombro = n => ({ x0: n.x - larghezza(n) / 2 - 6, x1: n.x + larghezza(n) / 2 + 6, y0: n.y - 6, y1: n.y + altezza(n) + 6 });
const tocca = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
// se il gruppo finisce sopra altri componenti, scende finché trova posto
function sgombra(s, gruppo) {
  const altri = s.nodi.filter(n => !gruppo.includes(n)).map(ingombro);
  for (let i = 0; i < 200 && gruppo.some(g => altri.some(a => tocca(ingombro(g), a))); i++) gruppo.forEach(g => { g.y += 10; });
}
// Riordina tutto l'impianto ad albero: cavi dritti, niente sovrapposizioni
export function riordina(s) {
  const figli = n => s.fili.filter(f => f.a === n.id).sort((a, b) => a.p - b.p).map(f => [f.p, s.nodi.find(x => x.id === f.b)]).filter(x => x[1]);
  const visti = new Set();
  // restituisce i componenti del ramo con posizione relativa al nodo e il suo ingombro (l = a sinistra, r = a destra, b = in basso)
  const ramo = n => {
    visti.add(n.id);
    const z = { ...n, x: 0, y: 0 }, w = larghezza(n) / 2, h = altezza(n), out = [[n, 0, 0]], box = { l: w + 12, r: w + 12, b: h + 14 };
    const metti = (x, dx, dy) => { x.out.forEach(([m, a, b]) => out.push([m, a + dx, b + dy])); box.l = Math.max(box.l, x.box.l - dx); box.r = Math.max(box.r, x.box.r + dx); box.b = Math.max(box.b, x.box.b + dy); };
    const lista = figli(n).filter(([, m]) => !visti.has(m.id));
    if (n.m === 'presa') return { out, box: { l: 50, r: 50, b: 46 } };
    if (DERIVATORI[n.m]) {
      const u = uscite(n), giu = lista.find(([p]) => p === u);
      for (const lato of [-1, 1]) {
        const qui = lista.filter(([p]) => p < u && (p % 2 ? 1 : -1) === lato), blocchi = qui.filter(([, m]) => m.m !== 'presa').reverse();
        qui.filter(([, m]) => m.m === 'presa').forEach(([p, m]) => { const q = posto(z, p, 'presa'); visti.add(m.id); metti({ out: [[m, 0, 0]], box: { l: 50, r: 50, b: 34 } }, q.x, q.y); });
        let x = w + (qui.length > blocchi.length ? 130 : 24);
        blocchi.forEach(([, m]) => { const g = ramo(m), dentro = lato > 0 ? g.box.l : g.box.r, fuori = lato > 0 ? g.box.r : g.box.l; x += dentro; metti(g, lato * x, h + PASSO); x += fuori + 16; });
      }
      if (giu) { const g = ramo(giu[1]), sotto = lista.some(([p, m]) => p < u && m.m !== 'presa'); metti(g, 0, sotto ? box.b + PASSO : h + PASSO); }
    } else if (lista.length > 1) {
      const g = lista.map(([, m]) => ramo(m)), tot = g.reduce((t, x) => t + x.box.l + x.box.r, 0) + 16 * (g.length - 1);
      let x = -tot / 2; g.forEach(k => { x += k.box.l; metti(k, Math.round(x * 2) / 2, h + PASSO + 8 * Math.ceil(g.length / 2)); x += k.box.r + 16; });
    } else lista.forEach(([p, m]) => metti(ramo(m), porta(z, p).x, h + PASSO));
    return { out, box };
  };
  const radici = s.nodi.filter(n => !s.fili.some(f => f.b === n.id)).sort((a, b) => (b.m === 'antenna') - (a.m === 'antenna') || (b.m === 'centrale') - (a.m === 'centrale') || a.x - b.x);
  let x = 0; radici.forEach(n => { const g = ramo(n); x += g.box.l; g.out.forEach(([m, dx, dy]) => { m.x = Math.round((x + dx) * 2) / 2; m.y = Math.round(dy * 2) / 2; }); x += Math.ceil(g.box.r) + 40; });
  return s;
}
// Simboli dei blocchi
function simbolo(m) {
  const tr = d => `<path d="${d}"/>`;
  if (m === 'antenna') return tr('M8 8v18M8 11h28M14 6v10M20 7v8M26 8v6M32 9v4');
  if (m === 'centrale') return tr('M6 5h32v18H6zM16 9l12 5-12 5z');
  if (AMPLI[m]) return tr('M12 4l22 10-22 10zM4 14h8M34 14h6');
  if (ALIM[m]) return tr('M8 5h28v18H8zM23 7l-6 8h9l-6 7M22 1v4') + (ALIM[m].uscite > 1 ? tr('M15 23v4M29 23v4') : tr('M22 23v4'));
  if (m === 'presa') return '<circle cx="22" cy="14" r="9"/>' + tr('M13 14h18');
  const u = uscite({ m });
  if (PARTITORI[m]) return tr('M8 7h28v9H8zM22 2v5' + Array.from({ length: u }, (_, i) => `M${10 + 24 * (u > 1 ? i / (u - 1) : .5)} 16v8`).join(''));
  const f = Math.ceil(u / 2); return tr('M15 5h14v18H15zM22 1v4M22 23v4' + Array.from({ length: u }, (_, i) => { const y = 5 + 18 * (Math.floor(i / 2) + .5) / f; return i % 2 ? `M29 ${y}h8` : `M15 ${y}h-8`; }).join(''));
}

const CSS = `
.cad{display:flex;flex-direction:column;gap:var(--gap)}
.cad-barra{display:flex;flex-wrap:wrap;gap:8px}
.cad-barra .btn,.cad-barra select{min-height:var(--tap);flex:1 1 90px;padding:0 8px;justify-content:center;border-radius:var(--radius-s)}
.cad select,.cad input{min-height:var(--tap);min-width:0;width:100%;padding:0 12px;border-radius:var(--radius-s);border:1px solid var(--line-2);background:var(--card);color:var(--text)}
.cad-piano{display:grid;grid-template-columns:212px minmax(0,1fr);gap:12px;align-items:stretch}
@media (min-width:1200px){.cad-piano{margin-inline:calc(50% - min(720px,50vw - 40px))}}
.cad-blocchi{display:flex;flex-direction:column;min-width:0;height:min(68vh,640px);min-height:380px;border:1px solid var(--line-2);border-radius:var(--radius-s);background:var(--card);overflow:hidden}
.cad-blocchi select{padding:0 8px;font-size:14px} .cad-blocchi>div:first-child{padding:8px;border-bottom:1px solid var(--line)}
#cad-lista{overflow-y:auto;overscroll-behavior:contain;padding:0 8px 8px;flex:1}
.cad-blocchi summary{min-height:var(--tap);display:flex;align-items:center;cursor:pointer;font-weight:600;font-size:14px;list-style-position:inside}
.cad-blocchi summary::-webkit-details-marker{display:none} .cad-blocchi summary{justify-content:space-between;list-style:none}
.cad-blocchi summary::after{content:"";width:8px;height:8px;margin-right:6px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:rotate(45deg)} .cad-blocchi details[open] summary::after{transform:rotate(-135deg)}
.cad-gruppo{display:grid;gap:6px;padding-bottom:6px}
.cad-blocco{display:flex;align-items:center;gap:8px;width:100%;min-height:var(--tap);padding:4px 8px;border:1px solid var(--line-2);border-radius:var(--radius-s);background:var(--card);color:var(--text);text-align:left;cursor:grab;touch-action:pan-y;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
.cad-blocco:hover{border-color:var(--text-2)} .cad-blocco:active{cursor:grabbing}
.cad-blocco svg,.cad-fantasma svg{flex:none;width:44px;height:28px;fill:none;stroke:currentColor;stroke-width:1.6;pointer-events:none}
.cad-blocco b,.cad-blocco small{display:block;pointer-events:none} .cad-blocco b{font-size:14px} .cad-blocco small{font-size:11.5px;color:var(--text-2)}
.cad-fantasma{position:fixed;z-index:200;pointer-events:none;display:flex;align-items:center;gap:6px;padding:6px 10px;border:2px solid var(--accent,#a0521b);border-radius:var(--radius-s);background:var(--card);color:var(--text);font-weight:600;transform:translate(-50%,-120%)}
.cad .guida{stroke:var(--accent,#a0521b);stroke-width:1;stroke-dasharray:5 4;fill:none}
.cad .ombra{fill:none;stroke:var(--accent,#a0521b);stroke-width:2.5;stroke-dasharray:6 4}
.cad .calamita{fill:var(--accent,#a0521b);opacity:.35}
#cad-mostra{display:none}
@media (max-width:699px){.cad-piano{display:block;position:relative} #cad-mostra{display:inline-flex}
.cad-blocchi{position:absolute;left:0;top:0;bottom:0;height:auto;width:172px;z-index:4;box-shadow:8px 0 24px rgba(0,0,0,.25)} .cad-blocchi.chiuso{display:none} .cad-blocchi.trascina{opacity:0}
.cad-blocco{gap:4px;padding:4px 6px}.cad-blocco svg{width:36px}}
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
.cad .reg-testa{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 12px} .cad .reg-testa span{font-weight:600}
.cad .reg+.reg{margin-top:16px;padding-top:16px;border-top:1px solid var(--line)}
.cad .reg-riga{display:flex;align-items:center;gap:12px;margin-top:8px} .cad .reg-riga .btn{flex:none;width:var(--tap);min-height:var(--tap);padding:0;justify-content:center;font-size:20px}
.cad .reg-riga input{flex:1;min-width:0;width:auto;height:var(--tap);padding:0;border:0;background:none;accent-color:var(--accent,#a0521b);cursor:pointer}
.cad .reg-scala{display:flex;justify-content:space-between;font-size:13px;color:var(--text-2);margin:0 calc(var(--tap) + 12px)}
.cad .reg-prese{margin-top:8px} .cad .reg-prese .ok{color:var(--ok);font-weight:600} .cad .reg-prese .no{color:var(--err);font-weight:600}
.cad .avviso{margin:0} .cad .avviso+.avviso{margin-top:8px} .cad p{margin:0}`;

const nuovoDoc = () => ({ id: 'tv_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), nome: '', lavoro: null });

export async function monta(el, ctx) {
  const { esc, profilo } = ctx, A = archivio(ctx.sb);
  const K = 'fusaro-calcolo-tv-cad-' + (profilo?.id || 'anteprima');
  const valido = x => x?.nodi?.length >= 0 && x.fili && x.nodi.every(n => ['antenna', 'centrale', 'presa'].includes(n.m) || DERIVATORI[n.m] || PARTITORI[n.m] || AMPLI[n.m] || ALIM[n.m]);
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
        <select id="cad-crea" aria-label="Nuovo disegno"><option value="">Nuovo…</option><option value="vuoto">Vuoto con centrale</option><option value="palo">Vuoto con amplificatore da palo</option><option value="casa">Esempio: casa con amplificatore da palo</option><option value="montante">Esempio: due montanti con PA2</option><option value="piani">Esempio: condominio a piani</option></select>
        <select id="cad-esporta" aria-label="Esporta"><option value="">Esporta…</option><option value="a4">Schema da stampare, A4</option><option value="a3">Schema da stampare, A3</option><option value="pdf">PDF con dati e distinta</option><option value="docx">Word</option><option value="xlsx">Excel</option></select>
      </div>
      <p class="stato" id="cad-stato" aria-live="polite"></p><div id="cad-elenco" hidden></div></section>
    <p class="sotto">Trascina i blocchi sul disegno: vicino a un pallino libero si agganciano e il cavo si crea da solo, sopra un cavo si inseriscono. Per un cavo a mano, trascina dal pallino al componente. Tocca i metri per cambiarli.</p>
    <div class="cad-barra">
      <button type="button" class="btn" id="cad-mostra" aria-expanded="false">Blocchi</button>
      <button type="button" class="btn" id="cad-riordina">Riordina</button>
      <button type="button" class="btn" id="cad-annulla">Annulla</button>
    </div>
    <div class="cad-piano"><div class="cad-blocchi chiuso" id="cad-blocchi"><div><select id="cad-serie" aria-label="Serie dei componenti">${SERIE.map((x, i) => `<option value="${x}">${['PA-DE connettore F', 'PAM-DEM morsetto', 'CAD-S morsetto'][i]}</option>`).join('')}</select></div><div id="cad-lista"></div></div>
    <div class="cad-tela"><svg id="cad-svg" role="application" aria-label="Disegno dell’impianto"></svg>
      <div class="cad-metri" id="cad-pop" hidden><button type="button" class="btn" data-m="-1" aria-label="Un metro in meno">−</button><input id="cad-metri" type="text" inputmode="decimal" aria-label="Metri di cavo"><span>m</span><button type="button" class="btn" data-m="1" aria-label="Un metro in più">+</button></div>
      <div class="cad-zoom"><button type="button" class="btn" data-z="-1" aria-label="Riduci">−</button><button type="button" class="btn" data-z="0">Adatta</button><button type="button" class="btn" data-z="1" aria-label="Ingrandisci">+</button></div></div></div>
    <section class="card" id="cad-reg"></section>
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
        const sotto = n.m === 'antenna' ? `${ANTENNA.guadagno} dBi · ${fmt(r.d.segnale)} dBµV` : n.m === 'centrale' ? `${Number.isFinite(r.ingressi[n.id]) ? fmt(r.ingressi[n.id]) : '?'} → ${fmt(r.d.uscita)}` : !Number.isFinite(l) ? 'scollegato' : AMPLI[n.m] ? `${fmt(l)} → ${fmt(l + guadagnoDi(n))}` : ALIM[n.m] ? `${ALIM[n.m].mA} mA · ${fmt(l)} dBµV` : `${fmt(l)} dBµV`;
        o.push(`<text x="${n.x}" y="${n.y + altezza(n) / 2 - 3}" text-anchor="middle">${nomi[n.id]}</text><text class="lieve" x="${n.x}" y="${n.y + altezza(n) / 2 + 11}" text-anchor="middle">${sotto}</text>`);
      }
      o.push('</g>');
      for (const p of porte(n)) {
        const q = porta(n, p), usata = s.fili.some(f => f.a === n.id && f.p === p);
        const acceso = !stampa && uscita?.n === n.id && uscita.p === p;
        o.push(`<circle class="porta${usata || acceso ? ' on' : ''}" cx="${q.x}" cy="${q.y}" r="${stampa ? 3 : acceso ? 8 : 5}"/>`);
        if (!usata && carico(n)) o.push(`<text class="lieve alone" x="${q.x + (q.lato || 0) * 8}" y="${q.y + (q.lato ? 4 : 17)}" text-anchor="${q.lato ? q.lato > 0 ? 'start' : 'end' : 'middle'}">75Ω</text>`);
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
    return { w, h, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${b.x0} ${b.y0} ${w} ${h}" width="${w}" height="${h}"><style>${st}</style>${contenuto(calcolaDisegno(s), true)}</svg>`.replace('.ok{fill:#1e7d46}', soloSullaCarta(calcolaDisegno(s)) ? '.ok{fill:#b0352a}' : '.ok{fill:#1e7d46}') };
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
  // cursori di centrale e amplificatori da palo
  function regolazione(r) {
    const c = $('#cad-reg'), chiave = r.regolatori.map(x => x.id + x.nome).join('|') || '-';
    if (c.dataset.chiave !== chiave) {
      c.dataset.chiave = chiave;
      c.innerHTML = r.regolatori.map(x => `<div class="reg" data-r="${x.id}"><div class="reg-testa"><b>Regolazione ${x.ampli ? esc(x.nome) : 'centrale'}</b><span class="reg-val"></span></div>
        <div class="reg-riga"><button type="button" class="btn" data-g="-1" aria-label="Un dB in meno">−</button><input type="range" class="reg-g" min="${x.min}" max="${x.max}" step="0.5" aria-label="Guadagno di ${esc(x.nome)} in dB"><button type="button" class="btn" data-g="1" aria-label="Un dB in più">+</button></div>
        <div class="reg-scala"><span>${x.min} dB</span><span>${x.max} dB</span></div>
        <p class="reg-prese"></p><button type="button" class="btn" data-ottimo style="margin-top:12px">Imposta il minimo che basta</button></div>`).join('') || '<p class="sotto">Nessun amplificatore nel disegno.</p>';
    }
    for (const x of r.regolatori) {
      const q = c.querySelector(`[data-r="${x.id}"]`), ok = Number.isFinite(x.ing), cur = q.querySelector('.reg-g'), oltre = x.g > x.max + 1e-6;
      q.querySelectorAll('button,input').forEach(y => { y.disabled = !ok; });
      if (ok && document.activeElement !== cur) cur.value = x.g;
      q.querySelector('.reg-val').textContent = ok ? `${fmt(x.g)} dB${oltre || x.g < x.min - 1e-6 ? ' (fuori regolazione)' : ''} · uscita ${fmt(x.out)} dBµV` : '';
      q.querySelector('[data-ottimo]').hidden = !x.prese;
      q.querySelector('.reg-prese').innerHTML = !ok ? 'Collega l’antenna per usare la regolazione.' : !x.prese ? (r.regolatori.some(y => !y.ampli) && x.ampli ? 'Alimenta la centrale.' : 'Nessuna presa collegata.')
        : `Prese da ${fmt(x.da)} a ${fmt(x.a)} dBµV · <span class="${x.ok === x.prese ? 'ok' : 'no'}">${x.ok} su ${x.prese} nei limiti</span>`
          + (oltre ? `<br><span class="no">Solo sulla carta: la centrale arriva a ${fmt(x.ing + x.max)} dBµV. Muovi il cursore per vedere i livelli reali.</span>` : '');
    }
    $('#cad-uscita').closest('.campo').style.display = r.regolatori.some(x => !x.ampli) || !r.regolatori.length ? '' : 'none';
  }
  function impostaGuadagno(id, g) {
    const x = calcolaDisegno(s).regolatori.find(q => q.id === id); if (!x || !Number.isFinite(x.ing)) return;
    g = Math.min(x.max, Math.max(x.min, g));
    if (x.ampli) perId(id).g = Math.round(g * 10) / 10;
    else { s.uscita = String(Math.round((x.ing + g) * 10) / 10).replace('.', ','); $('#cad-uscita').value = s.uscita; }
  }
  // ---- Aggancio ai pallini liberi e allineamento ----
  function calamita(m, x, y, esclusi = [], inserimento = false) {   // x,y = centro del blocco
    let meglio = null;
    for (const n of s.nodi) {
      if (esclusi.includes(n.id) || !compatibile(n, m)) continue;
      for (const p of porte(n)) {
        if (!libera(s, n, p)) continue;
        const q = porta(n, p), t = posto(n, p, m), h = altezza({ m }) / 2, d = Math.min(Math.hypot(q.x - x, q.y - y), Math.hypot(t.x - x, t.y + h - y)) * v.k;
        if (d < 54 && (!meglio || d < meglio.d)) meglio = { d, a: n.id, p, ...t };
      }
    }
    if (inserimento && !(meglio?.d < 26)) { const f = cavoVicino(m, x, y); if (f) { const A = perId(f.a); return { filo: f.id, a: f.a, p: f.p, ...posto(A, f.p, m) }; } }
    return meglio;
  }
  // cavo esistente su cui si può inserire il blocco: niente cavi laterali dei derivatori
  const inseribile = (f, m) => { const A = perId(f.a), B = perId(f.b); return A && B && m !== 'presa' && puo(A.m, m) && puo(m, B.m) && !porta(A, f.p).lato; };
  function cavoVicino(m, x, y) {
    const dist = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(a[0] + k * dx - x, a[1] + k * dy - y); };
    return s.fili.filter(f => inseribile(f, m)).map(f => { const q = porta(perId(f.a), f.p), B = perId(f.b), my = q.y + (q.scala || 14), l = [[q.x, q.y], [q.x, my], [B.x, my], [B.x, B.y]]; return [f, Math.min(...l.slice(1).map((b, i) => dist(l[i], b))) * v.k]; }).sort((a, b) => a[1] - b[1]).find(z => z[1] < 26)?.[0];
  }
  function allinea(m, x, y, esclusi = [], cavo = null) {   // x = centro, y = bordo alto
    const h = altezza({ m }), tol = Math.max(6, 9 / v.k), g = { x: Math.round(x / 10) * 10, y: Math.round(y / 10) * 10, guide: [] };
    const cx = [], cy = [];
    s.nodi.forEach(n => { if (esclusi.includes(n.id)) return; cx.push(n.x); cy.push(n.y + altezza(n) / 2); });
    if (cavo) { const A = perId(cavo.a), q = A && porta(A, cavo.p); if (q) { if (!q.lato) cx.unshift(q.x); else if (m === 'presa') cy.unshift(q.y); } }
    const vicino = (l, w) => l.map(c => [c, Math.abs(c - w)]).sort((a, b) => a[1] - b[1])[0];
    const a = vicino(cx, x), b = vicino(cy, y + h / 2);
    if (a && a[1] < tol) { g.x = a[0]; g.guide.push(['v', a[0]]); }
    if (b && b[1] < tol) { g.y = b[0] - h / 2; g.guide.push(['h', b[0]]); }
    return g;
  }
  // anteprima di dove finirà il blocco
  function ombra() {
    const g = gesto; if (!g?.pos) return '';
    const m = g.m, b = { m, x: g.pos.x, y: g.pos.y }, w = larghezza(b), h = altezza(b), o = [];
    (g.pos.guide || []).forEach(([t, c]) => o.push(t === 'v' ? `<path class="guida" d="M${c} -5000V5000"/>` : `<path class="guida" d="M-5000 ${c}H5000"/>`));
    if (g.pos.filo) {   // inserimento: evidenzio il cavo e mostro il blocco di fianco
      const f = s.fili.find(x => x.id === g.pos.filo), a = porta(perId(f.a), f.p), z = arrivo(a, perId(f.b));
      o.push(`<path class="filo sel" d="${percorso(a, z)}"/>`); b.x = Math.max(a.x, z.x) + w / 2 + 40; b.y = (a.y + z.y) / 2 - h / 2;
      o.push(`<path class="guida" d="M${b.x - w / 2} ${b.y + h / 2}H${z.x}"/>`);
    } else if (g.pos.a) { const q = porta(perId(g.pos.a), g.pos.p); o.push(`<circle class="calamita" cx="${q.x}" cy="${q.y}" r="${Math.max(14, 14 / v.k)}"/><path class="ombra" d="${percorso(q, arrivo(q, b))}"/>`); }
    o.push(m === 'presa' ? `<circle class="ombra" cx="${b.x}" cy="${b.y + R}" r="${R}"/>` : `<rect class="ombra" x="${b.x - w / 2}" y="${b.y}" width="${w}" height="${h}" rx="6"/>${g.tipo === 'nuovo' ? `<text class="alone" x="${b.x}" y="${b.y + h / 2 + 4}" text-anchor="middle">${m === 'antenna' ? ANTENNA.nome : m === 'centrale' ? 'Centrale' : m}</text>` : ''}`);
    return o.join('');
  }
  function inserisci(m, pos) {
    ricorda(); const n = nodo(s, m, pos.x, pos.y), f = pos.filo && s.fili.find(x => x.id === pos.filo);
    if (f) {   // inserito su un cavo: il resto del ramo scende per fare posto
      const B = perId(f.b), metri = f.m, ramo = [], vai = q => { if (!q || ramo.includes(q)) return; ramo.push(q); s.fili.filter(x => x.a === q.id).forEach(x => vai(perId(x.b))); };
      vai(B);
      collega(s, pos.a, pos.p, n.id); if (!AMPLI[m]) s.fili.at(-1).m = metri;
      collega(s, n.id, DERIVATORI[m] ? uscite(n) : 0, B.id); s.fili.at(-1).m = AMPLI[m] ? metri : ALIM[m] ? 1 : 5;
      const d = n.y + altezza(n) + PASSO - B.y; if (d > 0) ramo.forEach(q => { q.y += d; });
      sgombra(s, ramo);
    } else { if (pos.a) avviso = collega(s, pos.a, pos.p, n.id); sgombra(s, [n]); } sel = { n: n.id }; uscita = null; inVista(n); tutto();
  }
  // tocco semplice su un blocco: va sulla prima uscita libera del componente scelto, altrimenti al centro
  function aggiungi(m) {
    avviso = '';
    let n = sel?.n && perId(sel.n); if (n?.m === 'presa') n = perId(s.fili.find(f => f.b === n.id)?.a);
    if (n && compatibile(n, m)) {
      const u = uscite(n), ord = DERIVATORI[n.m] && m !== 'presa' ? [u] : porte(n).filter(p => !DERIVATORI[n.m] || p < u);
      const p = ord.find(x => libera(s, n, x));
      if (p !== undefined) return inserisci(m, { ...posto(n, p, m), a: n.id, p });
    }
    if (AMPLI[m] || ALIM[m]) {   // amplificatore dopo l'antenna, alimentatore dopo l'amplificatore, anche su un cavo già fatto
      const A = s.nodi.find(q => puo(q.m, m) && (libera(s, q, 0) || s.fili.some(f => f.a === q.id && inseribile(f, m))));
      if (A) return inserisci(m, { ...posto(A, 0, m), a: A.id, p: 0, filo: s.fili.find(f => f.a === A.id)?.id });
    }
    const c = mondo({ x: svg.clientWidth / 2, y: svg.clientHeight / 2 });
    inserisci(m, { x: Math.round(c.x / 10) * 10, y: Math.round(c.y / 10) * 10 });
  }
  function inVista(n) {
    const x = v.x + n.x * v.k, y = v.y + n.y * v.k, h = altezza(n) * v.k;
    if (x < 30 || y < 10 || x > svg.clientWidth - 30 || y + h > svg.clientHeight - 60) adatta();
  }
  function pannello() {
    const largo = matchMedia('(min-width:700px)').matches, aperti = new Set([...$('#cad-lista').querySelectorAll('details[open]')].map(d => d.dataset.g)), prima = !$('#cad-lista').children.length;
    $('#cad-lista').innerHTML = blocchi($('#cad-serie').value).map(([g, l], i) => `<details data-g="${g}"${(prima ? largo || i < 4 : aperti.has(g)) ? ' open' : ''}><summary>${g}</summary><div class="cad-gruppo">${l.map(m => {
      const d = DERIVATORI[m], p = PARTITORI[m], q = x => x.toLocaleString('it-IT');
      const [t, sotto] = m === 'antenna' ? ['Antenna', ANTENNA.nome] : m === 'centrale' ? ['Centrale', 'MBJ3r345U T2'] : m === 'presa' ? ['Presa TV', ''] : AMPLI[m] ? [m, `guadagno ${AMPLI[m].max} dB`] : ALIM[m] ? [m, `${ALIM[m].mA} mA · ${ALIM[m].uscite === 1 ? '1 uscita' : ALIM[m].uscite + ' uscite'}`] : [m, d ? `pass ${q(d[0])} · der ${q(d[1])}` : `perdita ${q(p[0])} dB`];
      return `<button type="button" class="cad-blocco" data-b="${m}"><svg viewBox="0 0 44 28" aria-hidden="true">${simbolo(m)}</svg><span><b>${t}</b>${sotto ? `<small>${sotto}</small>` : ''}</span></button>`;
    }).join('')}</div></details>`).join('');
  }
  function disegna() {
    const r = calcolaDisegno(s), passo = 20 * v.k;
    svg.innerHTML = `<defs><pattern id="cad-griglia" width="${passo}" height="${passo}" x="${v.x}" y="${v.y}" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" style="fill:var(--line-2)"/></pattern></defs><rect data-fondo width="100%" height="100%" fill="url(#cad-griglia)"/><g transform="translate(${v.x} ${v.y}) scale(${v.k})">${contenuto(r)}${ombra()}</g>`;
    popMetri(); regolazione(r);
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
      const cambia = DERIVATORI[n.m] || PARTITORI[n.m] || AMPLI[n.m] || ALIM[n.m];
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

  // il cavo tirato a mano si attacca al componente più vicino (entro 26 pixel)
  const nodoVicino = (p, da) => s.nodi.filter(n => n.id !== da && compatibile(perId(da), n.m)).map(n => { const i = ingombro(n); return [n.id, Math.hypot(Math.max(i.x0 - p.x, 0, p.x - i.x1), Math.max(i.y0 - p.y, 0, p.y - i.y1)) * v.k]; }).sort((a, b) => a[1] - b[1]).find(x => x[1] < 26)?.[0];

  // ---- Blocchi trascinati dal pannello ----
  let preso = null, saltaClick = false;
  const lista = $('#cad-lista'), fantasma = document.createElement('div'); fantasma.className = 'cad-fantasma';
  const posa = () => { fantasma.remove(); $('#cad-blocchi').classList.remove('trascina'); preso = null; gesto = null; };
  lista.addEventListener('contextmenu', e => e.preventDefault());
  lista.addEventListener('pointerdown', e => { const b = e.target.closest('[data-b]'); if (!b || e.button) return; preso = { m: b.dataset.b, id: e.pointerId, x: e.clientX, y: e.clientY, b }; });
  lista.addEventListener('pointermove', e => {
    if (!preso || e.pointerId !== preso.id) return;
    if (!preso.via) {
      if (Math.hypot(e.clientX - preso.x, e.clientY - preso.y) < 7) return;
      preso.via = true; try { preso.b.setPointerCapture(e.pointerId); } catch {}
      fantasma.innerHTML = preso.b.innerHTML; document.body.appendChild(fantasma); $('#cad-blocchi').classList.add('trascina'); sel = null; scheda();
    }
    const q = svg.getBoundingClientRect(), pan = $('#cad-blocchi').getBoundingClientRect(), dentro = e.clientX > q.left && e.clientX < q.right && e.clientY > q.top && e.clientY < q.bottom && !(pan.right > q.left + 5 && e.clientX < pan.right && Math.abs(e.clientX - preso.x) < 60);
    fantasma.style.left = e.clientX + 'px'; fantasma.style.top = e.clientY + 'px'; fantasma.style.opacity = dentro ? 0 : 1;
    if (dentro) { const p = mondo(locale(e)); gesto = { tipo: 'nuovo', m: preso.m, pos: calamita(preso.m, p.x, p.y, [], true) || allinea(preso.m, p.x, p.y - altezza({ m: preso.m }) / 2) }; } else gesto = null;
    disegna();
  });
  const lascia = e => {
    if (!preso || e.pointerId !== preso.id) return;
    const { m, via } = preso, pos = gesto?.pos; posa();
    if (!via) return;
    saltaClick = true; setTimeout(() => { saltaClick = false; }, 50); avviso = '';
    if (e.type === 'pointerup' && pos) {
      if (!matchMedia('(min-width:700px)').matches) { $('#cad-blocchi').classList.add('chiuso'); $('#cad-mostra').setAttribute('aria-expanded', 'false'); }
      inserisci(m, pos);
    } else disegna();
  };
  lista.addEventListener('pointerup', lascia); lista.addEventListener('pointercancel', lascia);
  lista.addEventListener('click', e => { const b = e.target.closest('[data-b]'); if (b && !saltaClick) { e.stopPropagation(); aggiungi(b.dataset.b); } });
  $('#cad-serie').addEventListener('change', e => { e.stopPropagation(); pannello(); });

  svg.addEventListener('contextmenu', e => e.preventDefault());
  svg.addEventListener('pointerdown', e => {
    e.preventDefault(); try { svg.setPointerCapture(e.pointerId); } catch {}
    const p = locale(e); dita.set(e.pointerId, p);
    if (dita.size === 2) { const [a, b] = [...dita.values()]; gesto = { tipo: 'pizzico', dist: Math.hypot(a.x - b.x, a.y - b.y) }; return; }
    const h = bersaglio(e);
    if (h.porta) gesto = { tipo: 'cavo', n: Number(h.porta.dataset.di), p: Number(h.porta.dataset.porta), da: p };
    else if (h.nodo) { const n = perId(Number(h.nodo.dataset.n)); const prese = s.fili.filter(f => f.a === n.id).map(f => perId(f.b)).filter(x => x?.m === 'presa'); gesto = { tipo: 'nodo', n: n.id, m: n.m, da: p, x: n.x, y: n.y, prese: prese.map(x => [x, x.x - n.x, x.y - n.y]), cavo: s.fili.find(f => f.b === n.id), copia: JSON.stringify(s) }; }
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
    if (gesto.tipo === 'nodo') {   // il componente si porta dietro le sue prese
      const n = perId(gesto.n), via = [n.id, ...gesto.prese.map(q => q[0].id)], x = gesto.x + dx / v.k, y = gesto.y + dy / v.k;
      gesto.pos = (!gesto.cavo && calamita(n.m, x, y + altezza(n) / 2, via)) || allinea(n.m, x, y, via, gesto.cavo);
      n.x = gesto.pos.x; n.y = gesto.pos.y; gesto.prese.forEach(([q, a, b]) => { q.x = n.x + a; q.y = n.y + b; });
    }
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
      if (g.mosso) { const h = bersaglio(e), b = h.nodo ? Number(h.nodo.dataset.n) : nodoVicino(mondo(locale(e)), g.n); if (b) prova(g.n, g.p, b); else uscita = null; }
      else { uscita = uscita?.n === g.n && uscita.p === g.p ? null : { n: g.n, p: g.p }; sel = null; }
    } else if (g.tipo === 'nodo') {
      if (g.mosso) {
        ricorda(g.copia); sel = { n: g.n };
        if (g.pos?.a) avviso = collega(s, g.pos.a, g.pos.p, g.n);
        sgombra(s, [perId(g.n), ...g.prese.map(q => q[0])]);
      }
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
    if (b.id === 'cad-mostra') { const p = $('#cad-blocchi'); p.classList.toggle('chiuso'); b.setAttribute('aria-expanded', !p.classList.contains('chiuso')); return; }
    if (b.id === 'cad-riordina') { ricorda(); riordina(s); adatta(); return tutto(); }
    if (b.dataset.g || b.dataset.ottimo !== undefined) {
      const id = Number(b.closest('[data-r]').dataset.r), x = calcolaDisegno(s).regolatori.find(q => q.id === id); ricorda();
      impostaGuadagno(id, b.dataset.g ? Math.min(x.max, Math.max(x.min, x.g)) + Number(b.dataset.g) : su(x.uMin - x.ing));
      return tutto();
    }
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
    if (t.classList.contains('reg-g')) { prima = JSON.stringify(s); return; }
    if (t.id === 'cad-crea' && t.value) {
      let q = PREDEFINITI();
      try { const x = JSON.parse(localStorage.getItem('fusaro-calcolo-tv2-' + (profilo?.id || 'anteprima')) || 'null'); if (x?.piani) q = { ...q, ...x }; } catch {}
      const tipo = t.value; t.value = ''; ricorda();
      s = tipo === 'montante' ? esempio() : tipo === 'piani' ? daSchema(q) : tipo === 'casa' ? esempioCasa() : tipo === 'palo' ? conPalo()[0] : base(); s.doc = nuovoDoc();
      sel = uscita = null; pulita = ''; avviso = ''; messaggio = 'Nuovo disegno. Con Annulla torni a quello di prima.'; campi(); adatta(); tutto(); messaggio = '';
    } else if (t.id === 'cad-esporta' && t.value) { const f = t.value; t.value = ''; esportaDisegno(f); }
    else if (t.id === 'cad-modello') {
      ricorda(); const n = perId(sel.n), vecchio = { ...n }; n.m = t.value; delete n.g;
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
    else if (t.classList.contains('reg-g')) impostaGuadagno(Number(t.closest('[data-r]').dataset.r), Number(t.value));
    else if (t.id === 'cad-campo') { s.campo = t.value; if (Number.isFinite(num(t.value))) $('#cad-segnale').value = s.segnale = String(daCampo(num(t.value))).replace('.', ','); }
    else if (t.dataset.k) { s[t.dataset.k] = t.value; if (t.dataset.k === 'segnale') $('#cad-campo').value = s.campo = ''; }
    else if (t.id === 'cad-metri' && s.fili.some(f => f.id === sel?.f)) s.fili.find(f => f.id === sel.f).m = t.value.trim() || '0';
    else return;
    if (prima) { ricorda(prima); prima = null; }
    disegna(); salva();
  });
  el.firstElementChild.tabIndex = -1; el.firstElementChild.style.outline = 'none';
  svg.addEventListener('pointerdown', () => el.firstElementChild.focus({ preventScroll: true }));
  el.firstElementChild.addEventListener('keydown', e => {
    if (e.target.matches('input,select,textarea')) return;
    if (['Delete', 'Backspace'].includes(e.key) && sel) { e.preventDefault(); $('#cad-elimina')?.click(); }
    else if (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $('#cad-annulla').click(); }
    else if (e.key === 'Escape') { sel = uscita = null; tutto(); }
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
  pannello(); campi(); adatta(); tutto();
  let largo = svg.clientWidth;
  new ResizeObserver(() => { const w = svg.clientWidth; if (!svg.isConnected || !w) return; if (Math.abs(w - largo) > 40) adatta(); largo = w; disegna(); }).observe(svg);
}
