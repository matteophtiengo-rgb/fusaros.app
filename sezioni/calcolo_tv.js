// Sezione "Calcolo impianto TV": livelli alle prese con derivatori in cascata (digitale terrestre).
// Calcolo nel browser; i dati inseriti restano su questo dispositivo.

import { DERIVATORI, opzioni, tabella } from './calcolo_tv_componenti.js';

// Centrale MBJ3r345U T2 (223615)
const CENTRALE = { uscitaMax: 120, guadagnoMax: 35, guadagnoMin: 15 };
const DATI = [
  ['segnale', 'Segnale antenna (dBµV)'], ['uscita', 'Uscita centrale (dBµV)'],
  ['cavo', 'Cavo: dB ogni 100 m'], ['presa', 'Perdita presa (dB)'],
  ['min', 'Minimo alla presa (dBµV)'], ['max', 'Massimo alla presa (dBµV)'],
  ['antenna', 'Cavo antenna-centrale (m)'], ['mux', 'Numero di mux'],
];
export const PREDEFINITI = () => ({
  segnale: 60, uscita: 78, cavo: 19, presa: 1, min: 55, max: 65, antenna: 5, mux: 8,
  piani: ['CD4-12', 'CD4-12'],
  prese: [[1, 10], [1, 12], [1, 15], [1, 18], [2, 16], [2, 19], [2, 22], [2, 25]],
});

const num = v => { const s = String(v ?? '').trim().replace(',', '.'); return s === '' ? NaN : Number(s); };

