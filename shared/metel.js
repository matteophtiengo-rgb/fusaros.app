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

export async function sezioneMetel(corpo, { sb, avviso, esc }) {
  const info = async () => { const r = await sb.from('metel_info').select('*').maybeSingle(); return r.error ? { errore: r.error } : r.data; };
  const fmt = n => Number(n || 0).toLocaleString('it-IT');
  async function disegna() {
    const i = await info();
    const stato = i && i.errore ? `<p class="msg err">${esc(/relation|does not exist|schema cache/i.test(i.errore.message) ? 'Va prima eseguito su Supabase lo script supabase/metel.sql.' : i.errore.message)}</p>`
      : i && i.articoli ? `<p><b>${fmt(i.articoli)}</b> articoli di <b>${fmt(Object.keys(i.sigle || {}).length)}</b> produttori · file ${esc(i.fonte || '')} del ${esc(i.aggiornato || '')} · caricato il ${esc(new Date(i.caricato).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' }))}</p>`
      : '<p>Catalogo non ancora caricato.</p>';
    corpo.innerHTML = `<div class="card"><h2 style="margin-top:0">Catalogo Metel</h2>${stato}
      <p class="sotto">Carica il file del listino Metel esportato dal gestionale (TXT, tracciato Metel, anche centinaia di MB). Sostituisce il catalogo attuale.
      In Commesse, <i>Listino materiale › Catalogo Metel</i>, la ricerca si fa sul server: niente da scaricare, anche da telefono.
      I prezzi restano nel database protetto, mai nel sito pubblico.</p>
      <div class="azioni"><label class="btn btn-pri"><i class="ti ti-file-import" aria-hidden="true"></i>Scegli il file TXT<input type="file" id="mt-file" accept=".txt,.TXT,text/plain" hidden></label></div>
      <div id="mt-stato" style="margin-top:12px"></div></div>`;
    corpo.querySelector('#mt-file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) prepara(f); };
  }
  const barra = (testo, frazione) => { const s = corpo.querySelector('#mt-stato'); s.innerHTML = `<p class="sotto" style="margin:0 0 6px">${testo}</p><div class="barra" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(frazione * 100)}"><span style="width:${(frazione * 100).toFixed(1)}%"></span></div>`; };

  // 1) primo passaggio: conto articoli e produttori, così si vede cosa si sta caricando
  async function prepara(file) {
    const sigle = {}, nomi = {}, visti = new Set(); let n = 0, scarti = 0;   // n = articoli distinti (stesso produttore e codice contano una volta)
    try {
      await leggiRighe(file, ln => { const r = rigaMetel(ln); if (!r) { if (ln.trim()) scarti++; return; } const k = r.sigla + '\u0001' + r.codice; if (visti.has(k)) return; visti.add(k); n++; sigle[r.sigla] = (sigle[r.sigla] || 0) + 1; if (!nomi[r.sigla] && r.fornitore) nomi[r.sigla] = r.fornitore; },
        f => barra(`Leggo il file… ${Math.round(f * 100)}%`, f));
    } catch (e) { corpo.querySelector('#mt-stato').innerHTML = `<p class="msg err">File non leggibile: ${esc(e.message)}</p>`; return; }
    if (!n) { corpo.querySelector('#mt-stato').innerHTML = '<p class="msg err">Nel file non ci sono articoli nel tracciato Metel.</p>'; return; }
    const data = new Date(file.lastModified || Date.now()).toLocaleDateString('it-IT');
    corpo.querySelector('#mt-stato').innerHTML = `<p>Nel file <b>${esc(file.name)}</b> (${data}) ci sono <b>${fmt(n)}</b> articoli di <b>${fmt(Object.keys(sigle).length)}</b> produttori${scarti ? ` (${fmt(scarti)} righe senza prezzo saltate)` : ''}.</p>
      <div class="azioni"><button type="button" class="btn btn-pri" id="mt-via"><i class="ti ti-upload" aria-hidden="true"></i>Carica nel database</button><button type="button" class="btn" id="mt-no">Annulla</button></div>`;
    corpo.querySelector('#mt-no').onclick = () => { corpo.querySelector('#mt-stato').innerHTML = ''; };
    corpo.querySelector('#mt-via').onclick = () => carica(file, { n, sigle, nomi, data });
  }

  // 2) svuoto e carico a blocchi (tre richieste per volta); la pagina resta sveglia e avvisa se la si chiude
  async function carica(file, m) {
    let lock = null; try { lock = await navigator.wakeLock?.request('screen'); } catch (e) {}
    const avvisoChiusura = e => { e.preventDefault(); e.returnValue = ''; };
    addEventListener('beforeunload', avvisoChiusura);
    const fine = () => { removeEventListener('beforeunload', avvisoChiusura); try { lock && lock.release(); } catch (e) {} };
    barra('Svuoto il catalogo precedente…', 0);
    let r = await sb.rpc('metel_svuota');
    if (r.error) { fine(); corpo.querySelector('#mt-stato').innerHTML = `<p class="msg err">${esc(r.error.message)}</p>`; return; }
    const BLOCCO = 1000, inVolo = new Set(); let blocco = new Map(), fatti = 0, errore = null;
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
      barra(`Carico gli articoli… ${fmt(fatti)} di ${fmt(m.n)}`, fatti / m.n);
    };
    try {
      await leggiRighe(file, async ln => { const x = rigaMetel(ln); if (!x) return; blocco.set(x.sigla + '\u0001' + x.codice, x); if (blocco.size >= BLOCCO) await spedisci(); }, () => {});
      await spedisci(); await Promise.all(inVolo); if (errore) throw errore;
      r = await sb.from('metel_info').upsert({ id: 1, articoli: m.n, aggiornato: m.data, fonte: file.name, sigle: m.sigle, nomi: m.nomi, caricato: new Date().toISOString() });
      if (r.error) throw r.error;
    } catch (e) { fine(); corpo.querySelector('#mt-stato').innerHTML = `<p class="msg err">Caricamento interrotto dopo ${fmt(fatti)} articoli: ${esc(e.message || e)}. Riprova: il catalogo viene ricaricato da capo.</p>`; return; }
    fine();
    avviso('ok', `Catalogo Metel caricato: ${fmt(m.n)} articoli.`);
    await disegna();
  }
  await disegna();
}
