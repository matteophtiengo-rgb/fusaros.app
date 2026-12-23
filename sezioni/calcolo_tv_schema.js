// Sezione "Calcolo impianto TV": schema per piani (montante, appartamenti, prese) e livelli in banda TV.
// Calcolo nel browser; i dati inseriti restano su questo dispositivo.

// nome: [perdita di passaggio dB, perdita di derivazione dB, uscite] in banda TV (schede Fracarro)
export const DERIVATORI = {
  'DE6-16': [5, 14, 6], 'DE6-20': [3, 19, 6], 'DE4-12': [3.9, 11.5, 4], 'DE4-22': [1, 21.8, 4],
  'CD4-12': [3.7, 12, 4], 'CD4-18': [1.5, 18, 4], 'CD2-10': [3, 10, 2], 'CD2-14': [1.5, 15, 2], 'CD1-14': [0.8, 14.5, 1],
};
// nome: [perdita dB, uscite] — senza uscita passante
export const PARTITORI = { PA2: [4, 2], PA3: [8, 3], PA4: [8.5, 4], PA6: [11, 6], PA8: [12.5, 8] };
const elemento = n => DERIVATORI[n] ? { perdita: DERIVATORI[n][1], passaggio: DERIVATORI[n][0], uscite: DERIVATORI[n][2] }
  : PARTITORI[n] ? { perdita: PARTITORI[n][0], uscite: PARTITORI[n][1], partitore: true } : null;
