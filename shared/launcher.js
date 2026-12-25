// Launcher: accesso, tessere per gruppo, sezioni caricate su richiesta, utenti e permessi.
import { fz, configurato, client, esc, RUOLI, LIVELLI, applicaLook, leggiLook, scriviLook } from './fusaro.js';
import { PALETTE } from './aspetto.js';

const $ = id => document.getElementById(id);
const VISTE = ['v-carica', 'v-accesso', 'v-password', 'v-nome', 'v-home', 'v-sezione'];
function mostra(v) { VISTE.forEach(x => $(x).classList.toggle('nascosto', x !== v)); }
function avviso(tipo, html) {
  $('avvisi').innerHTML = html ? `<div class="avviso avviso-${tipo}"><i class="ti ti-${tipo === 'err' ? 'alert-circle' : tipo === 'ok' ? 'circle-check' : 'info-circle'}" aria-hidden="true"></i><p>${html}</p></div>` : '';
}
function msg(el, testo, ok) { $(el).textContent = testo; $(el).className = 'msg ' + (ok ? 'ok' : 'err'); }

let sb = null, prof = null, sezioni = [], modoRegistra = false;
const caricati = new Map();   // moduli già scaricati

// ---------------- Menu utente e tema ----------------
const menu = $('menu'), btnMenu = $('btn-menu');
function apriMenu(si) {
  menu.classList.toggle('nascosto', !si); btnMenu.setAttribute('aria-expanded', si);
  if (si) menu.style.maxHeight = Math.max(180, (window.visualViewport?.height || innerHeight) - btnMenu.getBoundingClientRect().bottom - 20) + 'px';   // sempre dentro lo schermo
}
window.addEventListener('resize', () => { if (!menu.classList.contains('nascosto')) apriMenu(true); });
// Errori di rete o di sessione in italiano, con cosa fare
const erroreIt = e => { const t = String(e?.message || e); return /fetch|network|Load failed/i.test(t) ? 'Manca la connessione: controlla la rete e riprova.' : /JWT|expired|refresh token/i.test(t) ? 'Sessione scaduta: esci e accedi di nuovo.' : /row-level|permission/i.test(t) ? 'Il tuo account non può modificare questi dati.' : t; };
btnMenu.onclick = e => { e.stopPropagation(); apriMenu(menu.classList.contains('nascosto')); };
document.addEventListener('click', e => { if (!$('menu-wrap').contains(e.target)) apriMenu(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') apriMenu(false); });
menu.addEventListener('click', e => { if (e.target.closest('a')) apriMenu(false); });
// Aspetto: stesse scelte di Gestione documenti commesse, valgono per tutte le app
$('palette-scelta').innerHTML = Object.entries(PALETTE).map(([k, p]) =>
  `<button type="button" data-palette="${k}" aria-pressed="false" title="${esc(p.n)}" aria-label="Colore ${esc(p.n)}"><span style="background:${k === 'classica' ? '#a4521a' : p.l.accent}"></span><small>${esc(p.n)}</small></button>`).join('');
function segnaTema() {
  const l = leggiLook();
  menu.querySelectorAll('[data-tema]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tema === l.tema));
  menu.querySelectorAll('[data-palette]').forEach(b => b.setAttribute('aria-pressed', b.dataset.palette === l.palette));
  $('opz-vetro').checked = l.glass !== false; $('opz-caldo').checked = l.tone === 'caldo';
}
function cambiaLook(patch) {
  const l = { ...leggiLook(), ...patch };
  scriviLook(l); applicaLook(l); segnaTema();
  prefs.look = l; salvaPrefs(); diffondiLook();
}
// Un cambio di aspetto vale per tutte le schede: quella in vista si aggiorna subito (appena non si sta scrivendo),
// le altre si ricaricano quando ci si torna. Anche le app lo comunicano qui.
function diffondiLook(daFrame) {
  document.querySelectorAll('#cornici iframe').forEach(f => {
    if (daFrame && f.contentWindow === daFrame) return;
    if (f.classList.contains('nascosto')) f.dataset.vecchio = '1';
    else { try { f.contentWindow.postMessage({ fz: 'look' }, location.origin); } catch {} }
  });
}
window.addEventListener('message', e => {
  if (e.origin !== location.origin || !e.data || e.data.fz !== 'look-cambiato') return;
  const l = leggiLook(); applicaLook(l); segnaTema(); prefs.look = l; salvaPrefs(); diffondiLook(e.source);
});
menu.querySelectorAll('[data-tema]').forEach(b => b.onclick = () => cambiaLook({ tema: b.dataset.tema }));
menu.querySelectorAll('[data-palette]').forEach(b => b.onclick = () => cambiaLook({ palette: b.dataset.palette }));
$('opz-vetro').onchange = e => cambiaLook({ glass: e.target.checked });
$('opz-caldo').onchange = e => cambiaLook({ tone: e.target.checked ? 'caldo' : 'grigio' });
segnaTema();
$('m-esci').onclick = async () => { apriMenu(false); if (!lascia([...$('cornici').querySelectorAll('iframe')], 'Uscire')) return; await sb?.auth.signOut(); try { localStorage.removeItem('fusaro-identita'); localStorage.removeItem('fusaro-schede'); indexedDB.deleteDatabase('fusaro-cache'); } catch {} schede = []; $('cornici').innerHTML = ''; mostraScheda('home'); prof = null; sezioni = []; aggiornaMenu(); location.hash = '#/'; mostraAccesso(); };
$('m-aiuto').onclick = () => { apriMenu(false); apriAiuto(); };
$('m-password').onclick = () => { apriMenu(false); mostra('v-password'); $('pw-nuova').focus(); };
$('pw-annulla').onclick = () => prof ? instrada() : mostraAccesso();
$('m-nome').onclick = () => { apriMenu(false); $('nome-nuovo').value = prof?.nome || ''; $('utente-nuovo').value = prof?.utente || ''; $('nome-msg').textContent = ''; mostra('v-nome'); $('nome-nuovo').focus(); };
$('nome-annulla').onclick = () => instrada();
$('f-nome').onsubmit = async e => {
  e.preventDefault();
  const nome = $('nome-nuovo').value.trim().replace(/\s+/g, ' ');
  if (nome.length < 2) return msg('nome-msg', 'Scrivi nome e cognome.');
  let r = await sb.rpc('aggiorna_mio_nome', { p_nome: nome });
  if (r.error && /function|schema cache/i.test(r.error.message)) r = await sb.from('profili').update({ nome }).eq('id', prof.id);
  if (r.error) return msg('nome-msg', 'Non salvato: ' + r.error.message);
  const ut = $('utente-nuovo').value.trim().toLowerCase();
  if (ut && ut !== (prof.utente || '')) {
    const u = await sb.rpc('aggiorna_mio_utente', { p_utente: ut });
    if (u.error) return msg('nome-msg', /function|schema cache/i.test(u.error.message) ? 'Per il nome utente va prima rilanciato lo script del database.' : 'Nome utente non salvato: ' + u.error.message);
    if (u.data) return msg('nome-msg', u.data);
  }
  prof = await fz.profilo(); aggiornaMenu(); instrada(); avviso('ok', 'Profilo aggiornato.');
};

function aggiornaMenu() {
  $('menu-collegato').classList.toggle('nascosto', !prof);
  $('m-utenti').classList.toggle('nascosto', prof?.ruolo !== 'admin');
  $('m-ticket').classList.toggle('nascosto', prof?.ruolo !== 'admin');
  if (prof?.ruolo === 'admin') contaTicket();
  $('menu-testa').innerHTML = prof
    ? `<b>${esc(prof.nome || prof.utente || '')}</b><small>${esc(RUOLI[prof.ruolo] || prof.ruolo)}${prof.utente ? ' · ' + esc(prof.utente) : ''}${prof.email && !senzaEmail(prof.email) ? ' · ' + esc(prof.email) : ''}</small>`
    : `<b>Non collegato</b><small>Accedi per vedere le tue app</small>`;
}

// ---------------- Tessere ----------------
function tipoTessera(z) {
  if (z.modulo) return 'modulo';
  if (z.pagina) return 'pagina';
  if (z.url_attuale) return 'esterna';
  return 'sviluppo';
}
function tessera(z) {
  const t = tipoTessera(z);
  const tags = [];
  if (t === 'esterna') tags.push('<span class="tag tag-warn">Versione attuale</span>');
  if (t === 'pagina') tags.push(configurato ? '<span class="tag tag-ok">Archivio centrale</span>' : '<span class="tag tag-warn">Solo su questo dispositivo</span>');
  if (t === 'sviluppo') tags.push('<span class="tag">In sviluppo</span>');
  if (t === 'modulo' && !z.modulo.startsWith('interno:')) tags.push('<span class="tag tag-ok">Archivio centrale</span>');
  if (z.livello === 'lettura') tags.push('<span class="tag">Sola lettura</span>');
  const attr = t === 'modulo' ? `href="#/s/${esc(z.codice)}" data-modulo="${esc(z.modulo)}"`
    : t === 'pagina' ? `href="${esc(encodeURI(z.pagina))}" data-pagina="${esc(z.codice)}"`
    : t === 'esterna' ? `href="${esc(z.url_attuale)}" target="_blank" rel="noopener"`
    : 'aria-disabled="true" tabindex="-1"';
  const stato = t === 'esterna' ? 'warn' : t === 'sviluppo' ? 'off' : t === 'pagina' ? (configurato ? 'ok' : 'warn') : (z.modulo.startsWith('interno:') ? '' : 'ok');
  const aperta = prefs.aperte?.includes(z.codice);
  return `<div class="tile${aperta ? ' aperta' : ''}${t === 'sviluppo' ? ' spenta' : ''}" data-codice="${esc(z.codice)}" data-cerca="${esc((z.nome + ' ' + (z.descrizione || '') + ' ' + z.gruppo).toLowerCase())}">
    <a class="tile-link" ${attr}>
      <span class="tile-ico">${stato ? `<span class="pallino pallino-${stato}" aria-hidden="true"></span>` : ''}<i class="ti ti-${esc(z.icona || 'apps')}" aria-hidden="true"></i></span>
      <b>${esc(z.nome)}</b>
      <span class="tile-dett"><span class="desc">${esc(z.descrizione || '')}</span><span class="etichette">${tags.join('')}</span></span>
    </a>
    <button type="button" class="tile-info" aria-expanded="${aperta}" aria-label="${aperta ? 'Riduci' : 'Espandi'} ${esc(z.nome)}"><i class="ti ti-${aperta ? 'chevron-up' : 'info-circle'}" aria-hidden="true"></i></button>
  </div>`;
}
function disegnaTessere() {
  const gruppi = [];
  for (const z of sezioni) {
    let g = gruppi.find(x => x.nome === z.gruppo);
    if (!g) gruppi.push(g = { nome: z.gruppo, ord: z.gruppo_ordine, voci: [] });
    g.voci.push(z);
  }
  gruppi.sort((a, b) => a.ord - b.ord);
  $('gruppi').className = 'vista-' + (prefs.vista || 'compatta');
  $('gruppi').innerHTML = gruppi.map((g, i) => {
    const chiuso = prefs.chiusi?.includes(g.nome);
    return `<div class="gruppo${chiuso ? ' chiuso' : ''}" data-gruppo="${esc(g.nome)}">
      <h2><button type="button" class="gruppo-testa" aria-expanded="${!chiuso}" aria-controls="gr-${i}">
        <i class="ti ti-chevron-down" aria-hidden="true"></i><span>${esc(g.nome)}</span><small>${g.voci.length}</small></button></h2>
      <div class="griglia" id="gr-${i}">${g.voci.sort((a, b) => a.ordine - b.ordine).map(tessera).join('')}</div></div>`;
  }).join('');
  segnaVista();
  $('nessuna-app').classList.toggle('nascosto', sezioni.length > 0);
  filtra();
}
function filtra() {
  const q = $('cerca').value.trim().toLowerCase();
  let visibili = 0;
  document.querySelectorAll('#gruppi .gruppo').forEach(g => {
    let n = 0;
    g.querySelectorAll('.tile').forEach(t => { const ok = !q || t.dataset.cerca.includes(q); t.classList.toggle('nascosto', !ok); if (ok) n++; });
    g.classList.toggle('nascosto', n === 0); g.classList.toggle('cercando', !!q); visibili += n;
  });
  $('nessun-risultato').classList.toggle('nascosto', !q || visibili > 0);
}
$('cerca').addEventListener('input', filtra);
// Scarico in anticipo il modulo quando il dito o il mouse si avvicina alla tessera
['pointerenter', 'touchstart', 'focusin'].forEach(ev => $('gruppi').addEventListener(ev, e => {
  const t = e.target.closest?.('[data-modulo]');
  if (t && !t.dataset.modulo.startsWith('interno:')) precarica(t.dataset.modulo);
}, { passive: true, capture: true }));
function precarica(percorso) {
  if (!caricati.has(percorso)) caricati.set(percorso, import('../' + percorso));
  return caricati.get(percorso);
}

// ---------------- Preferenze di visualizzazione (per utente) ----------------
let prefs = { vista: 'compatta', chiusi: [], aperte: [] };
const PREF_K = () => 'fusaro-prefs-' + (prof?.id || 'anteprima');
function leggiPrefs() {
  let p = prof?.preferenze && Object.keys(prof.preferenze).length ? prof.preferenze : null;
  if (!p) { try { p = JSON.parse(localStorage.getItem(PREF_K()) || 'null'); } catch {} }
  prefs = { vista: 'compatta', chiusi: [], aperte: [], ...(p || {}) };
  if (prefs.look) { scriviLook(prefs.look); applicaLook(prefs.look); segnaTema(); }
}
let timerPrefs = null;
function salvaPrefs() {
  prefs.look = leggiLook();   // l'aspetto più recente (può essere stato cambiato da un'app)
  try { localStorage.setItem(PREF_K(), JSON.stringify(prefs)); } catch {}
  if (sb && prof) { clearTimeout(timerPrefs); timerPrefs = setTimeout(() => sb.rpc('salva_preferenze', { p: prefs }).then(() => {}, () => {}), 600); }
}
function segnaVista() {
  document.querySelectorAll('.vista-scelta [data-vista]').forEach(b => b.setAttribute('aria-pressed', b.dataset.vista === (prefs.vista || 'compatta')));
}
document.querySelectorAll('.vista-scelta [data-vista]').forEach(b => b.onclick = () => {
  prefs.vista = b.dataset.vista; salvaPrefs();
  $('gruppi').className = 'vista-' + prefs.vista; segnaVista();
});
$('gruppi').addEventListener('click', e => {
  const testa = e.target.closest('.gruppo-testa');
  if (testa) {
    const g = testa.closest('.gruppo'), nome = g.dataset.gruppo, chiudi = !g.classList.contains('chiuso');
    g.classList.toggle('chiuso', chiudi); testa.setAttribute('aria-expanded', !chiudi);
    prefs.chiusi = chiudi ? [...new Set([...(prefs.chiusi || []), nome])] : (prefs.chiusi || []).filter(x => x !== nome);
    salvaPrefs(); return;
  }
  const info = e.target.closest('.tile-info');
  if (info) {
    const t = info.closest('.tile'), cod = t.dataset.codice, apri = !t.classList.contains('aperta');
    t.classList.toggle('aperta', apri); info.setAttribute('aria-expanded', apri);
    info.setAttribute('aria-label', (apri ? 'Riduci ' : 'Espandi ') + t.querySelector('b').textContent);
    info.querySelector('i').className = 'ti ti-' + (apri ? 'chevron-up' : 'info-circle');
    prefs.aperte = apri ? [...new Set([...(prefs.aperte || []), cod])] : (prefs.aperte || []).filter(x => x !== cod);
    salvaPrefs();
  }
});

async function caricaSezioni() {
  if (!configurato) {
    const { CATALOGO } = await import('./catalogo.js');
    sezioni = CATALOGO.filter(z => z.ruolo_minimo !== 'admin').map(z => ({ ...z, livello: 'modifica' }));
    aggiungiCalcoloTv();
    return;
  }
  sezioni = await fz.mieSezioni();
  aggiungiCalcoloTv();
}
// Calcolo impianto TV: i disegni stanno in documenti_app (app 'cavi', raccolta 'team/tv'). Compare a chi ha accesso a Quadri e cavi.
function aggiungiCalcoloTv() {
  if (!sezioni.some(z => z.app === 'cavi') || sezioni.some(z => z.codice === 'calcolo_tv')) return;
  sezioni.push({ codice: 'calcolo_tv', app: 'cavi', gruppo: 'Quadri e cavi', gruppo_ordine: 30, nome: 'Calcolo impianto TV',
    descrizione: 'Disegno, livelli alle prese ed esportazione', icona: 'calculator', ordine: 80, modulo: 'interno:tv',
    livello: sezioni.some(z => z.app === 'cavi' && z.livello === 'modifica') ? 'modifica' : 'lettura' });
}
// Le app leggono qui le loro sezioni per il selettore in alto (solo quelle permesse)
function pubblicaSezioni() {
  const el = sezioni.filter(z => /^app\//.test(z.pagina || '')).map(z => ({ app: z.pagina.split('/')[1], nome: z.nome, icona: z.icona,
    apri: new URLSearchParams((z.pagina.split('?')[1]) || '').get('apri') || '' }));
  try { localStorage.setItem('fusaro-sezioni', JSON.stringify(el)); } catch {}
}

function apriHome() {
  mostra('v-home');
  $('nome-pagina').textContent = 'App Fusaro Impianti';
  document.title = 'App Fusaro Impianti';
  if (prof) {
    const nome = (prof.nome || '').replace(/^(ing|arch|geom|dott|dr|per\.? ?ind|p\.? ?i)\.?\s+/i, '').split(' ')[0];
    $('saluto').textContent = nome ? `Ciao ${nome}` : 'Le tue app';
    $('saluto-sotto').textContent = prof.ruolo === 'external' ? 'Vedi solo le sezioni abilitate e i lavori che ti sono stati assegnati.' : 'Scegli da dove partire.';
  }
  disegnaTessere();
  pubblicaSezioni();
}

// ---------------- Schede "tipo Chrome" ----------------
// Ogni sezione aperta resta in una scheda: si passa dall'una all'altra senza ricaricare.
// La prima scheda (casa) è la pagina iniziale. Le schede si ricordano anche dopo la chiusura.
const SK = 'fusaro-schede', MAX_CARICATE = 5;
let schede = [], attiva = 'home';
const caricate = [];   // id delle schede con la pagina caricata, dalla più recente
function leggiSchede() {
  try { const o = JSON.parse(localStorage.getItem(SK) || 'null'); if (o) { schede = o.schede || []; attiva = o.attiva || 'home'; } } catch {}
  if (attiva !== 'home' && !schede.find(x => x.id === attiva)) attiva = 'home';
}
function salvaSchede() { try { localStorage.setItem(SK, JSON.stringify({ schede, attiva })); } catch {} }

// Schede fissate: restano in alto (a sinistra), seguono l'utente su ogni dispositivo (preferenze)
// e non si chiudono per sbaglio. Se l'amministratore toglie l'accesso restano, bloccate, con un avviso.
const FISSE_STD = ['commesse', 'fv'];   // proposte la prima volta: le app più usate, se permesse
const codiceBase = c => String(c).split('#')[0].split('@')[0];
function puoAprire(codice) {
  const c = codiceBase(codice);
  return c.startsWith('app:') ? sezioni.some(z => (z.pagina || '').startsWith('app/' + c.slice(4) + '/')) : sezioni.some(z => z.codice === c);
}
const descriviFissa = x => ({ codice: x.codice, titolo: x.titolo, icona: x.icona, url: x.url });
function preparaFissate() {
  if (!Array.isArray(prefs.fissate)) {
    prefs.fissate = FISSE_STD.filter(a => puoAprire('app:' + a)).map(a => ({ codice: 'app:' + a, titolo: APP_INFO[a][0], icona: APP_INFO[a][1], url: 'app/' + a + '/' }));
    salvaPrefs();
  }
  const fisse = prefs.fissate.map((f, i) => {
    const x = schede.find(s => s.codice === f.codice) || { id: 'f' + i + Date.now().toString(36), ...f };
    return Object.assign(x, { fissa: true });
  });
  schede = [...fisse, ...schede.filter(s => !fisse.includes(s)).map(s => Object.assign(s, { fissa: false }))];
  if (attiva !== 'home' && !schede.find(x => x.id === attiva)) attiva = 'home';
}
function fissaScheda(id) {
  const x = schede.find(s => s.id === id); if (!x) return;
  x.fissa = !x.fissa;
  schede = [...schede.filter(s => s.fissa), ...schede.filter(s => !s.fissa)];
  prefs.fissate = schede.filter(s => s.fissa).map(descriviFissa); salvaPrefs();
  salvaSchede(); disegnaSchede();
  avviso('ok', x.fissa ? `Scheda «${esc(x.titolo)}» fissata in alto.` : `Scheda «${esc(x.titolo)}» non più fissata.`);
}
function disegnaSchede() {
  $('schede').classList.toggle('nascosto', schede.length === 0);
  document.body.classList.toggle('con-schede', schede.length > 0);
  $('tab-casa').classList.toggle('attiva', attiva === 'home');
  $('schede-in').innerHTML =
    schede.map(x => {
      const att = x.id === attiva, blocc = !puoAprire(x.codice);
      const tit = x.titolo + (x.fissa ? ' · fissata' : '') + (blocc ? ' · accesso non più consentito' : '');
      return `<div class="tab${att ? ' attiva' : ''}${x.fissa ? ' fissa' : ''}${blocc ? ' bloccata' : ''}" role="tab" aria-selected="${att}" data-scheda="${esc(x.id)}" title="${esc(tit)}" aria-label="${esc(tit)}" tabindex="0">
      <i class="ti ti-${blocc ? 'lock' : esc(x.icona || 'apps')}" aria-hidden="true"></i><span>${esc(x.titolo)}</span>
      ${att ? `<button class="tab-pin" data-fissa="${esc(x.id)}" aria-label="${x.fissa ? 'Togli dalle fissate' : 'Fissa in alto'}: ${esc(x.titolo)}" title="${x.fissa ? 'Togli dalle fissate' : 'Fissa in alto'}"><i class="ti ti-${x.fissa ? 'pinned-off' : 'pin'}" aria-hidden="true"></i></button>` : ''}
      ${x.fissa ? '' : `<button class="tab-x" data-chiudi="${esc(x.id)}" aria-label="Chiudi ${esc(x.titolo)}"><i class="ti ti-x" aria-hidden="true"></i></button>`}</div>`;
    }).join('');
  const a = $('schede-in').querySelector('.attiva'); if (a) a.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
// Tasto Indietro: ogni cambio di scheda è un passo nella cronologia, così si torna alla scheda di prima o alla
// pagina iniziale invece di uscire dal sito
let daStoria = false;
function segnaStoria(id) {
  if (daStoria) return;
  if (history.state?.scheda === id) return;
  history[history.state?.scheda ? 'pushState' : 'replaceState']({ scheda: id }, '');
}
window.addEventListener('popstate', e => {
  const id = e.state?.scheda || 'home';
  daStoria = true;
  try { if (id !== attiva) mostraScheda(id === 'home' || schede.some(x => x.id === id) ? id : 'home'); } finally { daStoria = false; }
  if (!e.state?.scheda) history.replaceState({ scheda: attiva }, '');
});
// Lavoro non salvato dentro una scheda (lo dice il ponte dell'app)
const occupata = f => { try { return !!f?.contentWindow?.fzStato?.occupata(); } catch { return false; } };
const daSalvare = f => { try { return !!f?.contentWindow?.fzStato?.daSalvare(); } catch { return false; } };
function lascia(frames, cosa) {
  const n = frames.filter(daSalvare).map(f => `«${f.title}»`);
  return !n.length || confirm(`${n.join(', ')}: ci sono modifiche non salvate. ${cosa} e perderle?`);
}
function mostraScheda(id) {
  segnaStoria(id); attiva = id; salvaSchede(); disegnaSchede();
  const inApp = id !== 'home';
  document.body.classList.toggle('in-scheda', inApp);
  $('cornici').classList.toggle('nascosto', !inApp);
  [...$('cornici').children].forEach(f => { f.classList.toggle('nascosto', f.dataset.scheda !== id); if (f.dataset.scheda === id && f.dataset.vecchio) { delete f.dataset.vecchio; if (f.tagName === 'IFRAME') f.src = f.src; } });
  if (!inApp) { document.title = 'App Fusaro Impianti'; return; }
  const x = schede.find(y => y.id === id);
  document.title = x.titolo + ' · Fusaro Impianti';
  if (!puoAprire(x.codice)) {   // scheda fissata ma l'accesso è stato tolto: resta, bloccata, con un avviso
    $('cornici').querySelector(`iframe[data-scheda="${CSS.escape(id)}"]`)?.remove();
    let b = $('cornici').querySelector(`.scheda-bloccata[data-scheda="${CSS.escape(id)}"]`);
    if (!b) {
      b = document.createElement('div'); b.className = 'scheda-bloccata'; b.dataset.scheda = id;
      b.innerHTML = `<div class="avviso avviso-warn"><i class="ti ti-lock" aria-hidden="true"></i><div><p><b>${esc(x.titolo)}</b>: il tuo account non ha più accesso a questa sezione.</p>
        <p>La scheda resta fissata finché non la togli. Se ti serve, chiedi all'amministratore di riattivare l'accesso.</p>
        <div class="azioni"><button type="button" class="btn" data-sfissa="${esc(id)}"><i class="ti ti-pinned-off" aria-hidden="true"></i>Togli dalle fissate</button></div></div></div>`;
      b.querySelector('[data-sfissa]').onclick = () => { fissaScheda(id); chiudiScheda(id); };
      $('cornici').appendChild(b);
    }
    [...$('cornici').children].forEach(c => c.classList.toggle('nascosto', c.dataset.scheda !== id));
    return;
  }
  $('cornici').querySelector(`.scheda-bloccata[data-scheda="${CSS.escape(id)}"]`)?.remove();
  let f = $('cornici').querySelector(`iframe[data-scheda="${CSS.escape(id)}"]`);
  if (!f) {
    f = document.createElement('iframe');
    f.dataset.scheda = id; f.src = x.url; f.title = x.titolo;
    f.setAttribute('allow', 'clipboard-read; clipboard-write; fullscreen');
    $('cornici').appendChild(f);
  }
  // tengo caricate al massimo 5 schede: le più vecchie si ricaricano quando ci torni
  const i = caricate.indexOf(id); if (i >= 0) caricate.splice(i, 1); caricate.unshift(id);
  caricate.slice(MAX_CARICATE).forEach(v => {
    const c = $('cornici').querySelector(`iframe[data-scheda="${CSS.escape(v)}"]`);
    if (occupata(c) || daSalvare(c)) return;   // mai scaricare una scheda con modifiche non salvate
    c?.remove(); caricate.splice(caricate.indexOf(v), 1);
  });
}
// Una scheda per app: le sezioni della stessa app si aprono nella sua scheda, come in un'app unica
const APP_INFO = { commesse: ['Commesse', 'folders'], fv: ['Impianti FV', 'solar-panel'], cavi: ['Quadri e cavi', 'plug'],
  pulsantiere: ['Domotica', 'device-tablet'], luci: ['Progettazione luci', 'bulb'] };
function apriScheda(z) {
  const m = /^app\/([^/]+)\//.exec(z.pagina || ''), app = m && APP_INFO[m[1]] ? m[1] : null;
  // ogni sezione ha la sua scheda (così si possono tenere aperte in parallelo); l'app senza sezione è la scheda dell'app
  const apriSez = app ? new URLSearchParams((z.pagina || '').split('?')[1] || '').get('apri') : '';
  const codice = app ? 'app:' + app + (apriSez ? '@' + apriSez : '') : z.codice;
  const esiste = schede.find(x => x.codice === codice);
  if (esiste) {
    const f = $('cornici').querySelector(`iframe[data-scheda="${CSS.escape(esiste.id)}"]`);
    const apri = new URLSearchParams((z.pagina || '').split('?')[1] || '').get('apri');
    if (!f) esiste.url = encodeURI(z.pagina);
    mostraScheda(esiste.id);
    if (f && apri) f.contentWindow.postMessage({ fz: 'apri', apri }, location.origin);
    return;
  }
  const x = { id: 's' + Date.now().toString(36), codice, titolo: app ? (apriSez && z.nome ? z.nome : APP_INFO[app][0]) : z.nome, icona: app ? (apriSez && z.icona ? z.icona : APP_INFO[app][1]) : z.icona, url: encodeURI(z.pagina) };
  schede.push(x); mostraScheda(x.id);
}
function chiudiScheda(id) {
  const i = schede.findIndex(x => x.id === id); if (i < 0 || schede[i].fissa) return;
  const cornici = [...$('cornici').querySelectorAll(`[data-scheda="${CSS.escape(id)}"]`)];
  if (!lascia(cornici.filter(c => c.tagName === 'IFRAME'), 'Chiudere')) return;
  schede.splice(i, 1);
  cornici.forEach(c => {   // un salvataggio in corso finisce prima di chiudere (al massimo 4 secondi)
    if (!occupata(c)) return c.remove();
    c.removeAttribute('data-scheda'); c.classList.add('nascosto'); try { c.contentWindow.fzStato.salva(); } catch {}
    const da = Date.now(), t = setInterval(() => { if (!occupata(c) || Date.now() - da > 4000) { clearInterval(t); c.remove(); } }, 150);
  });
  const k = caricate.indexOf(id); if (k >= 0) caricate.splice(k, 1);
  mostraScheda(attiva === id ? (schede[i] || schede[i - 1] || { id: 'home' }).id : attiva);
}
$('schede-in').addEventListener('click', e => {
  const x = e.target.closest('[data-chiudi]'); if (x) { e.stopPropagation(); return chiudiScheda(x.dataset.chiudi); }
  const p = e.target.closest('[data-fissa]'); if (p) { e.stopPropagation(); return fissaScheda(p.dataset.fissa); }
  const t = e.target.closest('[data-scheda]'); if (t) mostraScheda(t.dataset.scheda);
});
$('schede-in').addEventListener('auxclick', e => { const t = e.target.closest('.tab[data-scheda]'); if (e.button === 1 && t && t.dataset.scheda !== 'home') chiudiScheda(t.dataset.scheda); });
$('schede-in').addEventListener('keydown', e => { const t = e.target.closest('[data-scheda]'); if (t && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); mostraScheda(t.dataset.scheda); } });
$('tab-casa').onclick = () => mostraScheda('home');
// il logo in alto porta alla pagina iniziale (al posto del vecchio tasto casa)
$('vai-casa').onclick = e => { if (e.ctrlKey || e.metaKey) return; e.preventDefault(); mostraScheda('home'); if (location.hash && location.hash !== '#/') location.hash = '#/'; };
$('tab-nuova').onclick = () => { mostraScheda('home'); location.hash = '#/'; $('cerca').focus(); };
$('gruppi').addEventListener('click', e => {
  const a = e.target.closest('a[data-pagina]'); if (!a || e.ctrlKey || e.metaKey) return;
  const z = sezioni.find(x => x.codice === a.dataset.pagina); if (!z) return;
  e.preventDefault(); apriScheda(z);
});

// Avanzamento di un'importazione o di un ripristino in corso dentro una scheda:
// barra di avanzamento e schermo bloccato (niente cambi di scheda o tocchi per sbaglio)
let importaAttiva = false;
function fermaUscita(e) { e.preventDefault(); e.returnValue = ''; }
window.addEventListener('message', e => {
  if (e.origin !== location.origin || !e.data || e.data.fz !== 'importa') return;
  const d = e.data, fine = d.stato === 'fine';
  let el = $('importa');
  if (!el) {
    el = document.createElement('div'); el.id = 'importa'; el.className = 'importa';
    el.innerHTML = '<div class="importa-c" role="dialog" aria-modal="true" aria-labelledby="importa-t" aria-live="polite"><b id="importa-t"></b><div class="importa-b"><i></i></div><p class="importa-n"></p><p class="importa-h"></p><button type="button" class="btn btn-pri" hidden>Ok</button></div>';
    document.body.appendChild(el);
    el.querySelector('button').onclick = () => { el.hidden = true; };
    ['pointerdown', 'click', 'keydown'].forEach(ev => el.addEventListener(ev, x => { if (!x.target.closest('button')) { x.stopPropagation(); x.preventDefault(); } }, true));
  }
  const pc = d.totale ? Math.min(100, Math.round(d.fatti / d.totale * 100)) : 0, n = d.fatti.toLocaleString('it-IT');
  const nomeApp = (APP_INFO[d.app] || [d.app])[0];
  el.hidden = false;
  el.querySelector('#importa-t').textContent = fine ? `Importazione completata · ${nomeApp}` : `Importazione in corso · ${nomeApp}`;
  el.querySelector('.importa-b').classList.toggle('ind', !fine && !d.totale);
  el.querySelector('.importa-b i').style.width = (fine ? 100 : pc) + '%';
  el.querySelector('.importa-n').textContent = fine ? `${n} documenti salvati nell'archivio centrale.`
    : d.totale ? `${n} di circa ${d.totale.toLocaleString('it-IT')} documenti salvati (${pc}%)` : `${n} documenti salvati`;
  el.querySelector('.importa-h').textContent = fine ? 'Controlla i dati nell\'app, poi premi Ok.' : 'Non chiudere la pagina e non cambiare scheda finché non finisce: lo schermo è bloccato per evitare tocchi per sbaglio.';
  el.querySelector('button').hidden = !fine;
  if (fine) { el.querySelector('button').focus(); if (importaAttiva) { importaAttiva = false; removeEventListener('beforeunload', fermaUscita); } }
  else if (!importaAttiva) { importaAttiva = true; addEventListener('beforeunload', fermaUscita); }
});

// Comandi arrivati da un'app dentro una scheda (account, password, uscita, duplica)
window.addEventListener('message', e => {
  if (e.origin !== location.origin || !e.data || e.data.fz !== 'azione') return;
  const a = e.data.azione;
  if (a === 'utenti') { mostraScheda('home'); location.hash = '#/s/utenti'; }
  else if (a === 'profilo') { mostraScheda('home'); $('m-nome').click(); }
  else if (a === 'password') { mostraScheda('home'); $('m-password').click(); }
  else if (a === 'ticket') contaTicket();
  else if (a === 'home') { mostraScheda('home'); if (location.hash && location.hash !== '#/') location.hash = '#/'; }
  else if (a === 'esci') { $('m-esci').click(); }
  else if (a === 'duplica') {
    const x = schede.find(y => y.id === attiva); if (!x) return;
    const c = { ...x, id: 's' + Date.now().toString(36), codice: x.codice + '#' + Date.now().toString(36) };
    schede.push(c); mostraScheda(c.id);
  }
});

// ---------------- Sezioni ----------------
async function apriSezione(codice) {
  const z = sezioni.find(x => x.codice === codice);
  if (!z || !z.modulo) { avviso('warn', 'Questa sezione non è disponibile per il tuo account.'); location.hash = '#/'; return; }
  mostra('v-sezione'); window.scrollTo(0, 0);
  $('sez-titolo').textContent = z.nome;
  $('nome-pagina').textContent = z.nome;
  document.title = z.nome + ' · Fusaro Impianti';
  $('sez-lettura').classList.toggle('nascosto', z.livello !== 'lettura');
  const corpo = $('sez-corpo');
  corpo.innerHTML = '<p class="sotto">Caricamento…</p>';
  const ctx = { sb, profilo: prof, livello: z.livello, solaLettura: z.livello !== 'modifica', sezione: z, avviso, esc, fz };
  try {
    if (z.modulo === 'interno:utenti') return await sezioneUtenti(corpo);
    if (z.modulo === 'interno:backup') return sezioneBackup(corpo);
    if (z.modulo === 'interno:ticket') return await sezioneTicket(corpo);
    if (z.modulo === 'interno:metel') { const m = await import('./metel.js'); return await m.sezioneMetel(corpo, { sb, avviso, esc }); }
    if (z.modulo === 'interno:anagrafiche') { const m = await import('./anagrafiche.js'); return await m.sezioneAnagrafiche(corpo, { sb, prof, avviso, esc, puoScrivere: configurato && ['admin', 'editor'].includes(prof?.ruolo) }); }
    if (z.modulo === 'interno:tv') { const m = await import('../sezioni/calcolo_tv.js'); corpo.innerHTML = ''; return await m.monta(corpo, ctx); }
    const mod = await precarica(z.modulo);
    corpo.innerHTML = '';
    await mod.monta(corpo, ctx);
  } catch (err) {
    corpo.innerHTML = `<div class="avviso avviso-err"><i class="ti ti-alert-circle" aria-hidden="true"></i><p>Non riesco ad aprire la sezione: ${esc(err.message)}</p></div>`;
  }
}

function instrada() {
  avviso('', '');
  const az = location.hash.match(/^#\/(profilo|password|esci)$/);
  if (az && prof) { history.replaceState(null, '', location.pathname); apriHome(); return $({ profilo: 'm-nome', password: 'm-password', esci: 'm-esci' }[az[1]]).click(); }
  const m = location.hash.match(/^#\/s\/([a-z0-9_]+)/);
  if (m && (prof || !configurato)) apriSezione(m[1]); else apriHome();
}
window.addEventListener('hashchange', () => { if (prof || !configurato) instrada(); });

// ---------------- Accesso ----------------
function mostraAccesso() {
  mostra('v-accesso');
  $('nome-pagina').textContent = 'Accesso';
  $('acc-registra').hidden = !fz.CONFIG.permettiRegistrazione;
  impostaModo(false);
}
function impostaModo(registra) {
  modoRegistra = registra;
  $('acc-titolo').textContent = registra ? 'Crea account' : 'Accedi';
  $('acc-invia').textContent = registra ? 'Crea account' : 'Entra';
  $('campo-nome').hidden = !registra;
  $('acc-email-lab').textContent = registra ? 'E-mail' : 'E-mail o nome utente';
  $('acc-pw').autocomplete = registra ? 'new-password' : 'current-password';
  $('acc-registra').textContent = registra ? 'Ho già un account' : 'Crea account';
  $('acc-msg').textContent = ''; $('acc-msg').className = 'msg';
}
$('acc-registra').onclick = () => impostaModo(!modoRegistra);

$('f-accesso').onsubmit = async e => {
  e.preventDefault();
  let email = $('acc-email').value.trim(); const pw = $('acc-pw').value, nome = $('acc-nome').value.trim();
  if (!email) return msg('acc-msg', modoRegistra ? 'Scrivi la tua e-mail.' : 'Scrivi la tua e-mail o il tuo nome utente.');
  const ERRATE = 'Nome utente, e-mail o password non corretti.';   // stessa risposta in ogni caso: non dice se il nome esiste
  if (!modoRegistra && !pw) return msg('acc-msg', 'Scrivi la password.');
  if (!email.includes('@') && !modoRegistra && sb) {
    $('acc-invia').disabled = true;
    let r = await sb.rpc('accesso_utente', { p_utente: email, p_password: pw });
    if (r.error && /accesso_utente|schema cache/i.test(r.error.message)) r = await sb.rpc('email_per_accesso', { p_utente: email });   // database non ancora aggiornato
    $('acc-invia').disabled = false;
    if (r.error) return msg('acc-msg', /TROPPI_TENTATIVI/.test(r.error.message) ? 'Troppi tentativi sbagliati: riprova tra 15 minuti, oppure entra con l\'e-mail.' : erroreIt(r.error));
    if (!r.data) return msg('acc-msg', ERRATE);
    email = r.data;
  }
  if (!/^\S+@\S+\.\S+$/.test(email)) return msg('acc-msg', 'Scrivi un indirizzo e-mail valido.');
  if (modoRegistra && pw.length < 8) return msg('acc-msg', 'La password deve avere almeno 8 caratteri.');
  if (modoRegistra && !nome) return msg('acc-msg', 'Scrivi nome e cognome.');
  if (!sb) return msg('acc-msg', 'L\'archivio non è ancora collegato.');
  $('acc-invia').disabled = true;
  try {
    if (modoRegistra) {
      const { data, error } = await sb.auth.signUp({ email, password: pw, options: { data: { nome }, emailRedirectTo: location.origin + location.pathname } });
      if (error) throw error;
      if (!data.session) { msg('acc-msg', 'Ti ho mandato un\'e-mail: apri il link per confermare l\'account, poi accedi.', true); return; }
    } else {
      const { error } = await sb.auth.signInWithPassword({ email, password: pw });
      if (error) throw error;
    }
    await dopoAccesso();
  } catch (err) {
    msg('acc-msg', /Invalid login/i.test(err.message) ? ERRATE : erroreIt(err));
  } finally { $('acc-invia').disabled = false; }
};
$('acc-dimenticata').onclick = async () => {
  const email = $('acc-email').value.trim();
  if (!sb) return msg('acc-msg', 'L\'archivio non è ancora collegato.');
  if (!/^\S+@\S+\.\S+$/.test(email)) return msg('acc-msg', 'Scrivi qui sopra la tua e-mail (non il nome utente), poi premi "Password dimenticata?". Se non hai un\'e-mail collegata, chiedi all\'amministratore.');
  if (senzaEmail(email)) return msg('acc-msg', 'Questo account non ha un\'e-mail collegata: chiedi all\'amministratore una nuova password.');
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  msg('acc-msg', error ? error.message : 'Se l\'indirizzo è registrato, ti arriva un\'e-mail con il link per scegliere una nuova password.', !error);
};
$('f-password').onsubmit = async e => {
  e.preventDefault();
  const a = $('pw-nuova').value, b = $('pw-ripeti').value;
  if (a.length < 8) return msg('pw-msg', 'Almeno 8 caratteri.');
  if (a !== b) return msg('pw-msg', 'Le due password non coincidono.');
  if (!sb) return msg('pw-msg', 'L\'archivio non è ancora collegato.');
  const { error } = await sb.auth.updateUser({ password: a });
  if (error) return msg('pw-msg', error.message);
  $('f-password').reset();
  await dopoAccesso();
  avviso('ok', 'Password salvata.');
};

async function dopoAccesso() {
  prof = await fz.profilo();
  aggiornaMenu();
  if (!prof) { avviso('err', 'Profilo non trovato. Controlla di aver eseguito lo script dell\'archivio su Supabase.'); mostraAccesso(); return; }
  if (prof.disattivato) { avviso('err', 'Il tuo account è disattivato. Rivolgiti all\'amministratore.'); await sb.auth.signOut(); prof = null; aggiornaMenu(); mostraAccesso(); return; }
  leggiPrefs();
  await caricaSezioni();
  instrada();
  const fisseCod = new Set((prefs.fissate || []).map(f => f.codice));
  leggiSchede(); schede = schede.filter(x => fisseCod.has(x.codice) || puoAprire(x.codice));
  // schede salvate con la versione precedente (una per sezione): diventano una per app, senza doppioni
  const viste = new Set();
  schede = schede.filter(x => {
    if (!String(x.codice).includes('#')) {
      const z = sezioni.find(s => s.codice === x.codice), m = z && /^app\/([^/]+)\//.exec(z.pagina || '');
      if (m && APP_INFO[m[1]]) Object.assign(x, { codice: 'app:' + m[1], titolo: APP_INFO[m[1]][0], icona: APP_INFO[m[1]][1] });
    }
    if (viste.has(x.codice)) { if (attiva === x.id) attiva = 'home'; return false; }
    viste.add(x.codice); return true;
  });
  preparaFissate(); salvaSchede(); mostraScheda(attiva);
}

// ---------------- Assistenza: ticket (li vedono solo gli amministratori) ----------------
async function apriAiuto(app, sezione, nomeApp) {
  const m = await import('./assistenza.js');
  m.apriAssistenza({ sb, app: app || 'portale', sezione: sezione || '', nomeApp: nomeApp || (app ? '' : 'Pagina iniziale') });
}
// Numero di ticket aperti: nel menu e sul pallino del pulsante menu
async function contaTicket() {
  if (!sb || prof?.ruolo !== 'admin') return;
  const r = await sb.from('ticket').select('id', { count: 'exact', head: true }).eq('stato', 'aperto');
  const n = r.error ? 0 : (r.count || 0);
  $('m-ticket-n').hidden = !n; $('m-ticket-n').textContent = n;
  $('btn-menu').classList.toggle('con-ticket', n > 0);
  $('btn-menu').setAttribute('aria-label', n ? `Menu utente e tema: ${n} ticket aperti` : 'Menu utente e tema');
}
const STATI = { aperto: 'Aperto', in_corso: 'In corso', chiuso: 'Chiuso' };
async function sezioneTicket(corpo) {
  if (!configurato) { corpo.innerHTML = '<p class="sotto">Disponibile quando l\'archivio è collegato.</p>'; return; }
  const filtro = sessionStorage.getItem('fusaro-ticket-filtro') || 'aperti';
  let q = sb.from('ticket').select('*').order('creato', { ascending: false }).limit(200);
  if (filtro === 'aperti') q = q.neq('stato', 'chiuso');
  const [r1, r2] = await Promise.all([q, sb.from('profili').select('id,nome,utente,email')]);
  if (r1.error) { corpo.innerHTML = `<p class="msg err">${esc(erroreTicket(r1.error))}</p>`; return; }
  const chi = Object.fromEntries((r2.data || []).map(p => [p.id, p]));
  const nomeDi = id => { const p = chi[id]; return p ? (p.nome || p.utente || 'utente') + (p.email && !senzaEmail(p.email) ? ` · ${p.email}` : '') : 'utente eliminato'; };
  const data = s => new Date(s).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' });
  const appNome = a => a === 'portale' ? 'Pagina iniziale' : (APP_INFO[a] || [a])[0];
  corpo.innerHTML = `<p class="sotto">Richieste inviate dagli utenti con il pulsante <i class="ti ti-lifebuoy" aria-hidden="true"></i> Assistenza. Le vedono solo gli amministratori: rispondi alla persona per e-mail o di persona, poi aggiorna lo stato.</p>
    <div class="segmenti" role="group" aria-label="Quali ticket">
      <button type="button" data-filtro="aperti" aria-pressed="${filtro === 'aperti'}">Da gestire</button>
      <button type="button" data-filtro="tutti" aria-pressed="${filtro === 'tutti'}">Tutti</button></div>
    ${r1.data.length ? '' : `<p class="sotto" style="margin-top:12px">${filtro === 'aperti' ? 'Nessun ticket da gestire.' : 'Nessun ticket.'}</p>`}
    <div class="utenti ticket-lista">${r1.data.map(t => `<article class="utente ticket" data-id="${t.id}">
      <div class="utente-testa">
        <div class="chi"><b>${esc(t.oggetto)}</b><small>#${t.id} · ${esc(data(t.creato))} · ${esc(nomeDi(t.autore))}</small>
          <small>${esc(appNome(t.app))}${t.sezione ? ' · ' + esc(t.sezione) : ''}</small></div>
        <select data-stato="${t.id}" aria-label="Stato del ticket ${t.id}">${Object.entries(STATI).map(([k, l]) => `<option value="${k}"${k === t.stato ? ' selected' : ''}>${l}</option>`).join('')}</select>
      </div>
      <p class="ticket-testo">${esc(t.testo)}</p>
      <details class="perm-dett"><summary>Dettagli e nota interna</summary>
        <p class="sotto ticket-dett">${t.dettagli?.pagina ? `Pagina: ${esc(t.dettagli.pagina)}<br>` : ''}${t.dettagli?.schermo ? `Schermo: ${esc(t.dettagli.schermo)}<br>` : ''}${t.dettagli?.browser ? `Browser: ${esc(t.dettagli.browser)}` : ''}</p>
        <div class="campo"><label for="nota-${t.id}">Nota interna (solo amministratori)</label><textarea id="nota-${t.id}" rows="3">${esc(t.nota_admin || '')}</textarea></div>
        <div class="azioni"><button type="button" class="btn" data-nota="${t.id}"><i class="ti ti-device-floppy" aria-hidden="true"></i>Salva nota</button>
          <button type="button" class="btn btn-err" data-elimina-t="${t.id}"><i class="ti ti-trash" aria-hidden="true"></i>Elimina</button></div>
      </details></article>`).join('')}</div>`;
  corpo.querySelector('.segmenti').onclick = e => { const b = e.target.closest('[data-filtro]'); if (!b) return; sessionStorage.setItem('fusaro-ticket-filtro', b.dataset.filtro); sezioneTicket(corpo); };
  const lista = corpo.querySelector('.ticket-lista');
  lista.addEventListener('change', async e => {
    const s = e.target.closest('[data-stato]'); if (!s) return;
    const r = await sb.from('ticket').update({ stato: s.value, aggiornato: new Date().toISOString() }).eq('id', s.dataset.stato);
    if (r.error) avviso('err', 'Stato non salvato: ' + esc(r.error.message)); else { avviso('ok', `Ticket #${s.dataset.stato}: ${STATI[s.value]}.`); contaTicket(); }
  });
  lista.addEventListener('click', async e => {
    const b = e.target.closest('[data-nota], [data-elimina-t]'); if (!b) return;
    let r;
    if (b.dataset.nota) {
      r = await sb.from('ticket').update({ nota_admin: $('nota-' + b.dataset.nota).value.trim() || null, aggiornato: new Date().toISOString() }).eq('id', b.dataset.nota);
      if (!r.error) return avviso('ok', 'Nota salvata.');
    } else {
      if (b.dataset.conferma !== '1') { b.dataset.conferma = '1'; b.innerHTML = '<i class="ti ti-trash" aria-hidden="true"></i>Conferma: elimina'; setTimeout(() => { if (b.isConnected) { b.dataset.conferma = ''; b.innerHTML = '<i class="ti ti-trash" aria-hidden="true"></i>Elimina'; } }, 6000); return; }
      r = await sb.from('ticket').delete().eq('id', b.dataset.eliminaT);
      if (!r.error) { avviso('ok', 'Ticket eliminato.'); contaTicket(); return sezioneTicket(corpo); }
    }
    avviso('err', 'Modifica non salvata: ' + esc(r.error.message));
  });
}
const erroreTicket = e => /relation|does not exist|schema cache/i.test(e.message) ? 'Per i ticket va prima eseguito su Supabase lo script supabase/ticket.sql.' : e.message;

// ---------------- Utenti e permessi (solo amministratore) ----------------
// Gli account creati qui senza e-mail hanno un indirizzo tecnico che non riceve posta (vedi supabase/utenti_admin.sql)
const senzaEmail = m => /@utenti\.fusaro\.invalid$/i.test(String(m || ''));
const generaPassword = () => { const c = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789'; const a = crypto.getRandomValues(new Uint32Array(12)); return [...a].map(x => c[x % c.length]).join('').replace(/(.{4})(?!$)/g, '$1-'); };
const erroreSql = e => /function|schema cache/i.test(e.message) ? 'Per questa funzione va prima eseguito su Supabase lo script supabase/utenti_admin.sql.' : e.message;
// icone usate qui sotto: ti-user-plus ti-eye ti-refresh ti-mail ti-key ti-trash ti-pin
async function sezioneUtenti(corpo) {
  if (!configurato) { corpo.innerHTML = '<p class="sotto">Disponibile quando l\'archivio è collegato.</p>'; return; }
  const [r1, r2, r3, r4] = await Promise.all([
    sb.from('profili').select('*').order('nome'),
    sb.from('permessi').select('*'),
    sb.from('app_elenco').select('codice,nome,ordine').order('ordine'),
    sb.from('sezioni').select('codice,app,nome,ordine,ruolo_minimo').order('ordine'),
  ]);
  const r5 = await sb.from('esterni_lavori').select('utente,lavoro').order('lavoro'), lavoriDi = u => (r5.data || []).filter(x => x.utente === u).map(x => x.lavoro).join(', ');
  const err = r1.error || r2.error || r3.error || r4.error;
  if (err) { corpo.innerHTML = `<p class="msg err">${esc(err.message)}</p>`; return; }
  const utenti = r1.data, perm = r2.data, apps = r3.data, sez = r4.data.filter(z => z.ruolo_minimo !== 'admin');
  const sel = (v, opts, extra) => `<select ${extra}>${Object.entries(opts).map(([k, l]) => `<option value="${k}"${k === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const livelloDi = (u, app, s) => perm.find(p => p.utente === u && p.app === app && p.sezione === s)?.livello || '';
  corpo.innerHTML = `<form class="card nuovo-utente" id="nu-form" autocomplete="off">
      <h2 style="margin-top:0"><i class="ti ti-user-plus" aria-hidden="true"></i> Nuovo utente</h2>
      <p class="sotto">Crei tu l'account con nome utente e password e li comunichi alla persona: entra subito, senza e-mail. L'e-mail si può collegare anche dopo (serve per "Password dimenticata?").</p>
      <div class="griglia-campi">
        <div class="campo"><label for="nu-nome">Nome e cognome</label><input id="nu-nome" type="text" required placeholder="Mario Rossi"></div>
        <div class="campo"><label for="nu-utente">Nome utente</label><input id="nu-utente" type="text" required autocapitalize="none" spellcheck="false" placeholder="mario.rossi"></div>
        <div class="campo"><label for="nu-pw">Password iniziale</label>
          <div class="campo-riga"><input id="nu-pw" type="text" required minlength="8" autocomplete="new-password" spellcheck="false">
          <button type="button" class="btn" id="nu-genera" title="Genera una password"><i class="ti ti-refresh" aria-hidden="true"></i>Genera</button></div></div>
        <div class="campo"><label for="nu-ruolo">Ruolo</label>${sel('editor', RUOLI, 'id="nu-ruolo"')}</div>
        <div class="campo"><label for="nu-email">E-mail <span class="sotto">(facoltativa)</span></label><input id="nu-email" type="email" autocapitalize="none" spellcheck="false" placeholder="mario.rossi@fusaroimpianti.it"></div>
      </div>
      <div class="azioni"><button class="btn btn-pri" type="submit"><i class="ti ti-user-plus" aria-hidden="true"></i>Crea utente</button></div>
      <p class="msg" id="nu-msg" role="status"></p>
    </form>
    <p class="sotto">Scegli il ruolo, poi se serve limita le app o le singole sezioni.
    Il livello dell'app intera protegge anche i dati nel database; quello della sezione decide quali tessere si vedono.</p>
    <div class="utenti">${utenti.map(u => {
      const io = u.id === prof.id;
      const blocchi = apps.map(a => {
        const voci = sez.filter(z => z.app === a.codice);
        if (!voci.length) return '';
        return `<div class="perm-app"><label class="perm-testa"><span>${esc(a.nome)} · app intera</span>
            ${sel(livelloDi(u.id, a.codice, '*'), { '': 'Come da ruolo', ...LIVELLI }, `data-perm="${u.id}|${a.codice}|*" aria-label="${esc(a.nome)}: livello dell'app"`)}</label>
          <div class="perm">${voci.map(z => `<label><span>${esc(z.nome)}</span>
            ${sel(livelloDi(u.id, a.codice, z.codice), { '': 'Come l\'app', ...LIVELLI }, `data-perm="${u.id}|${a.codice}|${z.codice}" aria-label="${esc(z.nome)}: livello"`)}</label>`).join('')}</div></div>`;
      }).join('');
      return `<div class="utente">
        <div class="utente-testa">
          <div class="chi"><b>${esc(u.nome || '(senza nome)')}${io ? ' · tu' : ''}</b><small>${senzaEmail(u.email) ? 'Nessuna e-mail collegata' : esc(u.email || '')}</small>
            <label class="utente-nome"><span>Nome utente</span><input type="text" value="${esc(u.utente || '')}" data-utente="${u.id}" autocapitalize="none" spellcheck="false" aria-label="Nome utente di ${esc(u.nome || u.email)}"></label></div>
          ${sel(u.ruolo, RUOLI, `data-ruolo="${u.id}" aria-label="Ruolo di ${esc(u.nome || u.email)}" ${io ? 'disabled' : ''}`)}
          <label class="interruttore"><input type="checkbox" data-disatt="${u.id}" ${u.disattivato ? 'checked' : ''} ${io ? 'disabled' : ''}> Disattivato</label>
        </div>
        ${u.ruolo === 'admin' ? '<p class="sotto" style="margin:0">L\'amministratore ha accesso a tutte le sezioni.</p>'
          : `<details class="perm-dett"${u.ruolo === 'external' ? ' open' : ''}><summary>Accesso alle app e alle sezioni</summary>${u.ruolo !== 'external' ? '' : r5.error
            ? '<p class="sotto">Per assegnare i lavori va prima eseguito su Supabase lo script supabase/correzioni_25_12_2026.sql.</p>'
            : `<div class="campo"><label for="lv-${u.id}">Lavori assegnati (numeri separati da virgola)</label><input id="lv-${u.id}" type="text" value="${esc(lavoriDi(u.id))}" data-lavori="${u.id}" autocapitalize="characters" spellcheck="false" placeholder="es. C26181, C26182">
              <small class="sotto">L'esterno vede solo i documenti, gli impianti e i file di questi lavori. Vuoto = non vede nessun documento. Nei computi vede anche i prezzi.</small></div>`}${blocchi}</details>`}
        <details class="perm-dett"><summary>E-mail e password</summary>
          <div class="griglia-campi">
            <div class="campo"><label for="em-${u.id}">E-mail collegata</label>
              <div class="campo-riga"><input id="em-${u.id}" type="email" value="${senzaEmail(u.email) ? '' : esc(u.email || '')}" placeholder="nessuna" autocapitalize="none" spellcheck="false">
              <button type="button" class="btn" data-email="${u.id}"><i class="ti ti-mail" aria-hidden="true"></i>Salva</button></div>
              <small class="sotto">Lascia vuoto e salva per togliere l'e-mail: si entra solo con il nome utente.</small></div>
            ${io ? '<div class="campo"><span class="sotto">La tua password la cambi dal menu in alto › Cambia password.</span></div>' : `<div class="campo"><label for="pw-${u.id}">Nuova password</label>
              <div class="campo-riga"><input id="pw-${u.id}" type="text" minlength="8" autocomplete="new-password" spellcheck="false" placeholder="almeno 8 caratteri">
              <button type="button" class="btn" data-pw="${u.id}"><i class="ti ti-key" aria-hidden="true"></i>Imposta</button></div></div>`}
          </div>
          ${io ? '' : `<div class="azioni"><button type="button" class="btn btn-err" data-elimina="${u.id}" data-nome="${esc(u.nome || u.utente || '')}"><i class="ti ti-trash" aria-hidden="true"></i>Elimina utente</button></div>`}
        </details>
      </div>`;
    }).join('')}</div>`;
  const nuMsg = (testo, ok) => { const m = $('nu-msg'); m.textContent = testo; m.className = 'msg' + (ok ? ' ok' : ' err'); };
  $('nu-genera').onclick = () => { $('nu-pw').value = generaPassword(); };
  $('nu-utente').oninput = e => { e.target.value = e.target.value.toLowerCase().replace(/\s+/g, '.'); };
  $('nu-nome').onblur = () => { if (!$('nu-utente').value.trim()) $('nu-utente').value = $('nu-nome').value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '.').replace(/[^a-z0-9._-]/g, '').slice(0, 30); };
  $('nu-form').onsubmit = async e => {
    e.preventDefault();
    const b = e.target.querySelector('[type=submit]'); b.disabled = true;
    const ut = $('nu-utente').value.trim().toLowerCase(), pw = $('nu-pw').value;
    const r = await sb.rpc('crea_utente', { p_utente: ut, p_nome: $('nu-nome').value.trim(), p_password: pw, p_ruolo: $('nu-ruolo').value, p_email: $('nu-email').value.trim() || null });
    b.disabled = false;
    if (r.error) return nuMsg('Utente non creato: ' + erroreSql(r.error));
    await sezioneUtenti(corpo);
    nuMsg(`Utente creato. Comunica a ${$('nu-nome').value || ut}: nome utente «${ut}» e la password scelta; potrà cambiarla dal menu › Cambia password.`, true);
    avviso('ok', `Utente «${esc(ut)}» creato.`);
  };
  corpo.querySelector('.utenti').addEventListener('click', async e => {
    const t = e.target.closest('button[data-email], button[data-pw], button[data-elimina]'); if (!t) return;
    let r;
    if (t.dataset.email) {
      const v = $('em-' + t.dataset.email).value.trim();
      r = await sb.rpc('collega_email', { p_id: t.dataset.email, p_email: v || null });
      if (!r.error) { avviso('ok', v ? `E-mail collegata: ${esc(v)}.` : 'E-mail tolta: si entra con il nome utente.'); return sezioneUtenti(corpo); }
    } else if (t.dataset.pw) {
      const v = $('pw-' + t.dataset.pw).value;
      if (v.length < 8) { avviso('err', 'La password deve avere almeno 8 caratteri.'); return; }
      r = await sb.rpc('imposta_password', { p_id: t.dataset.pw, p_password: v });
      if (!r.error) { $('pw-' + t.dataset.pw).value = ''; avviso('ok', 'Password impostata: comunicala all\'utente.'); return; }
    } else if (t.dataset.elimina) {
      if (t.dataset.conferma !== '1') {   // due passaggi: il primo tocco chiede conferma
        t.dataset.conferma = '1'; t.innerHTML = '<i class="ti ti-trash" aria-hidden="true"></i>Conferma: elimina definitivamente';
        setTimeout(() => { if (t.isConnected) { t.dataset.conferma = ''; t.innerHTML = '<i class="ti ti-trash" aria-hidden="true"></i>Elimina utente'; } }, 6000);
        return;
      }
      r = await sb.rpc('elimina_utente', { p_id: t.dataset.elimina });
      if (!r.error) { avviso('ok', `Utente ${esc(t.dataset.nome)} eliminato.`); return sezioneUtenti(corpo); }
    }
    if (r && r.error) avviso('err', 'Modifica non salvata: ' + esc(erroreSql(r.error)));
  });
  corpo.querySelector('.utenti').addEventListener('change', async e => {
    if (e.target.id && /^(em|pw)-/.test(e.target.id)) return;
    const t = e.target; let r;
    if (t.dataset.ruolo) r = await sb.from('profili').update({ ruolo: t.value }).eq('id', t.dataset.ruolo);
    else if (t.dataset.disatt) r = await sb.from('profili').update({ disattivato: t.checked }).eq('id', t.dataset.disatt);
    else if (t.dataset.lavori) {
      const v = [...new Set(t.value.split(/[,;\s]+/).map(x => x.trim().toUpperCase()).filter(Boolean))];
      r = await sb.from('esterni_lavori').delete().eq('utente', t.dataset.lavori);
      if (!r.error && v.length) r = await sb.from('esterni_lavori').insert(v.map(lavoro => ({ utente: t.dataset.lavori, lavoro })));
      if (!r.error) t.value = v.join(', ');
    }
    else if (t.dataset.utente) {
      const v = t.value.trim().toLowerCase();
      if (!/^[a-z0-9._-]{3,30}$/.test(v)) { avviso('err', 'Il nome utente deve avere da 3 a 30 caratteri: lettere, numeri, punto, trattino.'); return; }
      r = await sb.from('profili').update({ utente: v }).eq('id', t.dataset.utente);
      if (r.error && /duplicate|unique/i.test(r.error.message)) { avviso('err', 'Questo nome utente è già usato.'); return; }
    }
    else if (t.dataset.perm) {
      const [utente, app, sezione] = t.dataset.perm.split('|');
      r = t.value ? await sb.from('permessi').upsert({ utente, app, sezione, livello: t.value })
                  : await sb.from('permessi').delete().match({ utente, app, sezione });
    } else return;
    if (r.error) { avviso('err', 'Modifica non salvata: ' + esc(erroreIt(r.error))); if (t.dataset.ruolo || t.dataset.disatt) sezioneUtenti(corpo); }
    else { avviso('ok', 'Salvato.'); if (t.dataset.ruolo) sezioneUtenti(corpo); }
  });
}

// ---------------- Backup e ripristino (una voce per ogni app) ----------------
function sezioneBackup(corpo) {
  const APPS = [['commesse', 'Gestione documenti commesse', 'folders', 'Backup e ripristino'], ['fv', 'Archivio impianti FV', 'solar-panel', 'Backup'],
    ['cavi', 'Gestione cavi', 'plug', 'Backup'], ['pulsantiere', 'Pulsantiere domotica', 'device-tablet', 'Backup'], ['luci', 'Progettazione luci', 'bulb', 'Backup']];
  corpo.innerHTML = `<p class="sotto">Ogni app ha il suo backup: scarica un file con tutti i suoi dati o ripristina un file salvato prima.
    Con il piano gratuito di Supabase non ci sono copie automatiche dell'archivio centrale: scarica i backup con regolarità e tienili in una cartella sincronizzata.</p>
    <div class="lista">${APPS.map(([k, n, i, l]) => `<button class="riga" data-bk="${k}" data-lab="${esc(l)}" data-nome="${esc(n)}" data-ico="${i}">
      <span class="riga-ico"><i class="ti ti-${i}" aria-hidden="true"></i></span><span class="riga-testo"><b>${esc(n)}</b><small>Apri ${esc(l)}</small></span>
      <i class="ti ti-chevron-right" aria-hidden="true"></i></button>`).join('')}</div>
    <div class="card" style="margin-top:12px"><h2 style="margin-top:0"><i class="ti ti-calculator" aria-hidden="true"></i> Calcolo impianto TV</h2>
      <p class="sotto">I disegni TV <b>non sono nel backup di Gestione cavi</b>: si salvano da qui.</p>
      <div class="azioni"><button type="button" class="btn" id="tv-bk"><i class="ti ti-download" aria-hidden="true"></i>Scarica i disegni TV</button>
        <button type="button" class="btn" id="tv-rip"><i class="ti ti-refresh" aria-hidden="true"></i>Ripristina da file</button><input type="file" id="tv-file" accept=".json,application/json" hidden></div>
      <p class="msg" id="tv-msg" role="status"></p></div>
    <p class="sotto">I file allegati (foto, PDF, autotest) non sono nei backup delle app: stanno nell'archivio file di Supabase.</p>`;
  $('tv-bk').onclick = async () => {
    const { archivio } = await import('../sezioni/calcolo_tv_archivio.js');
    try {
      const d = (await archivio(sb).elenco()).map(({ id, dati }) => ({ id, dati }));
      if (!d.length) return msg('tv-msg', 'Nessun disegno TV da salvare.', true);
      const a = document.createElement('a'), u = URL.createObjectURL(new Blob([JSON.stringify({ tipo: 'fusaro-tv', versione: 1, data: new Date().toISOString(), disegni: d })], { type: 'application/json' }));
      a.href = u; a.download = `Backup_TV_${new Date().toLocaleDateString('sv-SE')}.json`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 30000);
      msg('tv-msg', `${d.length} ${d.length === 1 ? 'disegno salvato' : 'disegni salvati'} nel file.`, true);
    } catch (e) { msg('tv-msg', 'Backup non riuscito. ' + erroreIt(e)); }
  };
  $('tv-rip').onclick = () => $('tv-file').click();
  $('tv-file').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      let j; try { j = JSON.parse(await f.text()); } catch { return msg('tv-msg', 'Il file non è un backup valido.'); }
      if (j?.tipo !== 'fusaro-tv' || !Array.isArray(j.disegni) || j.disegni.some(x => !x?.id || typeof x.dati !== 'object' || !x.dati)) return msg('tv-msg', 'Il file non è un backup dei disegni TV.');
      const { archivio } = await import('../sezioni/calcolo_tv_archivio.js'), a = archivio(sb), gia = new Set((await a.elenco()).map(x => x.id)), n = j.disegni.filter(x => gia.has(x.id)).length;
      if (!confirm(`${j.disegni.length} disegni nel file: ${j.disegni.length - n} nuovi, ${n} già presenti che verranno sostituiti con quelli del file. Procedere?`)) return;
      for (const x of j.disegni) await a.salva(String(x.id), x.dati);
      msg('tv-msg', `Ripristinati ${j.disegni.length} disegni.`, true);
    } catch (err) { msg('tv-msg', 'Ripristino non riuscito. ' + erroreIt(err)); }
  };
  corpo.querySelector('.lista').onclick = e => {
    const b = e.target.closest('[data-bk]'); if (!b) return;
    apriScheda({ codice: 'backup-' + b.dataset.bk, nome: 'Backup · ' + b.dataset.nome.split(' ').pop(), icona: b.dataset.ico, pagina: `app/${b.dataset.bk}/?apri=${b.dataset.lab}` });
  };
}

// ---------------- Versione ----------------
// Da aggiornare a ogni pubblicazione (AGGIORNARE.md): serve a vedere subito se il browser ha la versione nuova.
const VERSIONE = '25/12/2026 · 50';
function nuovaVersione() {
  if ($('nuova-versione')) return;
  const d = document.createElement('div'); d.id = 'nuova-versione'; d.setAttribute('role', 'status');
  d.innerHTML = '<span>È disponibile una nuova versione del portale.</span><button class="btn">Ricarica</button>';
  d.querySelector('button').onclick = () => location.reload();
  document.body.appendChild(d);
}

// ---------------- Avvio ----------------
(async () => {
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    const gia = !!navigator.serviceWorker.controller;   // già gestita da una versione precedente
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => {});
    // dopo un aggiornamento del sito la pagina aperta resta quella vecchia: lo si dice invece di lasciarla all'insaputa
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (gia) nuovaVersione(); });
  }
  $('menu-ver').textContent = 'Versione ' + VERSIONE;
  if (!configurato) {
    leggiPrefs();
    await caricaSezioni();
    instrada();
    leggiSchede(); preparaFissate(); mostraScheda(attiva);
    avviso('warn', 'Anteprima: l\'archivio centrale non è ancora collegato. Le app funzionano già, ma i dati restano solo su questo dispositivo. Per collegarlo inserisci indirizzo e chiave di Supabase in <code>shared/config.js</code>.');
    return;
  }
  try {
    sb = await client();
    sb.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY') mostra('v-password'); });
    if (location.hash.includes('type=recovery')) { mostra('v-password'); return; }
    const s = await fz.sessione();
    if (s) await dopoAccesso(); else mostraAccesso();
  } catch (err) {
    avviso('err', 'Non riesco a collegarmi all\'archivio: ' + esc(err.message));
    mostraAccesso();
  }
})();
