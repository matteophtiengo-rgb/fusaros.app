// Backup unico di tutte le app: un solo file con tutti i dati dell'archivio centrale (Commesse, FV, Quadri e cavi con i
// disegni TV, Domotica, Luci, clienti/indirizzi/lavori/impresa). Lo usa la pagina Backup e ripristino della pagina iniziale.
// Copie automatiche: una al giorno, la prima volta che un amministratore apre il portale, nell'archivio file (cartella backup/).
const TIPO = 'fusaro-completo';
export const APPS = [['commesse', 'Commesse', 'folders'], ['fv', 'Impianti FV', 'solar-panel'], ['cavi', 'Quadri e cavi, con i disegni TV', 'plug'],
  ['pulsantiere', 'Domotica', 'device-tablet'], ['luci', 'Progettazione luci', 'bulb'], ['archivio', 'Clienti, indirizzi, lavori, impresa', 'address-book']];
const NOMI = Object.fromEntries(APPS.map(a => [a[0], a[1]]));
const TIENI = 14, CARTELLA = 'backup';
// dati di servizio che non vanno copiati né ripristinati: accessi in corso ed elenco delle vecchie copie di Commesse
const DI_SERVIZIO = p => /^team\/(auth|backup)(\/|$)/.test(p);
const serve = r => !DI_SERVIZIO(r.percorso) && !(r.app === 'commesse' && r.percorso === 'team' && ['backup', 'auth'].includes(r.id));
const stabile = o => Array.isArray(o) ? '[' + o.map(stabile).join(',') + ']' : o && typeof o === 'object' ? '{' + Object.keys(o).sort().map(k => JSON.stringify(k) + ':' + stabile(o[k])).join(',') + '}' : JSON.stringify(o ?? null);
const chiave = r => r.app + '|' + r.percorso + '|' + r.id;
const oggi = () => new Date().toLocaleDateString('sv-SE');
const peso = b => b > 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
const err = e => { if (e) throw new Error(e.message || String(e)); };

