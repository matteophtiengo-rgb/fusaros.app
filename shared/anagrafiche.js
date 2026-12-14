// Importa anagrafiche dai "Moduli dati anagrafici" compilati (PDF con campi: privati e società).
// I dati vanno nell'archivio comune (clienti e indirizzi), lo stesso che usano Commesse e Impianti FV.
const PDFLIB = 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/+esm';

const pulito = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
const chiaveCf = v => pulito(v).toUpperCase().replace(/[^A-Z0-9]/g, '');
const chiavePiva = v => pulito(v).toUpperCase().replace(/^IT/, '').replace(/\D/g, '');
const chiaveNome = v => pulito(v).toLowerCase().replace(/[^a-z0-9àèéìòù]/g, '');
const chiaveInd = a => chiaveNome(a.via) + '|' + chiaveNome(a.civ) + '|' + chiaveNome(a.comune);
const nuovoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const PA_RE = /\b(comune|provincia|regione|ministero|azienda sanitaria|asl|ulss|istituto comprensivo|scuola|universit|ente|consorzio di bonifica|agenzia|prefettura|camera di commercio)\b/i;
const TIPI = ['Persona fisica', 'Persona giuridica', 'Pubblica amministrazione'];
const TIPOLOGIE = { tipologia_nuovo_impianto: 'nuovo impianto', tipologia_trasformazione: 'trasformazione', tipologia_ampliamento: 'ampliamento', tipologia_manutenzione_straordinaria: 'manutenzione straordinaria' };
const USI = { uso_industriale: 'industriale', uso_civile: 'civile', uso_commercio: 'commercio' };

// "Via Roma, 12/A" → via "Via Roma", civico "12/A"
function viaCivico(s) {
  const t = pulito(s);
  const m = t.match(/^(.*?)[,\s]+(?:n\.?\s*|n°\s*)?(\d+[a-z]?(?:\s*[\/\-]\s*[a-z0-9]+)?|snc|s\.n\.c\.)\s*$/i);
  return m && m[1] ? { via: pulito(m[1]).replace(/,$/, ''), civ: m[2].replace(/\s+/g, '') } : { via: t, civ: '' };
}
const indirizzo = (v, comune, prov, cap) => ({ ...viaCivico(v), comune: pulito(comune), prov: pulito(prov).toUpperCase().slice(0, 2), cap: pulito(cap).replace(/\D/g, '').slice(0, 5) });
const vuoto = a => !a || !(a.via || a.comune);
const testoInd = a => [[a.via, a.civ].filter(Boolean).join(' '), [a.cap, a.comune, a.prov ? `(${a.prov})` : ''].filter(Boolean).join(' ')].filter(Boolean).join(', ');

// Legge i campi del modulo; null se il PDF non ha campi compilabili
async function leggiModulo(file) {
  const L = await import(PDFLIB);   // nella versione compressa i nomi delle classi cambiano: uso instanceof
  const doc = await L.PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  const campi = {};
  for (const f of doc.getForm().getFields()) {
    const n = f.getName();
    try {
      if (f instanceof L.PDFCheckBox) campi[n] = f.isChecked();
      else if (f instanceof L.PDFTextField) campi[n] = pulito(f.getText());
      else if (f instanceof L.PDFDropdown || f instanceof L.PDFOptionList) campi[n] = pulito((f.getSelected() || []).join(', '));
      else if (f instanceof L.PDFRadioGroup) campi[n] = pulito(f.getSelected());
    } catch (e) { /* campo illeggibile: lo salto */ }
  }
  return Object.keys(campi).length ? campi : null;
}

