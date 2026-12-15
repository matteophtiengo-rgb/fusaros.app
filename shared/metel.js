// Catalogo Metel: l'amministratore carica il file TXT del gestionale (tracciato Metel) nella tabella public.metel.
// Commesse lo cerca dal server (funzioni cerca_metel e metel_per_codici), senza scaricare il catalogo.
// La lettura delle righe è la stessa di Commesse (lsTxtRec): stessi codici, prezzi al pezzo, sconto e netto.

const pn = x => { if (x == null || x === '') return null; const t = String(x).trim().replace(/\./g, (m, i, a) => (/,/.test(a) ? '' : m)).replace(',', '.'); const v = parseFloat(t); return isNaN(v) ? null : v; };
const f3 = n => String(Math.round(n * 1000) / 1000).replace('.', ',');

// Una riga del file → articolo (null se non è un articolo valido)
export function rigaMetel(ln) {
  if (ln.length < 200) return null;
  const nz = (a, b) => { const n = pn(ln.slice(a, b).trim()); return n == null ? 0 : n; };
  const per = Math.max(1, Math.round(nz(242, 247)) || 1);
  const lst = nz(112, 121) / per, net = nz(147, 156) / per;
  if (!(lst > 0 || net > 0)) return null;
  const sigla = ln.slice(83, 86).trim().toUpperCase();
  const codice = ln.slice(171, 189).trim() || (sigla + ln.slice(58, 73).trim());
  const um = ln.slice(89, 91).trim().toLowerCase();
  const sc = ln.slice(121, 126).trim().replace(/^0+(?=\d)/, '');
  return {
    sigla, codice, descrizione: ln.slice(13, 53).trim().replace(/\s+/g, ' '), um: um === 'm2' ? 'mq' : um,
    listino: lst ? f3(lst) : '', sconto: sc === '0,00' || sc === '00,00' ? '' : sc,
    costo: f3(net || lst * (1 - (pn(sc) || 0) / 100)), fornitore: ln.slice(190, 210).trim(), ean: ln.slice(156, 169).trim(),
  };
}

async function leggiRighe(file, suRiga, suAvanzamento) {
  const rd = file.stream().getReader(), dec = new TextDecoder('latin1');
  let coda = '', letti = 0, ultimo = 0;
  for (;;) {
    const { done, value } = await rd.read(); if (done) break;
    letti += value.length;
    const parti = (coda + dec.decode(value, { stream: true })).split(/\r?\n/); coda = parti.pop();
    for (const ln of parti) await suRiga(ln);
    if (letti - ultimo > 2e6) { ultimo = letti; suAvanzamento(letti / file.size); await new Promise(r => setTimeout(r)); }
  }
  if (coda) await suRiga(coda);
  suAvanzamento(1);
}

const MARCHE_BASE = ['VIW', 'BTI', 'GEW', 'ABB', 'SNR', 'HAG', 'FIN', 'LEG', 'PIR', 'FF2', 'FF3', 'FF4', 'FF5', 'IBO', 'ARN', 'PAL', 'OBO', 'WAG', 'CEM', 'SIE'];

// Comprime una marca (righe nel formato di Commesse) e la carica nel bucket privato 'metel'
async function caricaFile(sb, sigla, righe) {
  const testo = righe.join('\n');
  const flusso = new Blob([testo]).stream().pipeThrough(new CompressionStream('gzip'));
  const gz = await new Response(flusso).blob();
  for (let t = 0; t < 4; t++) {
    const { error } = await sb.storage.from('metel').upload(sigla.replace(/[^A-Za-z0-9&._-]/g, '_') + '.tsv.gz', gz, { upsert: true, contentType: 'application/gzip' });
    if (!error) return gz.size;
    if (t === 3) throw error;
    await new Promise(ok => setTimeout(ok, 1500 * (t + 1)));
  }
}
const riga = x => [x.sigla, x.codice, x.descrizione, x.um, x.listino, x.sconto, x.costo, x.fornitore].join('\t');