async function righe(sb, passo) {
  const out = [];
  for (let da = 0; ; da += 1000) {
    const { data, error } = await sb.from('documenti_app').select('app,percorso,id,dati').order('app').order('percorso').order('id').range(da, da + 999);
    err(error); out.push(...data); passo?.(out.length);
    if (data.length < 1000) break;
  }
  return out.filter(serve);
}
export async function creaCopia(sb, passo) {
  const r = await righe(sb, passo), conta = {};
  r.forEach(x => conta[x.app] = (conta[x.app] || 0) + 1);
  return { tipo: TIPO, versione: 1, data: new Date().toISOString(), conta, righe: r };
}
const comprimi = t => new Response(new Blob([t]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
const espandi = b => new Response(b.stream().pipeThrough(new DecompressionStream('gzip'))).text();
export function scarica(blob, nome) {
  const a = document.createElement('a'), u = URL.createObjectURL(blob); a.href = u; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 60000);
}

// ---------- Allegati (foto, PDF, planimetrie) ----------
async function elencoFile(sb) {
  const out = [];
  for (const [app] of APPS) {
    for (let da = 0; ; da += 1000) {
      const { data, error } = await sb.storage.from('allegati').list(app, { limit: 1000, offset: da, sortBy: { column: 'name', order: 'asc' } });
      err(error); (data || []).filter(f => f.id !== null).forEach(f => out.push({ nome: app + '/' + f.name, peso: f.metadata?.size || 0, tipo: f.metadata?.mimetype || '' }));
      if (!data || data.length < 1000) break;
    }
  }
  return out;
}
async function zip() {
  if (!window.JSZip) await new Promise((ok, ko) => { const s = document.createElement('script'); s.src = new URL('./vendor/jszip.min.js', import.meta.url).href; s.onload = ok; s.onerror = () => ko(new Error('libreria zip non caricata')); document.head.appendChild(s); });
  return window.JSZip;
}

// ---------- Copie automatiche nell'archivio ----------
// Si attivano solo dopo lo script del database: prima la cartella backup/ sarebbe leggibile anche dagli altri utenti interni.
export async function copieAttive(sb) { const { data, error } = await sb.rpc('versione_archivio'); return !error && Number(data) >= 51; }
export async function elencoCopie(sb) {
  const { data, error } = await sb.storage.from('allegati').list(CARTELLA, { limit: 200, sortBy: { column: 'name', order: 'desc' } });
  err(error); return (data || []).filter(f => /\.json\.gz$/.test(f.name)).map(f => ({ nome: f.name, peso: f.metadata?.size || 0 })).sort((a, b) => b.nome.localeCompare(a.nome));
}
async function salvaInArchivio(sb, copia, prefisso) {
  const nome = `${prefisso}_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json.gz`;
  const { error } = await sb.storage.from('allegati').upload(CARTELLA + '/' + nome, await comprimi(JSON.stringify(copia)), { contentType: 'application/gzip' });
  err(error); return nome;
}
export async function copiaAutomatica(sb) {
  if (!await copieAttive(sb)) return null;
  const c = await elencoCopie(sb);
  if (c.some(x => x.nome.startsWith('auto_' + new Date().toISOString().slice(0, 10)))) return null;
  const copia = await creaCopia(sb); if (!copia.righe.length) return null;
  const nome = await salvaInArchivio(sb, copia, 'auto');
  const vecchie = c.filter(x => x.nome.startsWith('auto_')).slice(TIENI - 1).map(x => CARTELLA + '/' + x.nome);
  if (vecchie.length) await sb.storage.from('allegati').remove(vecchie);
  return nome;
}

// ---------- Ripristino ----------
export async function leggiFile(f) {
  const t = new Uint8Array(await f.slice(0, 2).arrayBuffer());
  let testo, z = null;
  if (t[0] === 0x50 && t[1] === 0x4b) { z = await (await zip()).loadAsync(f); const d = z.file('dati.json'); if (!d) throw new Error('nel file zip manca dati.json: non è un backup del portale'); testo = await d.async('string'); }
  else testo = t[0] === 0x1f && t[1] === 0x8b ? await espandi(f) : await f.text();
  let j; try { j = JSON.parse(testo); } catch { throw new Error('il file non è un backup leggibile'); }
  if (j?.tipo !== TIPO) throw new Error('è un backup vecchio, di una singola app: usa «Backup vecchi di una singola app» in fondo alla pagina');
  if (!Array.isArray(j.righe) || !j.righe.length || j.righe.some(r => !r || !NOMI[r.app] || !r.percorso || !r.id || typeof r.dati !== 'object' || !r.dati)) throw new Error('il file è incompleto o rovinato');
  j.righe = j.righe.filter(serve);
  return { j, z };
}
export async function confronta(sb, j, app) {
  const ora = new Map((await righe(sb)).filter(r => app.includes(r.app)).map(r => [chiave(r), r])), file = j.righe.filter(r => app.includes(r.app));
  const nuove = [], diverse = [], uguali = [], nelFile = new Set();
  file.forEach(r => { nelFile.add(chiave(r)); const o = ora.get(chiave(r)); (!o ? nuove : stabile(o.dati) === stabile(r.dati) ? uguali : diverse).push(r); });
  return { nuove, diverse, uguali, inPiu: [...ora.values()].filter(r => !nelFile.has(chiave(r))) };
}
async function applica(sb, c, togli, passo) {
  const scrivi = [...c.nuove, ...c.diverse], tot = scrivi.length + (togli ? c.inPiu.length : 0); let n = 0;
  for (let i = 0; i < scrivi.length; i += 100) {
    const b = scrivi.slice(i, i + 100).map(({ app, percorso, id, dati }) => ({ app, percorso, id, dati })), { error } = await sb.from('documenti_app').upsert(b);
    err(error); passo(n += b.length, tot);
  }
  if (togli) for (const r of c.inPiu) { const { error } = await sb.from('documenti_app').delete().match({ app: r.app, percorso: r.percorso, id: r.id }); err(error); passo(++n, tot); }
  return tot;
}

// ---------- Pagina ----------
export async function sezioneBackup(corpo, { sb, avviso, esc, ultimoPc, segnaPc, apriVecchio, errore }) {
  if (!sb) { corpo.innerHTML = '<p class="sotto">Disponibile quando l\'archivio è collegato.</p>'; return; }
  const $ = s => corpo.querySelector(s), quando = d => new Date(d).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' });
  corpo.innerHTML = `<div class="card bk"><h2><i class="ti ti-download" aria-hidden="true"></i>Scarica tutto</h2>
      <p class="sotto">Un solo file con i dati di tutte le app. Tienilo in una cartella sincronizzata (OneDrive, Google Drive): contiene anche le <b>credenziali FV</b> e i <b>prezzi</b>, non inviarlo a nessuno.</p>
      <label class="bk-opz"><input type="checkbox" id="bk-file"><span>Anche i file allegati (foto, PDF, planimetrie): più lento, crea un file zip</span></label>
      <div class="azioni"><button type="button" class="btn btn-pri" id="bk-giu"><i class="ti ti-download" aria-hidden="true"></i>Scarica il backup</button></div>
      <p class="msg" id="bk-m1" role="status"></p><p class="sotto" id="bk-pc">${ultimoPc ? 'Ultimo scaricato: ' + esc(quando(ultimoPc)) : 'Non hai ancora scaricato un backup unico.'}</p></div>
    <div class="card bk"><h2><i class="ti ti-refresh" aria-hidden="true"></i>Ripristina</h2>
      <p class="sotto">Scegli il file: prima vedi cosa cambierebbe, poi decidi. L'archivio attuale viene salvato prima di toccare qualcosa.</p>
      <div class="azioni"><button type="button" class="btn" id="bk-apri"><i class="ti ti-folders" aria-hidden="true"></i>Scegli il file</button><input type="file" id="bk-su" accept=".json,.gz,.zip,application/json,application/gzip,application/zip" hidden></div>
      <div id="bk-rip"></div><p class="msg" id="bk-m2" role="status"></p></div>
    <div class="card bk"><h2><i class="ti ti-database-export" aria-hidden="true"></i>Copie automatiche</h2><div id="bk-auto"><p class="sotto">Controllo…</p></div></div>
    <details class="card bk"><summary>Backup vecchi di una singola app</summary>
      <p class="sotto">Servono solo per ripristinare i file scaricati prima del backup unico.</p>
      <div class="azioni">${APPS.filter(a => a[0] !== 'archivio').map(([k, n]) => `<button type="button" class="btn" data-vecchio="${k}">${esc(n.split(',')[0])}</button>`).join('')}</div></details>`;
  const dico = (id, t, ok) => { const m = $(id); m.textContent = t; m.className = 'msg ' + (ok ? 'ok' : 'err'); };
  let lavora = false; const occupa = si => { lavora = si; corpo.querySelectorAll('button,input').forEach(b => { b.disabled = si; }); si ? addEventListener('beforeunload', ferma) : removeEventListener('beforeunload', ferma); };
  const ferma = e => { e.preventDefault(); e.returnValue = ''; };
  $('#bk-giu').onclick = async () => {
    if (lavora) return; const conFile = $('#bk-file').checked; occupa(true);
    try {
      dico('#bk-m1', 'Raccolgo i dati…', true);
      const copia = await creaCopia(sb, n => dico('#bk-m1', `Raccolgo i dati… ${n.toLocaleString('it-IT')} documenti`, true)); let blob, nome = 'Backup_Fusaro_' + oggi(), mancati = [];
      if (conFile) {
        const Z = new (await zip())(), f = await elencoFile(sb); let k = 0;
        for (const x of f) {
          const { data, error } = await sb.storage.from('allegati').download(x.nome);
          if (error || !data) mancati.push(x.nome); else Z.file('file/' + x.nome, data);
          dico('#bk-m1', `Scarico i file allegati… ${++k} di ${f.length}`, true);
        }
        copia.file = f.filter(x => !mancati.includes(x.nome)); Z.file('dati.json', JSON.stringify(copia), { compression: 'DEFLATE' });
        blob = await Z.generateAsync({ type: 'blob' }); nome += '_con_file.zip';
      } else { blob = new Blob([JSON.stringify(copia)], { type: 'application/json' }); nome += '.json'; }
      scarica(blob, nome); segnaPc(Date.now()); $('#bk-pc').textContent = 'Ultimo scaricato: ' + quando(Date.now());
      dico('#bk-m1', `Scaricato ${nome} (${peso(blob.size)}): ${copia.righe.length.toLocaleString('it-IT')} documenti${conFile ? `, ${copia.file.length} file` : ''}.${mancati.length ? ` Attenzione: ${mancati.length} file non scaricati.` : ''}`, !mancati.length);
    } catch (e) { dico('#bk-m1', 'Backup non riuscito. ' + errore(e)); } finally { occupa(false); }
  };
  corpo.onclick = e => { const v = e.target.closest('[data-vecchio]'); if (v) apriVecchio(v.dataset.vecchio); };

  async function mostraRipristino({ j, z }) {
    const presenti = APPS.filter(([k]) => j.conta?.[k] || j.righe.some(r => r.app === k)), box = $('#bk-rip');
    box.innerHTML = `<p><b>Backup del ${esc(quando(j.data))}</b> · ${j.righe.length.toLocaleString('it-IT')} documenti${z ? ` · ${(j.file || []).length} file` : ''}</p>
      <fieldset class="bk-scelte"><legend>Cosa ripristinare</legend>${presenti.map(([k, n]) => `<label class="bk-opz"><input type="checkbox" value="${k}" checked><span>${esc(n)} <small>${j.righe.filter(r => r.app === k).length}</small></span></label>`).join('')}</fieldset>
      <label class="bk-opz"><input type="checkbox" id="bk-togli"><span>Elimina anche i documenti creati dopo quel backup (torna esattamente com'era)</span></label>
      <div class="bk-esito" role="status"></div>
      <div class="azioni"><button type="button" class="btn btn-pri" id="bk-via" disabled>Ripristina</button><button type="button" class="btn" id="bk-no">Annulla</button></div>`;
    let c = null, giro = 0;
    const scelte = () => [...box.querySelectorAll('fieldset input:checked')].map(x => x.value);
    const ricalcola = async () => {
      const io = ++giro, via = $('#bk-via'); via.disabled = true; via.dataset.ok = ''; via.textContent = 'Ripristina'; box.querySelector('.bk-esito').textContent = 'Confronto con l\'archivio attuale…';
      try {
        const n = await confronta(sb, j, scelte()); if (io !== giro) return; c = n;
        const t = $('#bk-togli').checked, da = n.nuove.length + n.diverse.length + (t ? n.inPiu.length : 0) + (z ? 1 : 0);
        box.querySelector('.bk-esito').innerHTML = `<ul><li><b>${n.diverse.length}</b> documenti attuali sostituiti con la versione del backup</li><li><b>${n.nuove.length}</b> documenti mancanti rimessi</li><li><b>${n.uguali.length}</b> uguali, non toccati</li><li><b>${n.inPiu.length}</b> creati dopo il backup: ${t ? '<b>eliminati</b>' : 'restano'}</li></ul>`;
        via.disabled = !da;
      } catch (e) { box.querySelector('.bk-esito').textContent = 'Confronto non riuscito. ' + errore(e); }
    };
    box.onchange = ricalcola; $('#bk-no').onclick = () => { box.innerHTML = ''; };
    $('#bk-via').onclick = async e => {
      const b = e.currentTarget, t = $('#bk-togli').checked;
      if (!b.dataset.ok) { b.dataset.ok = '1'; b.textContent = t && c.inPiu.length ? `Conferma: sostituisci ed elimina ${c.inPiu.length} documenti` : 'Conferma il ripristino'; return; }
      const app = scelte(); occupa(true);
      try {
        dico('#bk-m2', 'Salvo prima l\'archivio attuale…', true);
        const prima = await creaCopia(sb);
        if (await copieAttive(sb)) await salvaInArchivio(sb, prima, 'prima-del-ripristino'); else scarica(new Blob([JSON.stringify(prima)], { type: 'application/json' }), `Prima_del_ripristino_${oggi()}.json`);
        c = await confronta(sb, j, app);
        const n = await applica(sb, c, t, (a, b2) => dico('#bk-m2', `Ripristino… ${a} di ${b2}. Non chiudere la pagina.`, true));
        let nf = 0, male = 0;
        if (z) {
          const gia = new Set((await elencoFile(sb)).map(x => x.nome));
          for (const f of (j.file || []).filter(x => app.includes(x.nome.split('/')[0]) && !gia.has(x.nome))) {
            const q = z.file('file/' + f.nome); if (!q) { male++; continue; }
            const { error } = await sb.storage.from('allegati').upload(f.nome, new Blob([await q.async('arraybuffer')], { type: f.tipo || 'application/octet-stream' }), { contentType: f.tipo || 'application/octet-stream' }); if (error) male++; else nf++;
            dico('#bk-m2', `Rimetto i file allegati… ${nf}`, true);
          }
        }
        box.innerHTML = ''; dico('#bk-m2', `Ripristino completato: ${n} documenti${z ? `, ${nf} file` : ''}.${male ? ` ${male} file non caricati.` : ''} Ricarica le schede aperte del portale, anche sugli altri dispositivi.`, !male);
      } catch (x) { dico('#bk-m2', 'Ripristino interrotto. ' + errore(x) + ' La copia fatta prima di iniziare è salva: puoi riprovare, i documenti già ripristinati non si ripetono.'); }
      finally { occupa(false); copie(); }
    };
    await ricalcola();
  }
  $('#bk-apri').onclick = () => $('#bk-su').click();
  $('#bk-su').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return; $('#bk-m2').textContent = ''; $('#bk-rip').innerHTML = '';
    try { await mostraRipristino(await leggiFile(f)); } catch (x) { dico('#bk-m2', 'File non valido: ' + (x.message || x) + '.'); }
  };
  const prendi = async nome => { const { data, error } = await sb.storage.from('allegati').download(CARTELLA + '/' + nome); err(error); return data; };
  async function copie() {
    const box = $('#bk-auto');
    try {
      if (!await copieAttive(sb)) { box.innerHTML = '<p class="sotto">Si attivano dopo aver eseguito su Supabase lo script <code>supabase/correzioni_25_12_2026.sql</code>. Fino ad allora vale solo il file che scarichi tu.</p>'; return; }
      const c = await elencoCopie(sb);
      box.innerHTML = `<p class="sotto">Una al giorno, la prima volta che un amministratore apre il portale. Restano le ultime ${TIENI}. Contengono i dati, non i file allegati, e stanno nello stesso Supabase: il file sul PC serve comunque.</p>
        <div class="azioni"><button type="button" class="btn" id="bk-ora"><i class="ti ti-plus" aria-hidden="true"></i>Fai una copia adesso</button></div>
        <ul class="bk-elenco">${c.map(x => { const m = /^([a-z-]+)_(\d{4}-\d\d-\d\d)-(\d\d)-(\d\d)-(\d\d)/.exec(x.nome) || []; return `<li><span><b>${m[2] ? esc(quando(`${m[2]}T${m[3]}:${m[4]}:${m[5]}Z`)) : esc(x.nome)}</b><small>${{ auto: 'automatica', manuale: 'fatta a mano', 'prima-del-ripristino': 'prima di un ripristino' }[m[1]] || ''} · ${peso(x.peso)}</small></span>
          <span class="azioni"><button type="button" class="btn" data-prendi="${esc(x.nome)}">Scarica</button><button type="button" class="btn" data-ripr="${esc(x.nome)}">Ripristina</button></span></li>`; }).join('') || '<li><span class="sotto">Nessuna copia ancora.</span></li>'}</ul>`;
      $('#bk-ora').onclick = async () => { occupa(true); try { await salvaInArchivio(sb, await creaCopia(sb), 'manuale'); avviso('ok', 'Copia salvata nell\'archivio.'); } catch (e) { avviso('err', 'Copia non riuscita. ' + esc(errore(e))); } finally { occupa(false); copie(); } };
      box.querySelector('ul').onclick = async e => {
        const b = e.target.closest('button'); if (!b) return;
        try {
          const d = await prendi(b.dataset.prendi || b.dataset.ripr);
          if (b.dataset.prendi) return scarica(d, b.dataset.prendi);
          await mostraRipristino(await leggiFile(d)); $('#bk-rip').scrollIntoView({ behavior: 'smooth', block: 'center' });
        } catch (x) { avviso('err', 'Copia non leggibile. ' + esc(errore(x))); }
      };
    } catch (e) { box.innerHTML = `<p class="msg err">${esc(errore(e))}</p>`; }
  }
  await copie();
}