// Campi del modulo → scheda cliente dell'archivio comune
function daModulo(c, nomeFile) {
  const societa = 'ragione_sociale_committente' in c || 'partita_iva' in c;
  const tip = Object.entries(TIPOLOGIE).filter(([k]) => c[k]).map(([, l]) => l);
  if (c.tipologia_altro || c.tipologia_altro_testo) tip.push(c.tipologia_altro_testo || 'altro');
  const usi = Object.entries(USI).filter(([k]) => c[k]).map(([, l]) => l);
  if (c.uso_altri_usi || c.uso_altri_usi_testo) usi.push(c.uso_altri_usi_testo || 'altri usi');
  const r = { societa, file: nomeFile, indirizzi: [], noteModulo: [] };
  if (societa) {
    r.nome = c.ragione_sociale_committente || '';
    r.tipo = PA_RE.test(r.nome) ? 'Pubblica amministrazione' : 'Persona giuridica';
    r.cf = chiaveCf(c.codice_fiscale); r.piva = chiavePiva(c.partita_iva);
    r.tel = c.telefono || ''; r.email = ''; r.pec = (c.pec_sede_legale || '').toLowerCase(); r.sdi = pulito(c.codice_sdi).toUpperCase();
    r.sede = indirizzo(c.sede_legale_via, c.sede_legale_comune, c.sede_legale_prov, c.sede_legale_cap);
    const amm = indirizzo(c.sede_amm_via, c.sede_amm_comune, c.sede_amm_prov, c.sede_amm_cap);
    if (!vuoto(amm)) r.indirizzi.push({ etichetta: 'Sede amministrativa', ...amm });
    if (c.pec_sede_amm && c.pec_sede_amm.toLowerCase() !== r.pec) r.noteModulo.push('PEC sede amministrativa: ' + c.pec_sede_amm.toLowerCase());
    if (c.ragione_sociale_proprieta && chiaveNome(c.ragione_sociale_proprieta) !== chiaveNome(r.nome)) r.noteModulo.push('Proprietà: ' + c.ragione_sociale_proprieta);
    if (r.sdi) r.noteModulo.push('Codice SDI: ' + r.sdi);
  } else {
    r.nome = c.cognome_nome || '';
    r.tipo = 'Persona fisica';
    r.cf = chiaveCf(c.codice_fiscale); r.piva = '';
    r.tel = c.telefono || ''; r.email = (c.email || '').toLowerCase(); r.pec = ''; r.sdi = '';
    r.sede = indirizzo(c.residenza_via, c.residenza_comune, c.residenza_prov, c.residenza_cap);
    const dom = indirizzo(c.domicilio_via, c.domicilio_comune, c.domicilio_prov, c.domicilio_cap);
    if (!vuoto(dom)) r.indirizzi.push({ etichetta: 'Domicilio', ...dom });
  }
  const luogo = indirizzo(c.intervento_via, c.intervento_comune, c.intervento_prov, c.intervento_cap);
  if (!vuoto(luogo) && chiaveInd(luogo) !== chiaveInd(r.sede)) r.indirizzi.push({ etichetta: 'Luogo di intervento', ...luogo });
  if (tip.length) r.noteModulo.push('Intervento richiesto: ' + tip.join(', '));
  if (usi.length) r.noteModulo.push('Edificio a uso: ' + usi.join(', '));
  if (!vuoto(luogo) && chiaveInd(luogo) === chiaveInd(r.sede)) r.noteModulo.push('Luogo di intervento: stesso indirizzo della ' + (societa ? 'sede legale' : 'residenza'));
  if (c.note) r.noteModulo.push('Note: ' + c.note);
  r.data = c.data || '';
  return r;
}

// Nome per FV: cognome e nome separati per le persone, ragione sociale per gli altri
function campiNome(nome, tipo) {
  if (tipo !== 'Persona fisica') return { ragSoc: nome, nomePers: '', cognome: '' };
  const p = pulito(nome).split(' ');
  return { ragSoc: '', cognome: p[0] || '', nomePers: p.slice(1).join(' ') };
}