export async function sezioneMetel(corpo, { sb, avviso, esc }) {
  const info = async () => { const r = await sb.from('metel_info').select('*').maybeSingle(); return r.error ? { errore: r.error } : r.data; };
  const fmt = n => Number(n || 0).toLocaleString('it-IT');
  let attuale = null;
  async function disegna() {
    const i = attuale = await info();
    const inDb = i && Array.isArray(i.in_db) ? i.in_db : [];
    const nDb = i && i.sigle ? inDb.reduce((s, k) => s + (i.sigle[k] || 0), 0) : 0;
    const stato = i && i.errore ? `<p class="msg err">${esc(/relation|does not exist|schema cache|column/i.test(i.errore.message) ? 'Va prima eseguito su Supabase lo script supabase/metel.sql.' : i.errore.message)}</p>`
      : i && i.articoli ? `<p><b>${fmt(i.articoli)}</b> articoli di <b>${fmt(Object.keys(i.sigle || {}).length)}</b> produttori · file ${esc(i.fonte || '')} del ${esc(i.aggiornato || '')}<br>
          ${inDb.length ? `Nel database (ricerca immediata): <b>${fmt(inDb.length)}</b> marche, ${fmt(nDb)} articoli${i.file_ok ? ' · le altre si aprono dal file della marca quando servono' : ''}.` : 'Tutte le marche sono nel database.'}</p>`
      : '<p>Catalogo non ancora caricato.</p>';
    corpo.innerHTML = `<div class="card"><h2 style="margin-top:0">Catalogo Metel</h2>${stato}
      <p class="sotto">Carica il file del listino Metel esportato dal gestionale (TXT, tracciato Metel). Scegli le marche che usate: vanno nel database e si cercano subito.
      Tutte le marche restano comunque disponibili: in Commesse, scegliendo una marca diversa o scrivendo un suo codice, il programma apre il file di quella marca (1–2 secondi la prima volta).
      I prezzi restano protetti, mai nel sito pubblico.</p>
      <div class="azioni"><label class="btn btn-pri"><i class="ti ti-file-import" aria-hidden="true"></i>Scegli il file TXT<input type="file" id="mt-file" accept=".txt,.TXT,text/plain" hidden></label></div>
      <div id="mt-stato" style="margin-top:12px"></div></div>`;
    corpo.querySelector('#mt-file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) prepara(f); };
  }
  const barra = (testo, frazione) => { const s = corpo.querySelector('#mt-stato'); s.innerHTML = `<p class="sotto" style="margin:0 0 6px">${testo}</p><div class="barra" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(frazione * 100)}"><span style="width:${(frazione * 100).toFixed(1)}%"></span></div>`; };

  // Marche già usate nel listino di Commesse (codici che iniziano con la sigla)
  async function marcheUsate(sigle) {
    const usate = new Set();
    try {
      for (let da = 0; ; da += 1000) {
        const r = await sb.from('documenti_app').select('dati').eq('app', 'commesse').eq('percorso', 'team/archivio/listino').range(da, da + 999);
        if (r.error || !r.data) break;
        r.data.forEach(x => { const d = x.dati || {}; [d.cod, ...((d.comp || []).map(c => c.cod))].forEach(c => { const s = String(c || '').trim().slice(0, 3).toUpperCase(); if (sigle[s]) usate.add(s); }); });
        if (r.data.length < 1000) break;
      }
    } catch (e) {}
    return usate;
  }

  // 1) lettura: conto articoli per marca, poi scelgo le marche da tenere nel database
  async function prepara(file) {
    const sigle = {}, nomi = {}, visti = new Set(); let n = 0, scarti = 0;
    try {
      await leggiRighe(file, ln => { const r = rigaMetel(ln); if (!r) { if (ln.trim()) scarti++; return; } const k = r.sigla + '\u0001' + r.codice; if (visti.has(k)) return; visti.add(k); n++; sigle[r.sigla] = (sigle[r.sigla] || 0) + 1; if (!nomi[r.sigla] && r.fornitore) nomi[r.sigla] = r.fornitore; },
        f => barra(`Leggo il file… ${Math.round(f * 100)}%`, f));
    } catch (e) { corpo.querySelector('#mt-stato').innerHTML = `<p class="msg err">File non leggibile: ${esc(e.message)}</p>`; return; }
    visti.clear();
    if (!n) { corpo.querySelector('#mt-stato').innerHTML = '<p class="msg err">Nel file non ci sono articoli nel tracciato Metel.</p>'; return; }
    barra('Controllo le marche già usate nel listino…', 1);
    const usate = await marcheUsate(sigle);
    const prima = new Set(attuale && Array.isArray(attuale.in_db) ? attuale.in_db : []);
    const scelte = new Set([...MARCHE_BASE, ...usate, ...prima].filter(s => sigle[s]));
    const elenco = Object.keys(sigle).sort((a, b) => (scelte.has(b) - scelte.has(a)) || sigle[b] - sigle[a]);
    const data = new Date(file.lastModified || Date.now()).toLocaleDateString('it-IT');
    corpo.querySelector('#mt-stato').innerHTML = `<p>Nel file <b>${esc(file.name)}</b> (${data}) ci sono <b>${fmt(n)}</b> articoli di <b>${fmt(elenco.length)}</b> produttori${scarti ? ` (${fmt(scarti)} righe senza prezzo saltate)` : ''}.</p>
      <p class="sotto" style="margin:0 0 6px">Marche da tenere nel database (già spuntate: quelle usate nel listino${prima.size ? ', quelle scelte l’altra volta' : ''} e le più comuni). Le altre restano nei file per marca.</p>
      <input type="search" id="mt-cerca" placeholder="Cerca una marca…" style="width:100%;margin-bottom:6px">
      <div id="mt-marche" style="max-height:320px;overflow:auto;border:1px solid var(--line-2,#ddd);border-radius:10px;padding:6px 10px">
        ${elenco.map(s => `<label class="chk" style="display:flex;gap:8px;align-items:center;padding:4px 0" data-nome="${esc((s + ' ' + (nomi[s] || '')).toLowerCase())}"><input type="checkbox" value="${esc(s)}" ${scelte.has(s) ? 'checked' : ''}><span><b>${esc(s)}</b> ${esc(nomi[s] || '')} <span class="sotto">· ${fmt(sigle[s])}</span></span></label>`).join('')}</div>
      <p class="sotto" id="mt-somma" style="margin:6px 0"></p>
      <div class="azioni"><button type="button" class="btn btn-pri" id="mt-via"><i class="ti ti-upload" aria-hidden="true"></i>Carica</button><button type="button" class="btn" id="mt-no">Annulla</button></div>`;
    const box = corpo.querySelector('#mt-marche');
    const somma = () => { const s = [...box.querySelectorAll('input:checked')].map(x => x.value); corpo.querySelector('#mt-somma').textContent = `Nel database: ${fmt(s.length)} marche, ${fmt(s.reduce((a, k) => a + sigle[k], 0))} articoli · nei file: tutte le ${fmt(elenco.length)} marche.`; };
    box.addEventListener('change', somma); somma();
    corpo.querySelector('#mt-cerca').oninput = e => { const q = e.target.value.trim().toLowerCase(); box.querySelectorAll('label').forEach(l => { l.hidden = q && !l.dataset.nome.includes(q); }); };
    corpo.querySelector('#mt-no').onclick = () => { corpo.querySelector('#mt-stato').innerHTML = ''; };
    corpo.querySelector('#mt-via').onclick = () => carica(file, { n, sigle, nomi, data, inDb: new Set([...box.querySelectorAll('input:checked')].map(x => x.value)) });
  }

  // 2) caricamento: marche scelte nel database (a blocchi), tutte le marche nei file compressi
  async function carica(file, m) {
    let lock = null; try { lock = await navigator.wakeLock?.request('screen'); } catch (e) {}
    const avvisoChiusura = e => { e.preventDefault(); e.returnValue = ''; };
    addEventListener('beforeunload', avvisoChiusura);
    const fine = () => { removeEventListener('beforeunload', avvisoChiusura); try { lock && lock.release(); } catch (e) {} };
    const totDb = [...m.inDb].reduce((a, k) => a + (m.sigle[k] || 0), 0);
    barra('Svuoto il catalogo precedente…', 0);
    let r = await sb.rpc('metel_svuota');
    if (r.error) { fine(); corpo.querySelector('#mt-stato').innerHTML = `<p class="msg err">${esc(r.error.message)}</p>`; return; }
    const BLOCCO = 1000, inVolo = new Set(); let blocco = new Map(), fatti = 0, errore = null;
    const perMarca = new Map();   // sigla -> Map(codice -> riga): tutte le marche, per i file
    const invia = async righe => {
      for (let tentativo = 0; tentativo < 4; tentativo++) {
        const { error } = await sb.from('metel').upsert(righe, { onConflict: 'sigla,codice', returning: 'minimal' });
        if (!error) { fatti += righe.length; return; }
        if (tentativo === 3) throw error;
        await new Promise(ok => setTimeout(ok, 1500 * (tentativo + 1)));
      }
    };
    const spedisci = async () => {
      if (!blocco.size) return;
      const righe = [...blocco.values()]; blocco = new Map();
      const p = invia(righe).catch(e => { errore = errore || e; }).finally(() => inVolo.delete(p));
      inVolo.add(p);
      if (inVolo.size >= 3) await Promise.race(inVolo);
      if (errore) throw errore;
      barra(`Carico nel database le marche scelte… ${fmt(fatti)} di ${fmt(totDb)}`, totDb ? fatti / totDb * 0.6 : 0);
    };
    try {
      await leggiRighe(file, async ln => {
        const x = rigaMetel(ln); if (!x) return;
        let mm = perMarca.get(x.sigla); if (!mm) perMarca.set(x.sigla, mm = new Map()); mm.set(x.codice, riga(x));
        if (!m.inDb.has(x.sigla)) return;
        blocco.set(x.sigla + '\u0001' + x.codice, x); if (blocco.size >= BLOCCO) await spedisci();
      }, () => {});
      await spedisci(); await Promise.all(inVolo); if (errore) throw errore;
      // file per marca (tutte), tre per volta
      const marche = [...perMarca.keys()]; let k = 0, peso = 0;
      const lavora = async () => { while (k < marche.length) { const s = marche[k++]; peso += await caricaFile(sb, s, [...perMarca.get(s).values()]); perMarca.delete(s); barra(`Preparo i file per marca… ${fmt(k)} di ${fmt(marche.length)}`, 0.6 + 0.4 * k / marche.length); } };
      await Promise.all([lavora(), lavora(), lavora()]);
      r = await sb.from('metel_info').upsert({ id: 1, articoli: m.n, aggiornato: m.data, fonte: file.name, sigle: m.sigle, nomi: m.nomi, in_db: [...m.inDb].sort(), file_ok: true, caricato: new Date().toISOString() });
      if (r.error) throw r.error;
      fine();
      avviso('ok', `Catalogo Metel caricato: ${fmt(totDb)} articoli nel database (${fmt(m.inDb.size)} marche), tutte le marche nei file (${(peso / 1048576).toFixed(1).replace('.', ',')} MB).`);
    } catch (e) { fine(); corpo.querySelector('#mt-stato').innerHTML = `<p class="msg err">Caricamento interrotto: ${esc(e.message || e)}. Riprova: il catalogo viene ricaricato da capo.</p>`; return; }
    await disegna();
  }
  await disegna();
}
