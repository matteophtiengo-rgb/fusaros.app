// Sezione "Clienti e proprietari": elenco dei soggetti con ricerca, scheda e controllo doppioni.
// Caricata dal launcher solo quando la apri.
const TIPI = { persona_fisica: 'Persona fisica', persona_giuridica: 'Persona giuridica', pa: 'Pubblica amministrazione' };
const CAMPI = [
  ['tipo', 'Tipo', 'select'], ['denominazione', 'Nome e cognome o ragione sociale', 'text', true],
  ['cf', 'Codice fiscale', 'text'], ['piva', 'Partita IVA', 'text'],
  ['tel', 'Telefono', 'tel'], ['cell', 'Cellulare', 'tel'], ['email', 'E-mail', 'email'], ['pec', 'PEC', 'email'],
  ['via', 'Via / piazza', 'text'], ['civico', 'N. civico', 'text'], ['cap', 'CAP', 'text'],
  ['comune', 'Comune', 'text'], ['prov', 'Prov.', 'text'], ['note', 'Note', 'textarea'],
];

export async function monta(el, ctx) {
  const { sb, esc, solaLettura, avviso, fz } = ctx;
  if (!sb) { el.innerHTML = '<p class="sotto">Disponibile quando l\'archivio è collegato.</p>'; return; }
  let elenco = [], filtro = '';

  el.innerHTML = `
    <div class="sez-strumenti">
      <div class="cerca"><i class="ti ti-search" aria-hidden="true"></i>
        <input type="search" id="sg-cerca" placeholder="Cerca per nome, CF, P.IVA o comune" aria-label="Cerca soggetti"></div>
      ${solaLettura ? '' : '<button class="btn btn-pri" id="sg-nuovo"><i class="ti ti-plus" aria-hidden="true"></i>Nuovo</button>'}
    </div>
    <div id="sg-scheda"></div>
    <p class="sotto" id="sg-conta"></p>
    <div class="lista" id="sg-lista"></div>`;
  const $ = s => el.querySelector(s);

  async function carica() {
    const { data, error } = await sb.from('soggetti').select('id,tipo,denominazione,cf,piva,comune,prov,tel,email').order('denominazione').limit(2000);
    if (error) { $('#sg-lista').innerHTML = `<p class="msg err">${esc(error.message)}</p>`; return; }
    elenco = data; disegna();
  }
  function disegna() {
    const q = filtro.toLowerCase();
    const v = elenco.filter(s => !q || [s.denominazione, s.cf, s.piva, s.comune].some(x => (x || '').toLowerCase().includes(q)));
    $('#sg-conta').textContent = `${v.length} ${v.length === 1 ? 'soggetto' : 'soggetti'}`;
    $('#sg-lista').innerHTML = v.slice(0, 300).map(s => `
      <button class="riga" data-id="${esc(s.id)}">
        <span class="riga-ico"><i class="ti ti-${s.tipo === 'persona_fisica' ? 'user' : 'building'}" aria-hidden="true"></i></span>
        <span class="riga-testo"><b>${esc(s.denominazione)}</b>
          <small>${esc([s.cf || s.piva, [s.comune, s.prov].filter(Boolean).join(' ')].filter(Boolean).join(' · ') || TIPI[s.tipo] || '')}</small></span>
        <i class="ti ti-chevron-right" aria-hidden="true"></i>
      </button>`).join('') || '<p class="sotto">Nessun soggetto.</p>';
  }

  async function apriScheda(id) {
    let s = { tipo: 'persona_fisica' };
    if (id) {
      const { data, error } = await sb.from('soggetti').select('*').eq('id', id).maybeSingle();
      if (error || !data) { avviso('err', 'Soggetto non trovato.'); return; }
      s = data;
    }
    const campo = ([k, l, t, req]) => {
      const v = esc(s[k] ?? ''), dis = solaLettura ? 'disabled' : '';
      const ctrl = t === 'select'
        ? `<select id="sg-${k}" ${dis}>${Object.entries(TIPI).map(([a, b]) => `<option value="${a}"${a === s[k] ? ' selected' : ''}>${b}</option>`).join('')}</select>`
        : t === 'textarea' ? `<textarea id="sg-${k}" rows="3" ${dis}>${v}</textarea>`
        : `<input id="sg-${k}" type="${t}" value="${v}" ${dis}${req ? ' required' : ''}>`;
      const largo = ['denominazione', 'note', 'via'].includes(k) ? ' largo' : '';
      return `<div class="campo${largo}"><label for="sg-${k}">${l}${req ? ' *' : ''}</label>${ctrl}</div>`;
    };
    $('#sg-scheda').innerHTML = `<form class="card scheda" id="sg-form" novalidate>
        <div class="scheda-testa"><h2 style="margin:0">${id ? esc(s.denominazione) : 'Nuovo soggetto'}</h2>
          <button type="button" class="btn btn-icona" id="sg-chiudi" aria-label="Chiudi la scheda"><i class="ti ti-x" aria-hidden="true"></i></button></div>
        <div class="campi">${CAMPI.map(campo).join('')}</div>
        <div id="sg-doppi"></div>
        <p class="msg" id="sg-msg" role="alert"></p>
        ${solaLettura ? '' : `<div class="riga-azioni"><span></span><button class="btn btn-pri" type="submit">Salva</button></div>`}
      </form>`;
    $('#sg-chiudi').onclick = () => { $('#sg-scheda').innerHTML = ''; };
    $('#sg-scheda').scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('#sg-form').onsubmit = async e => {
      e.preventDefault();
      const rec = {};
      CAMPI.forEach(([k]) => { const v = $('#sg-' + k).value.trim(); rec[k] = v === '' ? null : v; });
      if (rec.cf) rec.cf = rec.cf.toUpperCase().replace(/\s/g, '');
      if (rec.piva) rec.piva = rec.piva.replace(/\s/g, '');
      const m = $('#sg-msg'); m.textContent = ''; m.className = 'msg';
      if (!rec.denominazione) { m.textContent = 'Scrivi il nome o la ragione sociale.'; m.className = 'msg err'; return; }
      if (rec.cf && !/^([A-Z0-9]{16}|\d{11})$/.test(rec.cf)) { m.textContent = 'Il codice fiscale deve avere 16 caratteri (o 11 cifre per le società).'; m.className = 'msg err'; return; }
      if (rec.piva && !/^\d{11}$/.test(rec.piva)) { m.textContent = 'La partita IVA deve avere 11 cifre.'; m.className = 'msg err'; return; }
      // Controllo doppioni, saltato solo se l'utente ha già confermato
      if (!$('#sg-form').dataset.confermato) {
        const simili = await fz.soggettiSimili(rec.denominazione, rec.cf, rec.piva, id || null);
        if (simili.length) {
          $('#sg-doppi').innerHTML = `<div class="avviso avviso-warn"><i class="ti ti-users" aria-hidden="true"></i><div>
            <p><b>Possibile doppione.</b> Controlla prima di salvare:</p>
            <ul class="doppi">${simili.map(d => `<li><button type="button" class="btn-link" data-apri="${esc(d.id)}">${esc(d.denominazione)}</button> · ${esc(d.motivo)}${d.cf ? ' · ' + esc(d.cf) : ''}${d.comune ? ' · ' + esc(d.comune) : ''}</li>`).join('')}</ul>
            <button type="button" class="btn" id="sg-comunque">È un soggetto diverso, salva comunque</button></div></div>`;
          $('#sg-doppi').querySelectorAll('[data-apri]').forEach(b => b.onclick = () => apriScheda(b.dataset.apri));
          $('#sg-comunque').onclick = () => { $('#sg-form').dataset.confermato = '1'; $('#sg-form').requestSubmit(); };
          return;
        }
      }
      const r = id ? await sb.from('soggetti').update(rec).eq('id', id) : await sb.from('soggetti').insert(rec);
      if (r.error) { m.textContent = 'Non salvato: ' + r.error.message; m.className = 'msg err'; return; }
      $('#sg-scheda').innerHTML = '';
      avviso('ok', `Salvato: ${esc(rec.denominazione)}.`);
      carica();
    };
  }

  $('#sg-cerca').addEventListener('input', e => { filtro = e.target.value.trim(); disegna(); });
  $('#sg-lista').addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (b) apriScheda(b.dataset.id); });
  $('#sg-nuovo')?.addEventListener('click', () => apriScheda(null));
  await carica();
}