export function calcola(s) {
  const d = Object.fromEntries(DATI.map(([k]) => [k, num(s[k])]));
  const mancanti = DATI.filter(([k]) => !Number.isFinite(d[k])).map(([, l]) => l);
  if (mancanti.length) return { mancanti };
  const prese = s.prese.map(([p, m]) => {
    const i = num(p) - 1, metri = num(m), mod = DERIVATORI[s.piani[i]];
    if (!mod || !(metri >= 0)) return { esito: 'DATI' };
    const passaggi = s.piani.slice(0, i).reduce((t, n) => t + (DERIVATORI[n]?.[0] || 0), 0);
    const perdita = metri * d.cavo / 100 + passaggi + mod[1] + d.presa;
    const segnale = d.uscita - perdita;
    return { perdita, segnale, esito: segnale < d.min ? 'BASSO' : segnale > d.max ? 'ALTO' : 'OK' };
  });
  const piani = s.piani.map((n, i) => {
    const collegate = s.prese.filter(([p]) => num(p) === i + 1).length;
    return { collegate, troppe: !!DERIVATORI[n] && collegate > DERIVATORI[n][2] };
  });
  const perdite = prese.filter(p => p.esito !== 'DATI').map(p => p.perdita);
  const r = { prese, piani, ingresso: d.segnale - d.antenna * d.cavo / 100,
    utile: CENTRALE.uscitaMax - (d.mux > 2 ? 7.5 * Math.log10(d.mux - 1) : 0) };
  r.guadagno = d.uscita - r.ingresso;
  r.attenuatore = Math.max(0, CENTRALE.guadagnoMin - r.guadagno);
  if (perdite.length) { r.uscitaMin = d.min + Math.max(...perdite); r.uscitaMax = d.max + Math.min(...perdite); }
  r.linea = !perdite.length ? ['warn', 'Nessuna presa calcolata.']
    : r.uscitaMin > r.uscitaMax ? ['err', 'Differenza tra le prese troppo alta: cambia i derivatori (più attenuazione vicino alla centrale).']
    : piani.some(p => p.troppe) ? ['err', 'Troppe prese su un derivatore.']
    : prese.some(p => p.esito !== 'OK') ? ['err', 'Correggi le prese o l\'uscita della centrale.']
    : ['ok', 'Tutte le prese sono nei limiti.'];
  r.centrale = d.uscita > r.utile ? ['err', 'Uscita troppo alta per la centrale.']
    : r.guadagno > CENTRALE.guadagnoMax ? ['err', 'Guadagno insufficiente.']
    : r.guadagno < CENTRALE.guadagnoMin ? ['warn', `Segnale forte: serve un attenuatore da ${fmt(r.attenuatore)} dB.`]
    : ['ok', 'Centrale adeguata: regola il guadagno.'];
  return r;
}
const fmt = v => Number.isFinite(v) ? v.toLocaleString('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '–';

const CSS = `
.tv{display:flex;flex-direction:column;gap:var(--gap)}
.tv h2{margin:0 0 12px;color:var(--text)}
.tv .campi{grid-template-columns:repeat(auto-fill,minmax(min(100%,220px),1fr))}
.tv .campo{justify-content:flex-end}
.tv input,.tv select{min-height:var(--tap);width:100%;min-width:0;padding:0 12px;border-radius:var(--radius-s);border:1px solid var(--line-2);background:var(--card);color:var(--text)}
.tv-riga{display:grid;grid-template-columns:40px minmax(0,1.4fr) minmax(0,1fr) var(--tap);gap:8px;align-items:center;padding:8px 0;border-top:1px solid var(--line)}
.tv-riga>b{text-align:center}
.tv .tv-riga select{padding:0 6px}
@media (max-width:420px){.tv-riga{grid-template-columns:24px minmax(0,1.6fr) minmax(0,1fr) var(--tap);gap:6px}.tv-testa>b{font-size:0}.tv-testa>b::after{content:"n.";font-size:13px}}
.tv-riga small{grid-column:2/-1;color:var(--text-2)}
.tv-testa{border-top:0;font-size:13px;color:var(--text-2);padding-top:0}
.tv-azioni{margin-top:8px}
.tv-val{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,220px),1fr));gap:8px;margin:0}
.tv-val div{padding:12px;border:1px solid var(--line);border-radius:var(--radius-s);min-width:0}
.tv-val dt{font-size:13px;color:var(--text-2)} .tv-val dd{margin:0;font-weight:600;font-size:18px}
.tv .avviso{margin:0 0 8px}
.tv details summary{min-height:var(--tap);display:flex;align-items:center;cursor:pointer;font-weight:600}
.tv details ul{margin:0;padding-left:20px}
.tv details li{margin:6px 0}`;

// Tre viste: schema per piani, disegno libero e calcolo presa per presa (dati salvati separati).
export async function monta(el, ctx) {
  const K = 'fusaro-calcolo-tv-vista';
  let vista = 'schema';
  try { vista = localStorage.getItem(K) || vista; } catch {}
  el.innerHTML = `<div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:var(--gap)" role="group" aria-label="Tipo di calcolo">${[['schema', 'Piani'], ['cad', 'Disegno'], ['prese', 'Prese']].map(([v, l]) =>
    `<button type="button" class="btn" data-vista="${v}" style="flex:1 1 90px;justify-content:center;min-height:var(--tap)">${l}</button>`).join('')}</div><div id="tv-vista"></div>
    <details class="card tv-comp" style="margin-top:var(--gap)"><summary>Dati dei componenti Fracarro</summary><p class="sotto">Valori in banda TV 47-862 MHz, dalle schede tecniche.</p>${tabella()}</details>`;
  if (!document.getElementById('tv-css-comp')) {
    const st = document.createElement('style'); st.id = 'tv-css-comp';
    st.textContent = '.tv-comp summary{min-height:var(--tap);display:flex;align-items:center;cursor:pointer;font-weight:600}.tv-comp h3{margin:16px 0 8px;font-size:15px}.tv-comp table{width:100%;max-width:560px;border-collapse:collapse;font-size:14px}.tv-comp th,.tv-comp td{padding:8px 4px;text-align:right;border-bottom:1px solid var(--line)}.tv-comp th:first-child,.tv-comp td:first-child{text-align:left}.tv-comp small{display:block;color:var(--text-2)}';
    document.head.appendChild(st);
  }
  const barra = el.firstElementChild;
  const mostra = async () => {
    barra.querySelectorAll('button').forEach(b => { const si = b.dataset.vista === vista; b.setAttribute('aria-pressed', si); b.style.boxShadow = si ? 'inset 0 0 0 2px currentColor' : ''; b.style.fontWeight = si ? '700' : ''; });
    const q = el.querySelector('#tv-vista');
    if (vista === 'prese') await montaPrese(q, ctx);
    else if (vista === 'cad') await (await import('./calcolo_tv_cad.js')).monta(q, ctx);
    else await (await import('./calcolo_tv_schema.js')).monta(q, ctx);
  };
  barra.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    vista = b.dataset.vista; try { localStorage.setItem(K, vista); } catch {}
    mostra();
  });
  await mostra();
}