export async function sezioneAnagrafiche(corpo, { sb, prof, avviso, esc, puoScrivere }) {
  const carica = async perc => { const r = await sb.from('documenti_app').select('id,dati').eq('app', 'archivio').eq('percorso', perc).limit(10000); if (r.error) throw r.error; return r.data; };
  let clienti = [], indirizzi = [];
  const aggiorna = async () => { [clienti, indirizzi] = await Promise.all([carica('clienti'), carica('indirizzi')]); };
  try { await aggiorna(); } catch (e) { corpo.innerHTML = `<p class="msg err">Archivio non raggiungibile: ${esc(e.message)}</p>`; return; }
  const schede = [];

  corpo.innerHTML = `<p class="sotto">Carica i <b>Moduli dati anagrafici</b> compilati che i clienti vi rimandano (PDF, anche più di uno insieme). I dati vengono letti dai campi del modulo: controllali, correggili se serve e salvali nell'archivio comune. Li vedono subito Commesse e Impianti FV.</p>
    <div class="azioni" style="margin-bottom:12px">
      <label class="btn btn-pri"><i class="ti ti-file-import" aria-hidden="true"></i>Scegli i moduli PDF<input type="file" id="an-file" accept="application/pdf,.pdf" multiple hidden></label>
      <a class="btn" href="shared/moduli/Modulo_dati_anagrafici_clienti_PRIVATI.pdf" download><i class="ti ti-download" aria-hidden="true"></i>Modulo vuoto privati</a>
      <a class="btn" href="shared/moduli/Modulo_dati_anagrafici_clienti_SOCIETA.pdf" download><i class="ti ti-download" aria-hidden="true"></i>Modulo vuoto società</a>
    </div>
    <p class="msg" id="an-msg" role="status"></p>
    <div id="an-lista" class="utenti"></div>
    <div class="azioni" id="an-tutti" hidden><button type="button" class="btn btn-pri" id="an-salva-tutti"><i class="ti ti-device-floppy" aria-hidden="true"></i>Salva tutti</button></div>`;
  const lista = corpo.querySelector('#an-lista'), msg = corpo.querySelector('#an-msg');
  const scrivi = (t, ok) => { msg.textContent = t; msg.className = 'msg' + (ok === undefined ? '' : ok ? ' ok' : ' err'); };

  const trovaSimile = r => clienti.find(x => (r.cf && chiaveCf(x.dati.cf) === r.cf) || (r.piva && chiavePiva(x.dati.piva) === r.piva))
    || clienti.find(x => r.nome && chiaveNome(x.dati.nome || [x.dati.ragSoc, x.dati.cognome, x.dati.nomePers].filter(Boolean).join(' ')) === chiaveNome(r.nome));
  const nomeCli = x => x.dati.nome || x.dati.ragSoc || [x.dati.cognome, x.dati.nomePers].filter(Boolean).join(' ') || x.id;

  const campo = (k, l, v, extra = '', cls = '') => `<div class="campo${cls ? ' ' + cls : ''}"><label for="${k}">${l}</label><input id="${k}" type="text" value="${esc(v || '')}" ${extra}></div>`;
  const campoInd = (p, a) => `<div class="griglia-campi an-ind">
      ${campo(p + '-via', 'Via / piazza', a.via, '', 'a-via')}${campo(p + '-civ', 'Civico', a.civ, '', 'a-civ')}${campo(p + '-cap', 'CAP', a.cap, 'inputmode="numeric" maxlength="5"', 'a-cap')}
      ${campo(p + '-comune', 'Comune', a.comune, '', 'a-com')}${campo(p + '-prov', 'Prov.', a.prov, 'maxlength="2" autocapitalize="characters"', 'a-prov')}</div>`;

  function disegna(i) {
    const s = schede[i], r = s.r, el = s.el;
    if (s.errore) { el.innerHTML = `<div class="utente-testa"><div class="chi"><b>${esc(s.file)}</b><small class="msg err">${esc(s.errore)}</small></div></div>`; return; }
    const simile = trovaSimile(r);
    s.esistente = s.esistente === undefined ? (simile ? simile.id : '') : s.esistente;
    const p = 'an' + i;
    el.innerHTML = `<div class="utente-testa"><div class="chi"><b>${esc(r.nome || '(senza nome)')}</b><small>${esc(s.file)} · modulo ${r.societa ? 'società' : 'privati'}${r.data ? ' · compilato il ' + esc(r.data) : ''}</small></div>
        ${s.fatto ? '<span class="conta" style="background:var(--ok,#1f7a4d)">Salvato</span>' : ''}</div>
      <div class="campo"><label for="${p}-dest">Dove salvarlo</label><select id="${p}-dest" ${s.fatto ? 'disabled' : ''}>
        <option value="">Nuovo cliente</option>${clienti.map(x => `<option value="${esc(x.id)}"${x.id === s.esistente ? ' selected' : ''}>Aggiorna: ${esc(nomeCli(x))}</option>`).join('')}</select>
        ${simile ? `<small class="sotto">Trovato un cliente con ${r.cf && chiaveCf(simile.dati.cf) === r.cf ? 'lo stesso codice fiscale' : r.piva && chiavePiva(simile.dati.piva) === r.piva ? 'la stessa partita IVA' : 'lo stesso nome'}: aggiornandolo si riempiono solo i campi vuoti, niente viene sovrascritto.</small>` : ''}</div>
      <div class="griglia-campi">
        ${campo(p + '-nome', r.societa ? 'Ragione sociale' : 'Cognome e nome', r.nome)}
        <div class="campo"><label for="${p}-tipo">Tipo di soggetto</label><select id="${p}-tipo">${TIPI.map(t => `<option${t === r.tipo ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
        ${campo(p + '-cf', 'Codice fiscale', r.cf, 'autocapitalize="characters" spellcheck="false"')}
        ${r.societa ? campo(p + '-piva', 'Partita IVA', r.piva, 'inputmode="numeric"') : ''}
        ${campo(p + '-tel', 'Telefono', r.tel, 'inputmode="tel"')}
        ${r.societa ? campo(p + '-pec', 'PEC', r.pec, 'inputmode="email" autocapitalize="none" spellcheck="false"') : campo(p + '-email', 'E-mail', r.email, 'inputmode="email" autocapitalize="none" spellcheck="false"')}
      </div>
      <p class="an-tit">${r.societa ? 'Sede legale' : 'Residenza'}</p>${campoInd(p + '-s', r.sede)}
      ${r.indirizzi.map((a, k) => `<p class="an-tit">${esc(a.etichetta)}</p>${campoInd(p + '-i' + k, a)}`).join('')}
      <div class="campo"><label for="${p}-note">Note da aggiungere al cliente</label><textarea id="${p}-note" rows="3">${esc(r.noteModulo.join('\n'))}</textarea></div>
      ${puoScrivere && !s.fatto ? `<div class="azioni"><button type="button" class="btn btn-pri" data-salva="${i}"><i class="ti ti-device-floppy" aria-hidden="true"></i>Salva in archivio</button></div>` : ''}`;
  }

  // Valori dalla scheda (dopo eventuali correzioni)
  function leggiScheda(i) {
    const p = 'an' + i, v = k => { const x = corpo.querySelector('#' + p + '-' + k); return x ? pulito(x.value) : ''; };
    const ind = q => ({ via: v(q + '-via'), civ: v(q + '-civ'), cap: v(q + '-cap'), comune: v(q + '-comune'), prov: v(q + '-prov').toUpperCase() });
    const r = schede[i].r;
    return {
      dest: v('dest'), nome: v('nome'), tipo: v('tipo'), cf: chiaveCf(v('cf')), piva: chiavePiva(v('piva')), tel: v('tel'),
      email: v('email').toLowerCase(), pec: v('pec').toLowerCase(), sdi: r.sdi, note: (corpo.querySelector('#' + p + '-note') || {}).value || '',
      sede: ind('s'), indirizzi: r.indirizzi.map((a, k) => ({ etichetta: a.etichetta, ...ind('i' + k) })).filter(a => !vuoto(a)),
    };
  }

  async function salva(i) {
    const s = schede[i], d = leggiScheda(i);
    if (!d.nome) { avviso('err', 'Manca il nome del cliente.'); return false; }
    const ora = new Date().toISOString(), chi = prof && (prof.utente || prof.nome) || '';
    const base = {
      nome: d.nome, tipoSoggetto: d.tipo, ...campiNome(d.nome, d.tipo), cf: d.cf, piva: d.piva, tel: d.tel, email: d.email, pec: d.pec, sdi: d.sdi,
      via: d.sede.via, civ: d.sede.civ, cap: d.sede.cap, comune: d.sede.comune, prov: d.sede.prov,
      sedeVia: d.sede.via, sedeCivico: d.sede.civ, sedeCap: d.sede.cap, sedeComune: d.sede.comune, sedeProv: d.sede.prov,
    };
    const prima = d.dest ? clienti.find(x => x.id === d.dest) : null;
    const id = prima ? prima.id : nuovoId();
    let dati;
    const nota = pulito(d.note) ? `Dal modulo dati anagrafici (${s.file}${s.r.data ? ', ' + s.r.data : ''}):\n${d.note.trim()}` : '';
    if (prima) {   // aggiorno: riempio solo i campi vuoti, la nota si aggiunge
      dati = { ...prima.dati };
      Object.entries(base).forEach(([k, v]) => { if (v && !pulito(dati[k])) dati[k] = v; });
      if (nota) dati.note = [pulito(dati.note) ? dati.note : '', nota].filter(Boolean).join('\n\n');
      dati.aggiornato = ora; dati.modificatoDa = chi;
    } else {
      dati = Object.fromEntries(Object.entries(base).filter(([, v]) => v));
      if (nota) dati.note = nota;
      Object.assign(dati, { creato: ora, creatoDa: chi, aggiornato: ora });
    }
    const righe = [{ app: 'archivio', percorso: 'clienti', id, dati }];
    const giaInd = indirizzi.filter(x => x.dati.clienteId === id);
    const presenti = new Set(giaInd.map(x => chiaveInd(x.dati)));
    let ord = giaInd.reduce((m, x) => Math.max(m, +x.dati.ord || 0), 0);
    d.indirizzi.forEach(a => {
      if (presenti.has(chiaveInd(a))) return;
      ord += 1;
      righe.push({ app: 'archivio', percorso: 'indirizzi', id: id + '_' + nuovoId(), dati: { clienteId: id, ord, etichetta: a.etichetta, via: a.via, civ: a.civ, cap: a.cap, comune: a.comune, prov: a.prov } });
    });
    const { error } = await sb.from('documenti_app').upsert(righe);
    if (error) { avviso('err', 'Non salvato: ' + esc(error.message)); return false; }
    s.fatto = true; s.esistente = id;
    return true;
  }

  corpo.querySelector('#an-file').onchange = async e => {
    const files = [...e.target.files]; e.target.value = '';
    if (!files.length) return;
    scrivi(`Leggo ${files.length === 1 ? 'il modulo' : files.length + ' moduli'}…`);
    for (const f of files) {
      const el = document.createElement('article'); el.className = 'utente an-scheda'; lista.prepend(el);
      const s = { file: f.name, el }; schede.push(s);
      try {
        const c = await leggiModulo(f);
        if (!c) s.errore = 'Questo PDF non ha campi compilabili (forse stampato e scansionato): inserisci il cliente a mano in Clienti e indirizzi.';
        else s.r = daModulo(c, f.name);
      } catch (x) { s.errore = 'PDF non leggibile: ' + (x.message || x); }
      disegna(schede.length - 1);
    }
    const ok = schede.filter(s => s.r && !s.fatto).length;
    scrivi(ok ? `${ok === 1 ? 'Un modulo letto' : ok + ' moduli letti'}: controlla i dati e salva.` : 'Nessun modulo da salvare.', ok > 0);
    corpo.querySelector('#an-tutti').hidden = !(puoScrivere && ok > 1);
  };
  lista.addEventListener('change', e => { const m = e.target.id && e.target.id.match(/^an(\d+)-dest$/); if (m) schede[+m[1]].esistente = e.target.value; });
  lista.addEventListener('click', async e => {
    const b = e.target.closest('[data-salva]'); if (!b) return;
    const i = +b.dataset.salva; b.disabled = true;
    if (await salva(i)) { await aggiorna(); disegna(i); avviso('ok', `Cliente «${esc(schede[i].r.nome || '')}» salvato nell'archivio comune.`); } else b.disabled = false;
  });
  corpo.querySelector('#an-salva-tutti').onclick = async e => {
    e.target.disabled = true; let n = 0;
    for (let i = 0; i < schede.length; i++) if (schede[i].r && !schede[i].fatto && await salva(i)) n++;
    await aggiorna(); schede.forEach((s, i) => s.r && disegna(i));
    e.target.disabled = false; scrivi(`${n} ${n === 1 ? 'cliente salvato' : 'clienti salvati'} nell'archivio comune.`, true);
  };
}