// Centrale MBJ3r345U T2 (223615)
const CENTRALE = { uscitaMax: 120, guadagnoMax: 35, guadagnoMin: 15 };
const DATI = [
  ['segnale', 'Segnale antenna (dBµV)'], ['uscita', 'Uscita centrale (dBµV)'],
  ['cavo', 'Cavo: dB ogni 100 m'], ['presa', 'Perdita presa (dB)'],
  ['min', 'Minimo alla presa (dBµV)'], ['max', 'Massimo alla presa (dBµV)'],
  ['mux', 'Numero di mux'],
];
const METRI = [
  ['antenna', 'Antenna → centrale'], ['dc', 'Centrale → ultimo piano'], ['dp', 'Tra un piano e l’altro'],
  ['da', 'Piano → appartamento'], ['dpr', 'Appartamento → presa'],
];
export const PREDEFINITI = () => ({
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
const nomePiano = (s, i) => i === s.piani.length - 1 ? 'Piano T' : 'Piano ' + (s.piani.length - 1 - i);

export function calcola(s) {
  const campi = [...DATI, ...METRI];
  const d = Object.fromEntries(campi.map(([k]) => [k, num(s[k])]));
  const mancanti = campi.filter(([k]) => !Number.isFinite(d[k]) || (METRI.some(m => m[0] === k) && d[k] < 0)).map(([, l]) => l);
  if (mancanti.length) return { mancanti };
  const errori = [];
  let passaggi = PARTITORI[s.scala]?.[0] || 0;
  const piani = s.piani.map((p, i) => {
    const piano = elemento(p.tipo), app = elemento(p.der), ultimo = i === s.piani.length - 1;
    const metri = d.dc + i * d.dp + d.da + d.dpr;
    const perdita = metri * d.cavo / 100 + passaggi + piano.perdita + app.perdita + d.presa;
    passaggi += piano.passaggio || 0;
    const segnale = d.uscita - perdita;
    if (piano.partitore && !ultimo) errori.push(`${nomePiano(s, i)}: ${p.tipo} non ha l’uscita passante, va solo all’ultimo piano in basso.`);
    if (p.app > piano.uscite) errori.push(`${nomePiano(s, i)}: ${p.app} appartamenti ma ${p.tipo} ha ${piano.uscite} uscite.`);
    if (p.prese > app.uscite) errori.push(`${nomePiano(s, i)}: ${p.prese} prese ma ${p.der} ha ${app.uscite} uscite.`);
    return { perdita, segnale, esito: segnale < d.min ? 'BASSO' : segnale > d.max ? 'ALTO' : 'OK' };
  });
  const perdite = piani.map(p => p.perdita);
  const r = { piani, ingresso: d.segnale - d.antenna * d.cavo / 100,
    utile: CENTRALE.uscitaMax - (d.mux > 2 ? 7.5 * Math.log10(d.mux - 1) : 0),
    totale: s.piani.reduce((t, p) => t + p.app * p.prese, 0),
    uscitaMin: d.min + Math.max(...perdite), uscitaMax: d.max + Math.min(...perdite) };
  r.guadagno = d.uscita - r.ingresso;
  r.attenuatore = Math.max(0, CENTRALE.guadagnoMin - r.guadagno);
  r.linea = errori.length ? ['err', errori.join(' ')]
    : r.uscitaMin > r.uscitaMax ? ['err', 'Differenza tra i piani troppo alta: cambia i derivatori di piano (più attenuazione in alto).']
    : piani.some(p => p.esito !== 'OK') ? ['err', 'Correggi i derivatori o l’uscita della centrale.']
    : ['ok', `Tutte le ${r.totale} prese sono nei limiti.`];
  r.centrale = d.uscita > r.utile ? ['err', 'Uscita troppo alta per la centrale.']
    : r.guadagno > CENTRALE.guadagnoMax ? ['err', 'Guadagno insufficiente.']
    : r.guadagno < CENTRALE.guadagnoMin ? ['warn', `Segnale forte: serve un attenuatore da ${fmt(r.attenuatore)} dB.`]
    : ['ok', 'Centrale adeguata: regola il guadagno.'];
  return r;
}

// ---- Schema in stile Fracarro: SVG disegnato sulla larghezza disponibile (niente scorrimento) ----
export function schema(s, r, W) {
  const c = W / 2, VARCO = 16;
  const colonne = W >= 780 ? 6 : W >= 520 ? 4 : 2, lato = colonne / 2, cw = (W - VARCO) / colonne;
  const out = [];
  const linea = d => out.push(`<path d="${d}"/>`);
  const testo = (x, y, t, a = 'middle', cl = '') => out.push(`<text x="${x}" y="${y}" text-anchor="${a}" class="${cl}">${t}</text>`);
  const box = (x, y, w, h) => out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}"/>`);
  const carico = (x, y) => linea(`M${x} ${y}v8M${x - 7} ${y + 8}h14`);
  // antenna e centrale
  linea(`M${c - 6} 30h40M${c + 4} 22v16M${c + 12} 23v14M${c + 20} 24v12M${c + 28} 25v10M${c - 6} 18q-12 12 0 24M${c} 30V92`);
  testo(c, 12, 'ELIKA 700'); testo(c + 6, 64, `${num(s.antenna)} m`, 'start');
  out.push(`<path class="tetto" d="M4 78H${W - 4}"/>`);
  box(c - 55, 92, 110, 38); testo(c, 108, 'MBJ3r345U T2'); testo(c, 123, `${fmt(num(s.uscita))} dBµV`, 'middle', 'piccolo');
  let y = 130;
  if (PARTITORI[s.scala]) {
    linea(`M${c} ${y}v16`); box(c - 12, y + 16, 24, 20); testo(c + 18, y + 30, `${s.scala} · più scale`, 'start'); y += 36;
  }
  s.piani.forEach((p, i) => {
    const e = elemento(p.tipo), a = elemento(p.der), ultimo = i === s.piani.length - 1;
    const n = Math.min(Math.max(p.app, 0), 12), righe = Math.max(1, Math.ceil(n / colonne));
    const by = y + 34;                                   // derivatore di piano
    linea(`M${c} ${y}V${by}`); testo(c + 6, y + 13, `${num(i ? s.dp : s.dc)} m`, 'start');
    box(c - 12, by, 24, 30); testo(c + 16, by - 4, p.tipo, 'start', 'forte');
    const inizio = by + 30 + 8 * lato, alto = 168;
    for (let k = 0; k < n; k++) {
      const riga = Math.floor(k / colonne), col = k % colonne, sx = col < lato;
      const x = col * cw + cw / 2 + (sx ? 0 : VARCO);
      const bus = by + 8 + riga * alto + (sx ? lato - 1 - col : col - lato) * 8 + (riga ? 26 : 0);
      const ay = inizio + riga * alto + 74;              // derivatore dell'appartamento
      const uscita = c + (sx ? -12 : 12), giro = c + (sx ? -5 : 5);
      linea(riga ? `M${giro} ${by + 30}V${bus}H${x}V${ay - 10}` : `M${uscita} ${bus}H${x}V${ay - 10}`);
      testo(x + 4, inizio + riga * alto + 28, `${num(s.da)} m`, 'start', 'piccolo');
      const m = Math.min(Math.max(p.prese, 0), 8), dx = Math.min(cw / 2 - 12, 52);
      const file = Math.ceil(m / 2);
      for (let j = 0; j < m; j++) {
        const px = x + (j % 2 ? dx : -dx), fila = Math.floor(j / 2);
        const py = file < 2 ? ay : ay - 26 + fila * (52 / (file - 1));
        linea(`M${x + (j % 2 ? 9 : -9)} ${ay}L${x + (j % 2 ? 22 : -22)} ${py}H${px + (j % 2 ? -8 : 8)}`);
        out.push(`<circle cx="${px}" cy="${py}" r="8"/>`); linea(`M${px - 8} ${py}h16`);
      }
      box(x - 9, ay - 10, 18, 20);
      if (a.passaggio !== undefined) carico(x, ay + 10);
      testo(x, ay + 48, `${p.der} · ${num(s.dpr)} m`, 'middle', 'piccolo');
      testo(x, ay + 64, `${fmt(r.piani[i].segnale)} dBµV`, 'middle', r.piani[i].esito === 'OK' ? 'ok' : 'no');
    }
    if (p.app > n) testo(c, inizio + righe * alto + 4, `+ altri ${p.app - n} appartamenti`, 'middle', 'piccolo');
    const fondo = inizio + righe * alto + 14;
    if (!ultimo) linea(`M${c} ${by + 30}V${fondo}`);
    else if (!e.partitore) { linea(`M${c} ${by + 30}v14`); carico(c, by + 44); }
    const libere = e.uscite - p.app;
    if (libere > 0) testo(c - 18, by - 4, `${libere} libere: 75 Ω`, 'end', 'piccolo');
    out.push(`<path class="solaio" d="M4 ${fondo}H${W - 4}"/>`); testo(6, fondo - 7, nomePiano(s, i), 'start', 'forte');
    y = fondo;
  });
  const H = y + 10;
  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Schema di distribuzione: ${s.piani.length} piani, ${r.totale} prese">${out.join('')}</svg>`;
}

const CSS = `
.tv{display:flex;flex-direction:column;gap:var(--gap)}
.tv h2{margin:0 0 12px;color:var(--text)}
.tv .campi{grid-template-columns:repeat(auto-fill,minmax(min(100%,220px),1fr))}
.tv .campo{justify-content:flex-end}
.tv input,.tv select{min-height:var(--tap);width:100%;min-width:0;padding:0 12px;border-radius:var(--radius-s);border:1px solid var(--line-2);background:var(--card);color:var(--text)}
.tv-sch{width:100%;min-width:0;overflow:hidden}
.tv-sch svg{display:block;max-width:100%;height:auto;margin:0 auto;fill:none;stroke:var(--text);stroke-width:1.3}
.tv-sch text{stroke:var(--card);stroke-width:3px;paint-order:stroke;fill:var(--text);font-size:12px}
.tv-sch text.piccolo{font-size:11px} .tv-sch text.forte,.tv-sch text.ok,.tv-sch text.no{font-weight:700}
.tv-sch text.ok{fill:var(--ok,#1e7d46)} .tv-sch text.no{fill:var(--err,#c0392b)}
.tv-sch .tetto{stroke-width:4} .tv-sch .solaio{stroke-width:3;stroke:var(--text-2)}
.tv-piano{border-top:1px solid var(--line);padding:12px 0}
.tv-piano header{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}
.tv-piano .campi{grid-template-columns:repeat(auto-fill,minmax(min(100%,130px),1fr))}
.tv-piano p{margin:8px 0 0}
.tv-azioni{margin-top:8px}
.tv-val{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,220px),1fr));gap:8px;margin:0}
.tv-val div{padding:12px;border:1px solid var(--line);border-radius:var(--radius-s);min-width:0}
.tv-val dt{font-size:13px;color:var(--text-2)} .tv-val dd{margin:0;font-weight:600;font-size:18px}
.tv .avviso{margin:0 0 8px}
.tv details summary{min-height:var(--tap);display:flex;align-items:center;cursor:pointer;font-weight:600}
.tv details ul{margin:0;padding-left:20px}
.tv details li{margin:6px 0}`;

export async function monta(el, ctx) {
  const { esc, profilo } = ctx;
  const K = 'fusaro-calcolo-tv2-' + (profilo?.id || 'anteprima');
  let s = PREDEFINITI();
  try { const x = JSON.parse(localStorage.getItem(K) || 'null'); if (x?.piani?.every(p => elemento(p.tipo) && elemento(p.der))) s = { ...s, ...x }; } catch {}
  const salva = () => { try { localStorage.setItem(K, JSON.stringify(s)); } catch {} };

  if (!document.getElementById('tv-css-schema')) {
    const st = document.createElement('style'); st.id = 'tv-css-schema'; st.textContent = CSS; document.head.appendChild(st);
  }
  const campo = ([k, l]) => `<div class="campo"><label for="tv-${k}">${l}</label><input id="tv-${k}" data-k="${k}" type="text" inputmode="decimal" value="${esc(String(s[k]))}"></div>`;
  el.innerHTML = `<div class="tv">
    <p class="sotto" style="margin:0">Digitale terrestre: montante, derivatori di piano, appartamenti e prese. I dati restano salvati su questo dispositivo.</p>
    <section class="card"><h2>Schema di distribuzione</h2><div id="tv-schema" class="tv-sch"></div>
      <p class="sotto">⊥ sotto il derivatore = chiusura 75 ohm. Schema di massima: non sostituisce il progetto.</p></section>
    <section class="card"><h2>Piani (dall’alto)</h2><div id="tv-piani"></div>
      <div class="tv-azioni"><button type="button" class="btn" id="tv-piu-piano"><i class="ti ti-plus" aria-hidden="true"></i>Aggiungi piano</button></div></section>
    <section class="card"><h2>Lunghezze cavo (m)</h2><div class="campi">${METRI.map(campo).join('')}</div></section>
    <section class="card"><h2>Dati</h2><div class="campi">${DATI.map(campo).join('')}
      <div class="campo"><label for="tv-scala">Partitore dopo la centrale (più scale)</label><select id="tv-scala"><option value="">Nessuno</option>${Object.entries(PARTITORI).map(([k, [p, u]]) => `<option value="${k}"${k === s.scala ? ' selected' : ''}>${k} · ${u} vie · ${fmt(p)} dB</option>`).join('')}</select></div></div></section>
    <section class="card" aria-live="polite"><h2>Risultati</h2><div id="tv-ris"></div></section>
    <section class="card"><details><summary>Formule e termini</summary><ul>
      <li>Perdita cavo = metri × (dB ogni 100 m) / 100</li>
      <li>Perdita presa = cavo + passaggi dei piani sopra + derivazione di piano + derivazione appartamento + presa</li>
      <li>Segnale alla presa = uscita centrale − perdita presa</li>
      <li>Ingresso centrale = segnale antenna − perdita cavo antenna</li>
      <li>Guadagno = uscita centrale − ingresso centrale</li>
      <li>Uscita minima = minimo alla presa + perdita massima</li>
      <li>Uscita massima = massimo alla presa + perdita minima</li>
      <li>Uscita utile = uscita di targa − 7,5 × log10(mux − 1)</li>
      <li><b>Derivatore</b>: preleva segnale per le uscite e lo lascia proseguire</li>
      <li><b>Partitore</b>: divide il segnale in parti uguali, senza uscita passante</li>
      <li><b>mux</b>: canale digitale che trasporta più programmi TV</li>
      <li><b>dB</b>: quanto il segnale aumenta o diminuisce</li>
      <li><b>dBµV</b>: livello del segnale in un punto (0 dBµV = 1 µV)</li>
      <li>Centrale MBJ3r345U T2: 35 dB, regolabile di 20 dB, uscita massima 120 dBµV. Chiudere con 75 ohm le uscite libere e la fine della montante.</li>
    </ul></details></section></div>`;
  const $ = q => el.querySelector(q);
  const scelta = (i, c, label, opzioni, v) => `<div class="campo"><label for="tv-${c}-${i}">${label}</label><select id="tv-${c}-${i}" data-i="${i}" data-c="${c}">${opzioni.map(o => `<option${String(o) === String(v) ? ' selected' : ''}>${o}</option>`).join('')}</select></div>`;
  const fino = n => Array.from({ length: n }, (_, i) => i + 1);

  function righe() {
    $('#tv-piani').innerHTML = s.piani.map((p, i) => `<div class="tv-piano"><header><b>${nomePiano(s, i)}</b>
      <button type="button" class="btn btn-icona" data-via="${i}" aria-label="Togli ${nomePiano(s, i)}"${s.piani.length > 1 ? '' : ' disabled style="visibility:hidden"'}><i class="ti ti-trash" aria-hidden="true"></i></button></header>
      <div class="campi">${scelta(i, 'tipo', 'Di piano', [...Object.keys(DERIVATORI), ...Object.keys(PARTITORI)], p.tipo)}
      ${scelta(i, 'app', 'Appartamenti', fino(12), p.app)}
      ${scelta(i, 'der', 'In appartamento', [...Object.keys(DERIVATORI), ...Object.keys(PARTITORI)], p.der)}
      ${scelta(i, 'prese', 'Prese per app.', fino(8), p.prese)}</div><p id="tv-e${i}"></p></div>`).join('');
  }
  const riquadro = ([t, testo]) => `<div class="avviso avviso-${t}"><i class="ti ti-${t === 'ok' ? 'circle-check' : t === 'err' ? 'alert-circle' : 'info-circle'}" aria-hidden="true"></i><p>${esc(testo)}</p></div>`;
  function disegna(r = calcola(s)) {
    const x = $('#tv-schema'); if (!x) return;
    const W = Math.max(280, Math.min(960, Math.floor(x.clientWidth)));
    x.innerHTML = r.mancanti ? '<p class="sotto">Compila i dati per vedere lo schema.</p>' : schema(s, r, W);
  }
  function risultati() {
    const r = calcola(s);
    disegna(r);
    s.piani.forEach((_, i) => { const x = $('#tv-e' + i); x.innerHTML = r.mancanti ? '' : `<span class="tag ${r.piani[i].esito === 'OK' ? 'tag-ok' : 'tag-warn'}">${r.piani[i].esito}</span> ${fmt(r.piani[i].segnale)} dBµV alla presa · perdita ${fmt(r.piani[i].perdita)} dB`; });
    if (r.mancanti) { $('#tv-ris').innerHTML = riquadro(['warn', 'Compila: ' + r.mancanti.join(', ') + '.']); return; }
    const v = [['Uscita minima', r.uscitaMin, 'dBµV'], ['Uscita massima', r.uscitaMax, 'dBµV'], ['Uscita utile centrale', r.utile, 'dBµV'],
      ['Ingresso centrale', r.ingresso, 'dBµV'], ['Guadagno necessario', r.guadagno, 'dB'], ['Attenuatore', r.attenuatore, 'dB']];
    $('#tv-ris').innerHTML = riquadro(r.linea) + riquadro(r.centrale) +
      `<dl class="tv-val">${v.map(([a, b, u]) => `<div><dt>${a}</dt><dd>${fmt(b)} ${u}</dd></div>`).join('')}</dl>`;
  }
  const tutto = () => { righe(); risultati(); salva(); };

  el.firstElementChild.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.k) s[t.dataset.k] = t.value;
    else if (t.id === 'tv-scala') s.scala = t.value;
    else if (t.dataset.c) s.piani[t.dataset.i][t.dataset.c] = ['app', 'prese'].includes(t.dataset.c) ? Number(t.value) : t.value;
    else return;
    risultati(); salva();
  });
  el.firstElementChild.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'tv-piu-piano') s.piani.unshift({ ...s.piani[0], tipo: elemento(s.piani[0].tipo).partitore ? 'DE6-20' : s.piani[0].tipo });
    else if (b.dataset.via) s.piani.splice(Number(b.dataset.via), 1);
    else return;
    tutto();
  });
  righe(); risultati();
  let largo = $('#tv-schema').clientWidth;
  new ResizeObserver(() => { const x = $('#tv-schema'); if (x && x.clientWidth && x.clientWidth !== largo) { largo = x.clientWidth; disegna(); } }).observe($('#tv-schema'));
}