async function montaPrese(el, ctx) {
  const { esc, profilo } = ctx;
  const K = 'fusaro-calcolo-tv-' + (profilo?.id || 'anteprima');
  let s = PREDEFINITI();
  try { const x = JSON.parse(localStorage.getItem(K) || 'null'); if (x?.piani && x?.prese) s = { ...s, ...x }; } catch {}
  const salva = () => { try { localStorage.setItem(K, JSON.stringify(s)); } catch {} };

  if (!document.getElementById('tv-css')) {
    const st = document.createElement('style'); st.id = 'tv-css'; st.textContent = CSS; document.head.appendChild(st);
  }
  el.innerHTML = `<div class="tv">
    <p class="sotto" style="margin:0">Digitale terrestre, derivatori in cascata su una montante. I dati restano salvati su questo dispositivo.</p>
    <section class="card"><h2>Dati</h2><div class="campi">${DATI.map(([k, l]) =>
      `<div class="campo"><label for="tv-${k}">${l}</label><input id="tv-${k}" data-k="${k}" type="text" inputmode="decimal" value="${esc(String(s[k]))}"></div>`).join('')}</div></section>
    <section class="card"><h2>Derivatori (dal più vicino alla centrale)</h2><div id="tv-piani"></div>
      <div class="tv-azioni"><button type="button" class="btn" id="tv-piu-piano"><i class="ti ti-plus" aria-hidden="true"></i>Aggiungi derivatore</button></div></section>
    <section class="card"><h2>Prese</h2><div id="tv-prese"></div>
      <div class="tv-azioni"><button type="button" class="btn" id="tv-piu-presa"><i class="ti ti-plus" aria-hidden="true"></i>Aggiungi presa</button></div></section>
    <section class="card" aria-live="polite"><h2>Risultati</h2><div id="tv-ris"></div></section>
    <section class="card"><details><summary>Formule e termini</summary><ul>
      <li>Perdita cavo = metri × (dB ogni 100 m) / 100</li>
      <li>Perdita presa = cavo + passaggi precedenti + derivazione + presa</li>
      <li>Segnale alla presa = uscita centrale − perdita presa</li>
      <li>Ingresso centrale = segnale antenna − perdita cavo antenna</li>
      <li>Guadagno = uscita centrale − ingresso centrale</li>
      <li>Uscita minima = minimo alla presa + perdita massima</li>
      <li>Uscita massima = massimo alla presa + perdita minima</li>
      <li>Uscita utile = uscita di targa − 7,5 × log10(mux − 1)</li>
      <li><b>mux</b>: canale digitale che trasporta più programmi TV</li>
      <li><b>dB</b>: quanto il segnale aumenta o diminuisce</li>
      <li><b>dBµV</b>: livello del segnale in un punto (0 dBµV = 1 µV)</li>
      <li>Centrale MBJ3r345U T2: 35 dB, regolabile di 20 dB, uscita massima 120 dBµV. Chiudere l'ultimo derivatore con 75 ohm.</li>
    </ul></details></section></div>`;
  const $ = q => el.querySelector(q);

  function righe() {
    $('#tv-piani').innerHTML = s.piani.map((n, i) => `<div class="tv-riga"><b>${i + 1}</b>
      <select data-piano="${i}" aria-label="Modello del derivatore ${i + 1}" style="grid-column:2/4">${opzioni(n, 'der')}</select>
      <button type="button" class="btn btn-icona" data-via-piano="${i}" aria-label="Togli il derivatore ${i + 1}"${i === s.piani.length - 1 && s.piani.length > 1 ? '' : ' disabled style="visibility:hidden"'}><i class="ti ti-trash" aria-hidden="true"></i></button>
      <small id="tv-p${i}"></small></div>`).join('');
    $('#tv-prese').innerHTML = `<div class="tv-riga tv-testa"><b>Presa</b><span>Derivatore n.</span><span>Metri di cavo</span><span></span></div>` +
      s.prese.map(([p, m], i) => `<div class="tv-riga"><b>${i + 1}</b>
      <select data-presa="${i}" data-c="0" aria-label="Derivatore della presa ${i + 1}">${s.piani.map((n, j) => `<option value="${j + 1}"${j + 1 === Number(p) ? ' selected' : ''}>${j + 1} · ${n}</option>`).join('')}</select>
      <input data-presa="${i}" data-c="1" type="text" inputmode="decimal" value="${esc(String(m))}" aria-label="Metri di cavo della presa ${i + 1}">
      <button type="button" class="btn btn-icona" data-via-presa="${i}" aria-label="Togli la presa ${i + 1}"><i class="ti ti-trash" aria-hidden="true"></i></button>
      <small id="tv-e${i}"></small></div>`).join('');
  }
  const riquadro = ([t, testo]) => `<div class="avviso avviso-${t}"><i class="ti ti-${t === 'ok' ? 'circle-check' : t === 'err' ? 'alert-circle' : 'info-circle'}" aria-hidden="true"></i><p>${esc(testo)}</p></div>`;
  function risultati() {
    const r = calcola(s);
    el.querySelectorAll('.tv-riga small').forEach(x => x.textContent = '');
    if (r.mancanti) { $('#tv-ris').innerHTML = riquadro(['warn', 'Compila: ' + r.mancanti.join(', ') + '.']); return; }
    r.piani.forEach((p, i) => { $('#tv-p' + i).textContent = `${p.collegate} ${p.collegate === 1 ? 'presa collegata' : 'prese collegate'} su ${DERIVATORI[s.piani[i]][2]} ${DERIVATORI[s.piani[i]][2] === 1 ? 'uscita' : 'uscite'}${p.troppe ? ' · TROPPE' : ''}`; });
    r.prese.forEach((p, i) => {
      const x = $('#tv-e' + i);
      x.innerHTML = p.esito === 'DATI' ? '<span class="tag tag-warn">Dati mancanti</span>'
        : `<span class="tag ${p.esito === 'OK' ? 'tag-ok' : 'tag-warn'}">${p.esito}</span> ${fmt(p.segnale)} dBµV · perdita ${fmt(p.perdita)} dB`;
    });
    const v = [['Uscita minima', r.uscitaMin, 'dBµV'], ['Uscita massima', r.uscitaMax, 'dBµV'], ['Uscita utile centrale', r.utile, 'dBµV'],
      ['Ingresso centrale', r.ingresso, 'dBµV'], ['Guadagno necessario', r.guadagno, 'dB'], ['Attenuatore', r.attenuatore, 'dB']];
    $('#tv-ris').innerHTML = riquadro(r.linea) + riquadro(r.centrale) +
      `<dl class="tv-val">${v.map(([a, b, u]) => `<div><dt>${a}</dt><dd>${fmt(b)} ${u}</dd></div>`).join('')}</dl>`;
  }
  const tutto = () => { righe(); risultati(); salva(); };

  el.firstElementChild.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.k) s[t.dataset.k] = t.value;
    else if (t.dataset.presa) s.prese[t.dataset.presa][t.dataset.c] = t.value;
    else if (t.dataset.piano) { s.piani[t.dataset.piano] = t.value; return tutto(); }
    else return;
    risultati(); salva();
  });
  el.firstElementChild.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'tv-piu-piano') s.piani.push('CD4-12');
    else if (b.id === 'tv-piu-presa') s.prese.push([s.prese.at(-1)?.[0] || 1, '']);
    else if (b.dataset.viaPresa) s.prese.splice(Number(b.dataset.viaPresa), 1);
    else if (b.dataset.viaPiano) {
      s.piani.pop();
      s.prese.forEach(p => { if (Number(p[0]) > s.piani.length) p[0] = s.piani.length; });
    } else return;
    tutto();
  });
  righe(); risultati();
}
