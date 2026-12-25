/* Ponte tra le app trasferite e l'archivio centrale.
 *
 * Le app (Commesse, FV, Cavi, Pulsantiere, Luci) sono copiate così come erano negli
 * artefatti, con tutte le loro formule e i loro calcoli. Negli artefatti salvavano i dati
 * tramite window.claude.use('db' | 'user' | 'downloads' | 'assets'). Questo file fornisce
 * lo stesso window.claude, ma i dati vanno nell'archivio centrale (Supabase) e l'utente
 * è quello del login unico. Il codice delle app non cambia.
 *
 * Va caricato per primo nella <head> dell'app, dopo config.js:
 *   <script>window.FZ_PONTE = { app:'cavi', utenti:'utenti', sessione:'pp.sessione' }</script>
 *   <script src="../../shared/config.js"></script>
 *   <script src="../../shared/ponte.js"></script>
 */
(function () {
  'use strict';
  const P = window.FZ_PONTE || {};
  const APP = P.app;
  const BASE = new URL('../', document.currentScript.src).href;   // radice del sito
  const vaiA = url => { (window.top !== window ? window.top : window).location.href = url; };   // anche da dentro una scheda
  const CFG = window.FZ_CONFIG || {};
  const configurato = !!(CFG.supabaseUrl && CFG.supabaseAnonKey);

  // ---------- localStorage separato per ogni app (prima ognuna aveva il suo dominio) ----------
  // Le chiavi 'fusaro-…' e 'sb-…' sono comuni a tutto il sito e restano senza prefisso.
  const cariche = { n: 0, viste: 0 };   // raccolte in arrivo: la schermata d'apertura aspetta i dati, così la Home non cambia sotto gli occhi
  const PREF = 'app.' + APP + '.';
  const comune = k => /^(fusaro-|sb-)/.test(String(k));
  const S = Storage.prototype, g = S.getItem, st = S.setItem, rm = S.removeItem;

  // ---------- Aspetto comune (tema, palette, vetro, tono) ----------
  // Si sceglie nella pagina iniziale o in qualsiasi app e vale ovunque: ogni app lo legge
  // nella sua chiave di sempre, con i nomi che già usava.
  const LOOK_K = 'fusaro-look', LOOK_BASE = { tema: 'auto', palette: 'classica', glass: true, tone: 'grigio' };
  const lookSalvato = () => { try { return { ...LOOK_BASE, ...(JSON.parse(g.call(localStorage, LOOK_K)) || {}) }; } catch (e) { return { ...LOOK_BASE }; } };
  // "Automatico" lo risolvo qui in chiaro o scuro: in modalità automatica alcune app originali
  // mescolavano colori chiari e scuri (riquadri bianchi con testo chiaro). Così ogni app riceve un tema preciso.
  const scuroSistema = () => { try { return matchMedia('(prefers-color-scheme: dark)').matches; } catch (e) { return false; } };
  const risolto = () => scuroSistema() ? 'dark' : 'light';
  const lookGlobale = () => { const l = lookSalvato(); return l.tema === 'auto' ? { ...l, tema: risolto() } : l; };
  // Nelle app React (Cavi, Pulsantiere, Luci) la penombra si chiama 'dim', nelle altre 'mid'
  const aDim = t => t === 'mid' ? 'dim' : t, daDim = t => t === 'dim' ? 'mid' : (t || 'auto');
  const ADATTA = {
    commesse: { chiave: 'dico-theme',
      leggi: (o, l) => ({ ...(o || {}), t: l.tema, p: l.palette, g: l.glass, k: l.tone }),
      estrai: o => ({ tema: o.t || 'auto', palette: o.p || 'classica', glass: o.g !== false, tone: o.k === 'caldo' ? 'caldo' : 'grigio' }) },
    fv: { chiave: 'archivio-fv-aspetto',
      leggi: (o, l) => ({ ...(o || {}), theme: l.tema === 'auto' ? 'system' : l.tema, accent: l.palette, tone: l.tone, glass: l.glass }),
      estrai: o => ({ tema: !o.theme || o.theme === 'system' ? 'auto' : o.theme, palette: o.accent || 'classica', glass: o.glass !== false, tone: o.tone === 'caldo' ? 'caldo' : 'grigio' }) },
    cavi: { chiave: 'pp.settings.v1',
      leggi: (o, l) => ({ ...(o || {}), ui: { ...((o && o.ui) || {}), theme: aDim(l.tema), accent: l.palette, tone: l.tone, glass: l.glass } }),
      estrai: o => o && o.ui ? ({ tema: daDim(o.ui.theme), palette: o.ui.accent || 'classica', glass: o.ui.glass !== false, tone: o.ui.tone === 'caldo' ? 'caldo' : 'grigio' }) : null },
    luci: { chiave: 'fusaro.progettazione.luci.settings',
      leggi: (o, l) => ({ ...(o || {}), theme: aDim(l.tema), accent: l.palette, tone: l.tone, glass: l.glass }),
      estrai: o => o ? ({ tema: daDim(o.theme), palette: o.accent || 'classica', glass: o.glass !== false, tone: o.tone === 'caldo' ? 'caldo' : 'grigio' }) : null },
  };
  ADATTA.pulsantiere = ADATTA.cavi;
  const AD = ADATTA[APP];
  let timerLook = null;
  // All'avvio le app scrivono il loro aspetto predefinito: lo ignoro e tengo solo i cambi
  // fatti dall'utente (dopo i primi secondi), così l'aspetto comune non viene sovrascritto.
  const avvioFino = Date.now() + 4000;
  function salvaLook(l) {
    if (!l || Date.now() < avvioFino) return;
    const att = lookSalvato();
    if (att.tema === 'auto' && l.tema === risolto()) l = { ...l, tema: 'auto' };   // resta automatico
    const nuovo = { ...att, ...l };
    if (JSON.stringify(att) === JSON.stringify(nuovo)) return;
    try { st.call(localStorage, LOOK_K, JSON.stringify(nuovo)); } catch (e) {}
    try { if (window.top !== window) window.top.postMessage({ fz: 'look-cambiato' }, location.origin); } catch (e) {}
    clearTimeout(timerLook);
    timerLook = setTimeout(() => { try { if (sb && me) { me.preferenze = { ...(me.preferenze || {}), look: nuovo }; sb.rpc('salva_preferenze', { p: me.preferenze }).then(() => {}, () => {}); } } catch (e) {} }, 800);
  }
  // ---------- Logo dell'impresa: uno solo per tutte le app ----------
  // Sta nell'archivio comune: è il logo della copertina di Commesse (impresa.logoCop = 'lib:<id>', immagini in logosCop).
  // Una copia ('fusaro-logo') resta nel browser perché le app lo leggono subito all'avvio.
  // Cavi: impostazioni.report.logo · Pulsantiere e Luci: impostazioni.pdf.logo · FV: config/copertina.logo
  const LOGO_K = 'fusaro-logo', LOGO_SEZ = { cavi: 'report', pulsantiere: 'pdf', luci: 'pdf' }[APP] || null;
  let logoVisto;   // il logo che l'app ha ricevuto per ultimo (per capire quando l'utente lo cambia)
  const logoLocale = () => { try { const v = g.call(localStorage, LOGO_K); return v == null ? undefined : JSON.parse(v); } catch (e) { return undefined; } };
  const datiLogo = l => (l && typeof l === 'object' ? (l.data || l.url || '') : (typeof l === 'string' ? l : '')) || '';
  function logoInImpostazioni(o) {
    const c = logoLocale();
    if (!LOGO_SEZ || !o || c === undefined) { if (LOGO_SEZ && o && logoVisto === undefined) logoVisto = datiLogo(o[LOGO_SEZ] && o[LOGO_SEZ].logo); if (LOGO_SEZ && o && ragLocale().rag) { const s = { ...(o[LOGO_SEZ] || {}) }; nomeImpresa(s); return { ...o, [LOGO_SEZ]: s }; } return o; }
    const s = { ...(o[LOGO_SEZ] || {}) };
    nomeImpresa(s);
    s.logo = c ? { ...(s.logo && typeof s.logo === 'object' ? s.logo : {}), data: c.d, url: c.d, mime: c.mime, w: c.w, h: c.h } : null;
    logoVisto = c ? c.d : '';
    return { ...o, [LOGO_SEZ]: s };
  }
  // Ragione sociale nei report di Cavi e Domotica: quella di «La mia impresa», finché non se ne scrive una diversa
  const RAG_K = 'fusaro-impresa', DI_SERIE = /^\s*(fusaro impianti s\.?r\.?l\.?)?\s*$/i;
  const ragLocale = () => { try { return JSON.parse(g.call(localStorage, RAG_K)) || {}; } catch (e) { return {}; } };
  window.fzAzienda = () => ragLocale().rag || '';
  function nomeImpresa(s) {
    const c = { cavi: 'azienda', pulsantiere: 'runHead' }[APP], r = ragLocale(); if (!c || !r.rag) return;
    if (DI_SERIE.test(s[c] || '') || s[c] === r.prima) s[c] = r.rag;
  }
  function logoDaImpostazioni(o) {
    if (!LOGO_SEZ || !o) return;
    const l = o[LOGO_SEZ] && o[LOGO_SEZ].logo, d = datiLogo(l);
    if (Date.now() < avvioFino || logoVisto === undefined) { logoVisto = d; return; }   // scritture automatiche dell'avvio
    if (d === logoVisto) return;
    logoVisto = d;
    impostaLogo(d, l).catch(() => {});
  }
  const chiave = (self, k) => comune(k) || self !== window.localStorage ? k : PREF + k;
  S.getItem = function (k) {
    const v = g.call(this, chiave(this, k));
    if (AD && this === window.localStorage && k === AD.chiave) {
      let o = null; try { o = v ? JSON.parse(v) : null; } catch (e) {}
      return JSON.stringify(logoInImpostazioni(AD.leggi(o, lookGlobale())));
    }
    return v;
  };
  S.setItem = function (k, v) {
    const r = st.call(this, chiave(this, k), v);
    if (AD && this === window.localStorage && k === AD.chiave) { try { const o = JSON.parse(v); salvaLook(AD.estrai(o)); logoDaImpostazioni(o); } catch (e) {} }
    return r;
  };
  S.removeItem = function (k) { return rm.call(this, chiave(this, k)); };

  // ---------- Identità del login unico, salvata dalla pagina iniziale ----------
  let ident = null;
  try { ident = JSON.parse(g.call(localStorage, 'fusaro-identita') || 'null'); } catch (e) {}
  // Sessione interna dell'app già pronta: l'app entra da sola con l'utente del login unico.
  // Gli utenti dell'app hanno una "password" fissa che nessuno digita: serve solo perché l'app
  // non mostri l'avviso "account senza password" (l'accesso vero è quello della pagina iniziale).
  const SEGNO = 'fusaro-accesso-unico';
  if (configurato && ident && P.sessione) {
    let sid = '';
    try { sid = (JSON.parse(g.call(localStorage, PREF + P.sessione) || '{}') || {}).sid || ''; } catch (e) {}
    try { st.call(localStorage, PREF + P.sessione, JSON.stringify({ u: ident.id, h: SEGNO.slice(0, 24), at: Date.now(), sid })); } catch (e) {}
  }

  // ---------- Testata unica, uguale in tutte le app ----------
  // La Home, il logo, il titolo e le schede interne di ogni app sono già nella pagina iniziale:
  // qui li nascondo e al loro posto metto il selettore delle sezioni dell'app (lo stesso ovunque).
  // Restano i comandi propri dell'app: annulla/ripeti, guida e il menu con archivi e impostazioni.
  const NOMI = { commesse: ['Gestione commesse', 'folders'], fv: ['Archivio impianti FV', 'solar-panel'], cavi: ['Gestione cavi', 'plug'],
    pulsantiere: ['Pulsantiere domotica', 'device-tablet'], luci: ['Progettazione luci', 'bulb'] };
  const inScheda = window.top !== window;
  const norm = t => String(t || '').trim().toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ');
  const escH = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const tastoHome = () => document.querySelector('.tb-logo, #btn-home, [aria-label="Vai alla Home"]');
  const mieSezioni = () => { try { return (JSON.parse(g.call(localStorage, 'fusaro-sezioni') || '[]') || []).filter(z => z.app === APP && z.apri); } catch (e) { return []; } };
  let corrente = '';

  // Vai a una sezione: se serve torno alla Home dell'app e premo la sua tessera con quel nome
  function trovaTessera(cerca) {
    return [...document.querySelectorAll('button, a, [role=button], [data-view], [data-go]')].find(e =>
      !e.closest('#fz-testa') && e.offsetParent !== null &&
      (e.innerText || '').split('\n').some(r => { const x = norm(r); return x === cerca || x.replace(/\s*(beta|nuovo|new)$/, '') === cerca; }));
  }
  let navigazione = null;
  // Alcune app, finendo di caricare i dati, tornano da sole alla loro Home: se la tessera
  // della sezione è di nuovo a schermo dopo il clic, la ripremo (per circa 15 secondi)
  function ricontrolla(cerca) {
    let n = 0;
    const giro = () => {
      if (++n > 7 || norm(corrente) !== cerca) return;
      const h = tastoHome(), inHome = h && (h.classList.contains('is-on') || h.getAttribute('aria-current') === 'page');
      const el = trovaTessera(cerca);
      if (el && (inHome || el.closest('.hm, .tiles, .home, [data-home]') || /^(home)$/i.test(document.body.dataset.view || ''))) el.click();
      setTimeout(giro, 2000);
    };
    setTimeout(giro, 1500);
  }
  function vaiSezione(nome, primaHome) {
    if (navigazione) navigazione();
    const cerca = norm(nome); let fatto = false, homeFatta = false, menuFatto = false;
    corrente = nome; aggiornaEtichetta();
    const prova = () => {
      if (fatto) return;
      const el = trovaTessera(cerca);
      if (el) { fatto = true; stop(); setTimeout(() => el.click(), 50); if (/[?&]apri=/.test(location.search)) history.replaceState(null, '', location.pathname); ricontrolla(cerca); }
    };
    const home = () => { homeFatta = true; const h = tastoHome(); if (h) { h.click(); setTimeout(prova, 250); return true; } return false; };
    const obs = new MutationObserver(prova);
    // Se la tessera non c'è (l'app ha riaperto l'ultima schermata) torno alla Home;
    // se è una voce del menu dell'app (es. "Backup e ripristino") apro il menu
    const passo = setInterval(() => {
      if (fatto) return stop();
      if (!homeFatta && home()) return;
      if (!menuFatto && ident) {
        const m = document.querySelector('[data-mn], #btn-menu, .mn > button') ||
          [...document.querySelectorAll('button')].find(b => b.offsetParent !== null && !b.closest('#fz-testa') && norm(b.innerText).split(' ')[0] === norm(ident.id));
        if (m) { menuFatto = true; m.click(); setTimeout(prova, 300); }
      }
    }, primaHome ? 1200 : 2500);
    const fine = setTimeout(stop, 20000);
    function stop() { obs.disconnect(); clearInterval(passo); clearTimeout(fine); if (navigazione === stop) navigazione = null; }
    navigazione = stop;
    // Cavi: la barra delle modalità (nascosta) cambia sezione senza passare dalla Home
    const diretto = () => { const b = [...document.querySelectorAll('[data-fz-riga] .seg:not([aria-label="Annulla e ripeti"]) button')].find(x => (x.innerText || '').split('\n').some(r => norm(r).replace(/\s*(beta|nuovo|new)$/, '') === cerca));
      if (b) { fatto = true; stop(); b.click(); if (/[?&]apri=/.test(location.search)) history.replaceState(null, '', location.pathname); return true; } return false; };
    const parti = () => { obs.observe(document.body, { childList: true, subtree: true }); if (primaHome) { if (!diretto()) home(); } else prova(); };
    if (document.body) parti(); else document.addEventListener('DOMContentLoaded', parti);
  }
  // ?apri=Computi: apertura diretta dalla tessera della pagina iniziale
  const daAprire = new URLSearchParams(location.search).get('apri');
  if (daAprire) vaiSezione(daAprire, false);
  // Dalla pagina iniziale: un'altra sezione della stessa app, nella stessa scheda
  // L'aspetto è stato cambiato altrove (pagina iniziale o altra scheda): ricarico l'app, ma mai mentre si scrive
  window.addEventListener('message', e => {
    if (e.origin !== location.origin || !e.data || e.data.fz !== 'look') return;
    const via = () => { if ((window.fzScrivendo && window.fzScrivendo()) || (window.fzStato && (window.fzStato.occupata() || window.fzStato.daSalvare()))) return setTimeout(via, 1500); location.reload(); };
    setTimeout(via, 200);
  });
  window.addEventListener('message', e => {
    if (e.origin !== location.origin || !e.data || e.data.fz !== 'apri' || !e.data.apri) return;
    vaiSezione(e.data.apri, true);
  });

  const CSS_TESTA = `
html[data-fz-unico] [data-fz-via], html[data-fz-unico] .wtabs, html[data-fz-unico] #wtabs, html[data-fz-unico] [data-fz-riga] .seg:not([aria-label="Annulla e ripeti"]){display:none!important}
@media (max-width:520px){html[data-fz-unico] #menu-u{display:none!important}}
html[data-fz-unico] [data-fz-riga]{display:flex!important;flex-wrap:wrap!important;align-items:center!important;justify-content:space-between!important;gap:8px 12px!important;min-height:56px!important;padding-top:8px!important;padding-bottom:8px!important;box-sizing:border-box}
#fz-testa{display:flex;align-items:center;gap:8px;min-width:0;flex:1 1 auto;font:inherit;color:inherit;position:relative}
#fz-testa .fz-b{display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:0 12px;border-radius:10px;border:1px solid color-mix(in srgb,currentColor 16%,transparent);background:color-mix(in srgb,currentColor 5%,transparent);color:inherit;font-family:inherit;font-size:15px;font-weight:600;line-height:1.2;letter-spacing:0;text-transform:none;cursor:pointer;max-width:100%;min-width:0;text-decoration:none;box-sizing:border-box}
#fz-testa .fz-b:hover{background:color-mix(in srgb,currentColor 10%,transparent)}
#fz-testa .fz-b:focus-visible,#fz-menu button:focus-visible,#fz-menu a:focus-visible{outline:2px solid var(--fz-acc);outline-offset:2px}
html[data-fz-unico] :is(input,textarea)::placeholder{color:color-mix(in srgb,currentColor 58%,transparent)!important;opacity:1!important}
#fz-testa .fz-logo-a{display:inline-flex;align-items:center;flex:none;height:40px;padding:0 8px;border-radius:10px;background:rgba(255,255,255,.94);border:1px solid color-mix(in srgb,currentColor 16%,transparent);box-sizing:border-box}
#fz-testa .fz-logo-a img{display:block;height:26px;width:auto}
#fz-testa .fz-logo-a:focus-visible{outline:2px solid var(--fz-acc);outline-offset:2px}
@media (max-width:520px){#fz-testa .fz-logo-a{padding:0 6px}#fz-testa .fz-logo-a img{height:19px}}
@media (max-width:430px){#fz-testa .fz-aiuto{display:none}}
#fz-testa .fz-casa,#fz-testa .fz-aiuto{width:40px;padding:0;justify-content:center;flex:none}
#fz-testa .fz-t{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
#fz-testa .fz-sez{font-weight:400;opacity:.7}
#fz-testa .ti,#fz-menu .ti{width:18px;height:18px}
#fz-testa .fz-v{width:14px;height:14px;opacity:.7;flex:none}
#fz-testa .fz-ante{font-size:12px;color:#b26b00;white-space:nowrap}
#fz-menu{position:fixed;z-index:2147483000;min-width:240px;max-width:calc(100vw - 24px);max-height:min(70vh,560px);overflow:auto;padding:6px;border-radius:12px;border:1px solid color-mix(in srgb,var(--fz-ink) 14%,transparent);background:var(--fz-bg);color:var(--fz-ink);box-shadow:0 16px 40px -12px rgba(0,0,0,.45);font:500 14.5px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;box-sizing:border-box}
#fz-menu[hidden]{display:none}
#fz-menu .fz-tit{padding:8px 10px 6px;font-size:12px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;opacity:.6}
#fz-menu button,#fz-menu a{display:flex;align-items:center;gap:10px;width:100%;min-height:44px;padding:0 10px;border:0;border-radius:8px;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer;text-decoration:none;box-sizing:border-box}
#fz-menu button:hover,#fz-menu a:hover{background:color-mix(in srgb,var(--fz-ink) 8%,transparent)}
#fz-menu [aria-current="true"]{background:color-mix(in srgb,var(--fz-acc) 16%,transparent);font-weight:600}
#fz-menu [aria-current="true"] .ti{color:var(--fz-acc)}
#fz-menu hr{border:0;border-top:1px solid color-mix(in srgb,var(--fz-ink) 12%,transparent);margin:6px 4px}
@media (max-width:520px){#fz-testa .fz-sez{display:none}}
#fz-testa .fz-breve{display:none}
/* menu con archivi e account: sempre sotto il suo pulsante e dentro lo schermo (vedi sistemaMenu) */
html[data-fz-unico] .mn-p{overflow:auto;overscroll-behavior:contain}
/* Impostazioni in un posto solo: il menu con il proprio nome. Resta visibile se trovato con la ricerca */
html[data-fz-unico] .hm-more:not([open]){display:none!important}
/* contrasti */
html[data-fz-unico] .mono.opacity-70{opacity:.95!important}
html[data-fz-unico] button.sel :is(.muted,.n){color:inherit!important;opacity:.9}
html[data-fz-unico] .chip.c-st{color:var(--accent-ink)!important}
/* telefono: testata su una riga sola */
@media (max-width:640px){
#fz-testa .fz-lungo,#fz-testa .fz-aiuto{display:none}#fz-testa .fz-breve{display:inline}html[data-fz-unico] [data-fz-riga] button:disabled:is([title="Niente da ripetere"],[data-hist="r"]){display:none!important}
html[data-fz-unico] [data-fz-riga]{flex-wrap:nowrap!important;gap:6px!important}
#fz-testa{gap:6px;flex:1 1 0;min-width:0}#fz-testa .fz-b{padding:0 9px;gap:6px;font-size:14.5px;min-width:0}#fz-testa .fz-sel>.ti:first-child{display:none}
#fz-testa .fz-logo-a{width:40px;padding:0 5px;justify-content:flex-start;overflow:hidden}#fz-testa .fz-logo-a img{height:28px;width:28px;object-fit:cover;object-position:left center;max-width:none}
html[data-fz-unico] [data-fz-riga]>:not(#fz-testa):not([data-fz-via]){flex:0 0 auto!important;flex-wrap:nowrap!important;margin:0!important;width:auto!important}}
/* dita: comandi alti almeno 40 punti su telefono e tablet */
@media (pointer:coarse){
html[data-fz-unico] :is(.btn,.btn-sm,.ibtn,.ghost,.cotab,.tab,select,summary,.filters button,.tabs button,[data-fz-riga] button,button.tree){min-height:40px}
html[data-fz-unico] :is(.gd-b,.ibtn){min-width:40px;min-height:40px}
html[data-fz-unico] :is(.btn-sm,.btn.sm):not(.marr *){min-width:40px;justify-content:center}
html[data-fz-unico] summary:not(.btn){min-height:0;padding-top:10px;padding-bottom:10px}
html[data-fz-unico] input:is([type=text],[type=search],[type=number],[type=date],[type=email],[type=tel],[type=password],:not([type])){min-height:40px}}
/* ---- stessa Home in tutte le app: fondo, ricerca, tessere, righe, etichette ---- */
html[data-fz-unico][data-fz-app="commesse"][data-glass] body{background:radial-gradient(55vmax 45vmax at 6% 0%,color-mix(in srgb,#ff9d5c 28%,var(--bg)) 0%,transparent 62%),radial-gradient(55vmax 45vmax at 100% 8%,color-mix(in srgb,#5b9bff 26%,var(--bg)) 0%,transparent 62%),radial-gradient(60vmax 50vmax at 72% 100%,color-mix(in srgb,#9b7bff 24%,var(--bg)) 0%,transparent 62%),radial-gradient(50vmax 40vmax at 0% 100%,color-mix(in srgb,#3fd1b5 24%,var(--bg)) 0%,transparent 62%),var(--bg)!important;background-attachment:fixed!important}
html[data-fz-unico] :is(.hm-tile,.hm-row,.hm-prow,.hm-cell,.hm-card,.hm-mini){animation:none!important}
html[data-fz-unico][data-fz-app][data-fz-app] input:is([placeholder^="Cerca applic"],[placeholder^="Cerca sezioni"]){min-height:40px!important;padding:8px 12px 8px 38px!important;border-radius:10px!important;font-size:14.5px!important;background-image:url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 24 24%27 fill=%27none%27 stroke=%27%238b9098%27 stroke-width=%272%27 stroke-linecap=%27round%27%3E%3Ccircle cx=%2711%27 cy=%2711%27 r=%277%27/%3E%3Cpath d=%27m20 20-3.5-3.5%27/%3E%3C/svg%3E")!important;background-repeat:no-repeat!important;background-position:12px center!important;background-size:16px!important}
html[data-fz-unico] :has(> input:is([placeholder^="Cerca applic"],[placeholder^="Cerca sezioni"]))>svg{display:none!important}
@media (min-width:641px){html[data-fz-unico] .hm-tile{padding:16px 14px 32px!important;min-height:168px!important}html[data-fz-unico] .hm-ic{width:46px!important;height:46px!important}}
html[data-fz-unico] .hm-tile{border:1px solid color-mix(in srgb,currentColor 16%,transparent)!important}
html[data-fz-unico] .hm-ic{border-radius:12px!important}
html[data-fz-unico] .hm-sb{color:color-mix(in srgb,currentColor 78%,transparent)!important}
html[data-fz-unico] :is(.hm-row,.hm-prow){border-radius:12px!important;border:1px solid color-mix(in srgb,currentColor 16%,transparent)!important;font-size:14.5px!important}
html[data-fz-unico][data-fz-app][data-fz-app] .hm-resume{border-radius:16px!important;border:1px solid var(--accent)!important;background:color-mix(in srgb,var(--accent) 14%,transparent)!important}
html[data-fz-unico] :is(h2,h3).lbl~button.primary,html[data-fz-unico] .hm-h>button:last-child{margin-left:auto}
html[data-fz-unico] :is(.hm,main,#view) .lbl{font-weight:600;letter-spacing:.06em}
/* avvisi e pallini degli artefatti (novità, backup della singola app): ora ci pensa la pagina iniziale */
html[data-fz-unico] [data-fz-riga] .dot:not(#menu-dot),html[data-fz-unico] #menu-dot.on,html[data-fz-unico] #btn-menu.is-new::after,html[data-fz-unico] #btn-menu.is-new::before{display:none!important}
html[data-fz-unico] .hm-top{justify-content:space-between!important}html[data-fz-unico] .hm-top>button:last-child{margin-left:auto}
html[data-fz-unico] [data-fz-backup]>:is(.badge,.hm-dot,.chip,.bdg,b,em,i):last-child{display:none!important}
/* pulsante principale premuto: il testo restava dello stesso colore del fondo */
html[data-fz-unico] .btn-pri[aria-pressed="true"]{color:var(--accent-ink)!important}
/* campo numerico con un testo che non è un numero */
html[data-fz-unico] input[data-fz-nonnumero]{border-color:#b42318!important;box-shadow:0 0 0 2px color-mix(in srgb,#b42318 35%,transparent)!important}
/* contrasti in penombra (almeno 4,5) */
html[data-fz-unico] .pp.pp.pp.pp[data-ui="dim"]{--mute:#d3d7db;--ok:#b4ecca;--bad:#ffc6be;--warn:#f7d692}
html[data-fz-unico] .pp[data-ui="dim"] .cmd-pr{color:color-mix(in srgb,var(--accent) 55%,#fff)}
html[data-fz-unico] .pp:not([data-ui="dim"]):not([data-ui="dark"]) .chip-trel{color:color-mix(in srgb,var(--f-trel) 82%,#000)}
html[data-fz-unico] .kf{opacity:1!important}html[data-fz-unico] .blank{opacity:1!important}
html[data-fz-unico][data-theme="mid"]{--fz-mid:1}
html[data-fz-unico][data-theme="mid"]{--mute:#dfe5ea!important}
html[data-fz-unico][data-theme="mid"] .chip.c-sub{color:#f2f6f8!important;background:#4a545c!important}
html[data-fz-unico][data-theme="mid"] :is(summary,.ptitle,h3,.gt)>span:first-child:not([class]){color:color-mix(in srgb,currentColor 60%,#fff)}
/* telefono: niente scorrimento laterale, i testi vanno a capo */
@media (max-width:640px){
html[data-fz-unico] body :where(div,section,form,header,footer,article,aside,main,nav,label,fieldset,details,summary,ul,li,p){min-width:0}
html[data-fz-unico] body :where(.grid,.fld)>:where(span,b,button,input,select,textarea){min-width:0}
html[data-fz-unico] input[id^="qb-"]{min-width:44px}
html[data-fz-unico] .fchip{flex:none;max-width:100%}
html[data-fz-unico] .hm-tile{padding:10px 8px 10px 10px;gap:8px;font-size:13.5px}html[data-fz-unico] .hm-tile .hm-ic{width:38px;height:38px}html[data-fz-unico] .hm-cell>.hm-gd{display:none!important}html[data-fz-unico] .hm-tile{width:100%;min-width:0}html[data-fz-unico] .hm-tile .hm-lb{hyphens:auto}
html[data-fz-unico] :where(.hm,.hm-resume,.hm-prow,.hm-row,.panel,.card,.banner){max-width:100%}
html[data-fz-unico] :is(.hm-resume,.hm-prow,.hm-row,.hm-card) :is(b,span,small){white-space:normal;overflow-wrap:anywhere}
html[data-fz-unico] :is(.dcard-acts,td .row[style*="margin-left:auto"],.row:has(> [data-coopen]):has(> [data-codel])){display:flex!important;flex-wrap:wrap!important}html[data-fz-unico] :is(.dcard-acts,.row:has(> [data-codel]))>.btn{flex:1 1 auto;padding:9px 10px}
html[data-fz-unico] .hm-prow{flex-wrap:wrap}html[data-fz-unico] .hm-prow b{flex:1 1 40%;overflow-wrap:break-word}html[data-fz-unico] .hm-prow .r{flex:0 1 auto;margin-left:0;white-space:normal;overflow-wrap:break-word}
html[data-fz-unico] .fold-h>.shrink-0{flex-shrink:1!important}
html[data-fz-unico] .chip:not(button),html[data-fz-unico] .chip:not(button) *{white-space:normal;overflow-wrap:break-word}
html[data-fz-unico] :is(h1,h2,h3,p,td,th,label,small,.hint,.mute,.muted){overflow-wrap:break-word}
html[data-fz-unico] :is(.btn,.btn-sm,button.primary,button.small,a.btn):not(.ibtn):not(:has(.truncate)){max-width:100%;white-space:normal;height:auto;overflow-wrap:break-word}
}
/* dita: altezza dei comandi che erano rimasti piccoli */
@media (pointer:coarse),(max-width:820px){
html[data-fz-unico] :is(button.chip,.colbtn,.steps button,.fcats button,.flow button,button.small,.pratseg button,.st-b,.tree,button.lhead):not(.marr *){min-height:44px}
html[data-fz-unico] :is(button.chip,.colbtn){padding-top:6px;padding-bottom:6px}
html[data-fz-unico] .chipx{min-width:32px;min-height:32px}
html[data-fz-unico] input:is([type=checkbox],[type=radio]){width:22px;height:22px;flex:none}
html[data-fz-unico] label:has(> input:is([type=checkbox],[type=radio])){min-height:44px;align-items:center}
html[data-fz-unico] td:has(> input[type=checkbox]),html[data-fz-unico] th:has(> input[type=checkbox]){min-width:40px;padding:10px 8px}
html[data-fz-unico] input[type=range]{min-height:32px}
}`;

  // Il menu dell'app si apre allineato al suo pulsante; se uscirebbe dallo schermo lo sposto dentro
  function sistemaMenu() {
    document.querySelectorAll('.mn-p').forEach(p => {
      const b = document.querySelector('[data-mn]') || (p.parentElement && p.parentElement.querySelector('button')); if (!b) return;
      p.style.translate = 'none';
      const r = p.getBoundingClientRect(), q = b.getBoundingClientRect(), W = document.documentElement.clientWidth;
      const x = Math.max(12, Math.min(q.right - r.width, W - r.width - 12)), y = q.bottom + 6;
      p.style.translate = `${Math.round(x - r.left)}px ${Math.round(y - r.top)}px`;
      p.style.maxHeight = Math.max(200, innerHeight - y - 12) + 'px';
    });
  }

  function coloreSolido(el) {   // primo sfondo non trasparente salendo dall'elemento
    for (let e = el; e; e = e.parentElement) {
      const c = getComputedStyle(e).backgroundColor, m = c.match(/rgba?\(([^)]+)\)/);
      if (m) { const v = m[1].split(',').map(Number); if (v.length < 4 || v[3] > 0.6) return `rgb(${v[0]},${v[1]},${v[2]})`; }
    }
    return matchMedia('(prefers-color-scheme: dark)').matches ? '#1b1f24' : '#ffffff';
  }
  function aggiornaEtichetta() {
    const s = document.querySelector('#fz-testa .fz-sez'); if (!s) return;
    s.textContent = corrente ? '· ' + corrente : '';
  }
  function apriMenu(sì) {
    const menu = document.getElementById('fz-menu'), b = document.querySelector('#fz-testa .fz-sel');
    if (!menu || !b) return;
    if (!sì) { menu.hidden = true; b.setAttribute('aria-expanded', 'false'); return; }
    const sez = mieSezioni();
    menu.innerHTML = `<div class="fz-tit">${escH(NOMI[APP] ? NOMI[APP][0] : APP)}</div>` +
      sez.map(z => `<button type="button" role="menuitem" data-fz-apri="${escH(z.apri)}" aria-current="${norm(z.apri) === norm(corrente)}"><i class="ti ti-${escH(z.icona || 'point')}" aria-hidden="true"></i>${escH(z.nome)}</button>`).join('') +
      `${sez.length ? '<hr>' : ''}<button type="button" role="menuitem" data-fz-home><i class="ti ti-layout-grid" aria-hidden="true"></i>Tutte le voci dell'app</button>` +
      (inScheda ? `<button type="button" role="menuitem" data-fz-duplica><i class="ti ti-copy" aria-hidden="true"></i>Apri una copia in un'altra scheda</button>` : '') +
      (configurato ? `<hr><button type="button" role="menuitem" data-fz-aiuto><i class="ti ti-lifebuoy" aria-hidden="true"></i>Richiedi assistenza</button>` : '');
    const row = b.getBoundingClientRect(), ink = getComputedStyle(b).color;
    menu.style.setProperty('--fz-ink', ink);
    menu.style.setProperty('--fz-bg', coloreSolido(b));
    menu.hidden = false; b.setAttribute('aria-expanded', 'true');
    const w = menu.offsetWidth, sotto = innerHeight - row.bottom - 14;
    menu.style.left = Math.max(12, Math.min(row.left, innerWidth - w - 12)) + 'px';
    // sotto il selettore, alto quanto lo spazio disponibile (il resto scorre con dito o rotellina)
    menu.style.maxHeight = Math.max(200, Math.min(sotto, 640)) + 'px';
    menu.style.top = (row.bottom + 6) + 'px';
    const prima = menu.querySelector('[aria-current="true"]') || menu.querySelector('button');
    if (prima) prima.focus({ preventScroll: true });
  }
  // Nelle impostazioni alcune app avevano "Torna alla Home" / "Torna ai progetti": ora c'è il selettore in alto
  const TORNA = /^(torna alla home|torna ai progetti)$/i;
  function nascondiTorna() {
    document.querySelectorAll('.hm-mini:not([data-fz-backup])').forEach(b => { if (/^backup\b/i.test((b.innerText || '').trim())) b.setAttribute('data-fz-backup', ''); });
    document.querySelectorAll('button:not([data-fz-torna])').forEach(b => { if (TORNA.test((b.innerText || b.textContent || '').trim())) { b.setAttribute('data-fz-torna', ''); b.style.display = 'none'; } });
  }
  // Ticket di assistenza (li vedono solo gli amministratori)
  async function apriAiuto() {
    try {
      await avvia();
      const m = await import(BASE + 'shared/assistenza.js');
      const z = mieSezioni().find(s => norm(s.apri) === norm(corrente));
      m.apriAssistenza({ sb, app: APP, sezione: z ? z.nome : corrente || '', nomeApp: NOMI[APP] ? NOMI[APP][0] : APP });
    } catch (e) { console.error(e); }
  }
  function montaTesta() {
    nascondiTorna();
    const h = tastoHome(); if (!h) return;
    const via = h.parentElement, riga = via && via.parentElement; if (!riga) return;
    if (!via.hasAttribute('data-fz-via')) via.setAttribute('data-fz-via', '');
    if (!riga.hasAttribute('data-fz-riga')) riga.setAttribute('data-fz-riga', '');
    let testa = document.getElementById('fz-testa');
    if (testa && testa.parentElement === riga) return;
    if (!testa) {
      testa = document.createElement('div'); testa.id = 'fz-testa';
      const [nome, ico] = NOMI[APP] || [APP, 'apps'], breve = { commesse: 'Commesse', fv: 'Fotovoltaico', cavi: 'Cavi', pulsantiere: 'Pulsantiere', luci: 'Luci' }[APP] || nome;
      // logo Fusaro Impianti al posto del tasto casa: porta alla pagina iniziale
      testa.innerHTML = `<a class="fz-logo-a" href="${BASE}" aria-label="Pagina iniziale" title="Pagina iniziale"><img src="${BASE}shared/logo-fusaro.png" width="438" height="97" alt="Fusaro Impianti"></a>` +
        `<button type="button" class="fz-b fz-sel" aria-haspopup="menu" aria-expanded="false" title="Sezioni di ${escH(nome)}"><i class="ti ti-${ico}" aria-hidden="true"></i><span class="fz-t"><span class="fz-lungo">${escH(nome)}</span><span class="fz-breve">${escH(breve)}</span> <span class="fz-sez"></span></span><i class="ti ti-chevron-down fz-v" aria-hidden="true"></i></button>` +
        (configurato ? `<button type="button" class="fz-b fz-aiuto" aria-label="Richiedi assistenza" title="Richiedi assistenza"><i class="ti ti-lifebuoy" aria-hidden="true"></i></button>`
          : '<span class="fz-ante">Anteprima: dati solo su questo dispositivo</span>');
      testa.querySelector('.fz-logo-a').addEventListener('click', e => {
        if (!inScheda || e.ctrlKey || e.metaKey) return;
        e.preventDefault(); window.top.postMessage({ fz: 'azione', azione: 'home' }, location.origin);
      });
      const aiuto = testa.querySelector('.fz-aiuto'); if (aiuto) aiuto.addEventListener('click', e => { e.stopPropagation(); apriAiuto(); });
      testa.querySelector('.fz-sel').addEventListener('click', e => { e.stopPropagation(); apriMenu(document.getElementById('fz-menu').hidden); });
    }
    riga.insertBefore(testa, riga.firstChild);
    aggiornaEtichetta();
  }
  document.documentElement.setAttribute('data-fz-unico', '');
  document.documentElement.setAttribute('data-fz-app', APP || '');
  // Mentre l'app si prepara (accesso, dati, apertura della sezione) si vede solo una schermata neutra con il logo:
  // prima comparivano per un attimo la vecchia finestra «Accesso», la vecchia barra e le tessere che si disegnavano una alla volta
  try {
    const t = lookGlobale(), fondo = { dark: '#18181b', mid: '#27272a' }[t.tema] || '#f4f4f5', H = document.documentElement;
    const st0 = document.createElement('style');
    st0.textContent = `html.fz-apre{background:${fondo}!important}html.fz-apre body{opacity:0!important;pointer-events:none}html.fz-apre::before{content:"";position:fixed;inset:0;z-index:2147483000;background:${fondo}}` +
      `html.fz-apre::after{content:"";position:fixed;z-index:2147483001;left:50%;top:42%;width:190px;height:50px;transform:translate(-50%,-50%);border-radius:12px;background:${t.tema === 'light' ? 'transparent' : 'rgba(255,255,255,.94)'} url("${BASE}shared/logo-fusaro.png") center/166px auto no-repeat;animation:fz-respiro 1.4s ease-in-out infinite alternate}` +
      '@keyframes fz-respiro{from{opacity:.55}to{opacity:1}}@media (prefers-reduced-motion:reduce){html.fz-apre::after{animation:none}}';
    (document.head || H).appendChild(st0); H.classList.add('fz-apre');
    const da = Date.now(); let buone = 0;
    const occhio = setInterval(() => {
      const b = document.body, attesa = !b || !document.getElementById('fz-testa') || /[?&]apri=/.test(location.search) ||
        (configurato && (!cariche.viste || cariche.n > 0)) || /Connessione all'archivio|Apro l.archivio/i.test((b.textContent && b.innerText || '').slice(0, 600));
      buone = attesa ? 0 : buone + 1;
      if (buone >= 4 || Date.now() - da > 10000) { clearInterval(occhio); H.classList.remove('fz-apre'); }
    }, 70);
  } catch (e) { document.documentElement.classList.remove('fz-apre'); }
  // Subito, prima che l'app disegni: la vecchia intestazione (casa, logo, nome dell'app) non deve mai comparire,
  // neanche per un attimo quando l'app ridisegna la barra (prima "lampeggiava" il logo Fusaro Impianti)
  try {
    const presto = document.createElement('style'); presto.id = 'fz-presto';
    presto.textContent = 'html[data-fz-unico] :has(> :is(.tb-logo,#btn-home,[aria-label="Vai alla Home"])):not(#fz-testa):not([data-fz-riga]){display:none!important}' +
      'html[data-fz-unico] :is(.wtabs,#wtabs){display:none!important}';
    // Commesse nel tema chiaro scuriva un po' l'arancio "Classica": stesso arancio delle altre app
    if (APP === 'commesse' && lookSalvato().palette === 'classica')
      presto.textContent += 'html[data-fz-unico]:not([data-theme="dark"]):not([data-theme="mid"]){--accent:#a4521a!important}' +
        '@media (prefers-color-scheme:dark){html[data-fz-unico]:not([data-theme="light"]){--accent:#e08a4c!important}}html[data-fz-unico][data-theme="dark"]{--accent:#e08a4c!important}html[data-fz-unico][data-theme="mid"]{--accent:#eba06a!important}';
    (document.head || document.documentElement).appendChild(presto);
  } catch (e) {}
  document.addEventListener('DOMContentLoaded', () => {
    const css = document.createElement('style'); css.textContent = CSS_TESTA; document.head.appendChild(css);
    const ic = document.createElement('link'); ic.rel = 'stylesheet'; ic.href = BASE + 'shared/icone.css'; document.head.appendChild(ic);
    const menu = document.createElement('div'); menu.id = 'fz-menu'; menu.setAttribute('role', 'menu'); menu.hidden = true;
    document.body.appendChild(menu);
    menu.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      apriMenu(false);
      if (b.dataset.fzApri) vaiSezione(b.dataset.fzApri, true);
      else if (b.hasAttribute('data-fz-home')) { corrente = ''; aggiornaEtichetta(); const h = tastoHome(); if (h) h.click(); }
      else if (b.hasAttribute('data-fz-aiuto')) apriAiuto();
      else if (b.hasAttribute('data-fz-duplica')) window.top.postMessage({ fz: 'azione', azione: 'duplica', app: APP }, location.origin);
    });
    menu.addEventListener('wheel', e => { e.stopPropagation(); e.preventDefault(); menu.scrollTop += e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY; }, { passive: false });
    menu.addEventListener('touchmove', e => e.stopPropagation(), { passive: true });
    document.addEventListener('click', e => { if (!menu.hidden && !e.target.closest('#fz-menu')) apriMenu(false); });
    // se si cambia sezione dall'interno dell'app, il selettore in alto segue
    document.addEventListener('click', e => {
      const b = e.target.closest && e.target.closest('button, a, [role=button]');
      if (!b || b.closest('#fz-testa, #fz-menu')) return;
      const righe = (b.innerText || '').split('\n').map(norm).filter(Boolean);
      const z = mieSezioni().find(s => righe[0] === norm(s.apri) || righe[0] === norm(s.nome));
      if (z) { corrente = z.apri; aggiornaEtichetta(); }
    }, true);
    document.addEventListener('keydown', e => {
      if (menu.hidden) return;
      if (e.key === 'Escape') { apriMenu(false); document.querySelector('#fz-testa .fz-sel')?.focus(); }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const v = [...menu.querySelectorAll('button')], i = v.indexOf(document.activeElement);
        e.preventDefault(); v[(i + (e.key === 'ArrowDown' ? 1 : -1) + v.length) % v.length].focus();
      }
    });
    addEventListener('resize', () => apriMenu(false));
    addEventListener('scroll', e => { if (!(e.target && e.target.closest && e.target.closest('#fz-menu'))) apriMenu(false); }, true);   // non quando scorre il menu stesso
    montaTesta(); setInterval(montaTesta, 400);
    new MutationObserver(m => { if (m.some(x => [...x.addedNodes].some(n => n.nodeType === 1 && (n.matches('.mn-p') || n.querySelector('.mn-p'))))) { montaTesta(); sistemaMenu(); requestAnimationFrame(sistemaMenu); } }).observe(document.body, { childList: true, subtree: true });
    addEventListener('resize', sistemaMenu);
    // se l'app ridisegna la barra, la nostra intestazione torna subito (senza attendere il controllo periodico)
    // L'osservatore gira subito dopo la modifica e prima che la pagina venga disegnata: così la barra non resta
    // mai un fotogramma senza la nostra intestazione (prima lampeggiava quando l'app ridisegnava la sua barra)
    let testaFatta = null;
    new MutationObserver(() => {
      const x = testaFatta && testaFatta.isConnected ? testaFatta : document.getElementById('fz-testa');
      if (x && x.isConnected && x.parentElement && x.parentElement.hasAttribute('data-fz-riga')) { testaFatta = x; return; }
      montaTesta(); testaFatta = document.getElementById('fz-testa');
    }).observe(document.body, { childList: true, subtree: true });
    // Palette Ottanio e Sabbia (come in Gestione documenti commesse) anche in questa app
    const pal = document.createElement('style');
    const P2 = { ottanio: ['#1d6c70', '#dcecec', '#6cc6c9', '#183536', '#7fd0d3', '#2a4a4b'], sabbia: ['#7a5a1e', '#f1e8d6', '#e0b866', '#382e1a', '#e8c47e', '#4a3d22'] };
    pal.textContent = Object.entries(P2).map(([k, c]) => APP === 'fv'
      ? `:root[data-accent="${k}"]{--accent:${c[0]};--accent-soft:${c[1]};--accent-ink:#fff}` +
        `@media (prefers-color-scheme:dark){:root:not([data-theme="light"]):not([data-theme="mid"])[data-accent="${k}"]{--accent:${c[2]};--accent-soft:${c[3]};--accent-ink:#0b141a}}` +
        `:root[data-theme="dark"][data-accent="${k}"]{--accent:${c[2]};--accent-soft:${c[3]};--accent-ink:#0b141a}` +
        `:root[data-theme="mid"][data-accent="${k}"]{--accent:${c[4]};--accent-soft:${c[5]};--accent-ink:#0b141a}`
      : `.pp[data-accent="${k}"],.pp[data-accent="${k}"][data-ui="light"]{--accent:${c[0]}!important;--accent-ink:#fff!important;--accent-soft:color-mix(in srgb,var(--accent) 16%,transparent)!important}` +
        `.pp[data-accent="${k}"][data-ui="dim"],.pp[data-accent="${k}"][data-ui="dark"]{--accent:${c[2]}!important;--accent-ink:#10161c!important;--accent-soft:color-mix(in srgb,var(--accent) 22%,transparent)!important}` +
        `@media (prefers-color-scheme:dark){.pp[data-accent="${k}"]:not([data-ui]){--accent:${c[2]}!important;--accent-ink:#10161c!important;--accent-soft:color-mix(in srgb,var(--accent) 22%,transparent)!important}}`).join('');
    if (APP !== 'commesse') document.head.appendChild(pal);
  });

  // ---------- Comandi che ora stanno nella pagina iniziale ----------
  // Account, utenti, password, uscita e schede si gestiscono una volta sola per tutte le app.
  // ?vecchio=1: la pagina iniziale apre qui il backup della singola app, solo per i file scaricati prima del backup unico
  const VECCHIO_BK = /[?&]vecchio=1/.test(location.search);
  window.fzBackupUnico = true;
  const SPOSTATI = [
    [/^(account e utenti|il mio account|utenti)$/, () => ident && ident.ruolo === 'admin' ? 'utenti' : 'profilo'],
    [/^(imposta|cambia) (la )?password$/, () => 'password'],
    [/^(esci|disconnetti|esci dall'account)$/, () => 'esci'],
    [/^duplica questa scheda$/, () => 'duplica'],
    [/^(backup|backup e ripristino|scarica il backup)( !)?$/, () => VECCHIO_BK ? null : 'backup'],
  ];
  document.addEventListener('click', e => {
    if (!configurato) return;
    const el = e.target.closest && e.target.closest('button, a, [role=menuitem], [role=button]');
    if (!el || el.closest('#fz-testa, #fz-menu')) return;
    const t = String(el.innerText || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const r = SPOSTATI.find(([re]) => re.test(t));
    if (!r) return;
    const azione = r[1](); if (!azione) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (window.top !== window) window.top.postMessage({ fz: 'azione', azione, app: APP, url: location.pathname }, location.origin);
    else location.href = BASE + (azione === 'backup' ? '#/s/backup' : azione === 'utenti' ? '#/s/utenti' : '#/' + azione);
  }, true);

  // Avviso breve in basso, con un pulsante facoltativo
  let timerAvviso = 0;
  function avvisino(testo, azione, etichetta, ms) {
    let el = document.getElementById('fz-avvisino');
    if (!el) {
      el = document.createElement('div'); el.id = 'fz-avvisino'; el.setAttribute('role', 'status');
      el.style.cssText = 'position:fixed;left:50%;bottom:calc(84px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:2147483300;display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;box-sizing:border-box;width:max-content;max-width:min(560px,calc(100vw - 24px));padding:12px 16px;border-radius:12px;background:#20262c;color:#f4f6f8;border:1px solid rgba(255,255,255,.18);box-shadow:0 12px 32px -10px rgba(0,0,0,.6);font:14.5px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';
      document.body.appendChild(el);
    }
    el.hidden = false; el.style.display = 'flex'; el.innerHTML = `<span style="flex:1 1 200px">${escH(testo)}</span>`;
    const via = () => { el.style.display = 'none'; };
    if (azione) { const b = document.createElement('button'); b.type = 'button'; b.textContent = etichetta; b.style.cssText = 'min-height:44px;padding:0 14px;border-radius:10px;border:1px solid rgba(255,255,255,.35);background:transparent;color:inherit;font:inherit;font-weight:600;cursor:pointer'; b.onclick = e => { e.stopPropagation(); via(); azione(); }; el.appendChild(b); }
    clearTimeout(timerAvviso); timerAvviso = setTimeout(via, ms || 9000);
  }


  // ---------- Numeri scritti con il punto delle migliaia o con l'unità ----------
  // Le app leggevano «1.250» come 1,25 e «10 m» come 0, senza dirlo. Uscendo dal campo il numero si sistema e lo si dice:
  // punto seguito da tre cifre = migliaia; la virgola è per i decimali. I valori già salvati non si toccano.
  const CAMPO_NUM = '[inputmode=decimal],[type=number],[data-voce][data-k=q],[data-voce][data-k=prezzo],[data-mis]:not([data-k=d]),[data-csq$=":c"],[data-an]:not([data-an$=":d"]):not([data-an$=":cod"]):not([data-an$=":um"])';
  const MIGLIAIA = /(^|[^\d.,])([1-9]\d{0,2}(?:\.\d{3})+)(,\d+)?(?![\d.,])/g;
  const UNITA = /^([-+]?\s*[\d.,\s]*\d[\d.,]*)\s*(?:€|euro|eur|%|m|mt|ml|metri|mq|m²|m2|mc|m³|m3|cad\.?|cadauno|pz\.?|pezzi|n\.?|nr\.?|h|ore|min\.?|minuti|kg|kw|kwp|kwh|w|v|a|ka|va|kva)$/i;
  const imp1 = (el, v) => { const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value'); d.set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); };
  function sistemaNumero(v0, metri) {
    let v = String(v0).trim(), note = '';
    if (!v || /[a-z]{3,}\s*[a-z]/i.test(v)) return { v: String(v0), note };
    const e = v.replace(/^(€|euro)\s*/i, ''), u = UNITA.exec(e);
    if (u) { v = u[1].trim(); note = 'unita'; } else if (e !== v) { v = e; note = 'unita'; }
    if (/^[-+]?\d{1,3}([ '’]\d{3})+(,\d+)?$/.test(v)) { v = v.replace(/[ '’]/g, ''); note = note || 'spazi'; }
    const w = v.replace(MIGLIAIA, (t, a, b, c) => metri && !c && (b.match(/\./g) || []).length === 1 ? t : a + b.replace(/\./g, '') + (c || ''));
    if (w !== v) { v = w; note = 'migliaia'; }
    return { v: note ? v : String(v0), note };
  }
  window.fzNumero = sistemaNumero;   // per le prove
  function esceDalNumero(el) {
    if (!el || el.tagName !== 'INPUT' || el.disabled || el.readOnly || !el.matches(CAMPO_NUM) || el.dataset.fzVisto === el.value) return;
    const prima = el.value, metri = APP === 'luci' && /\((m|cm|mm)\)/.test((el.closest('label') || {}).innerText || '');
    const r = sistemaNumero(prima, metri);
    if (r.note) {
      imp1(el, r.v);
      if (r.note === 'migliaia') {
        const dec = /^-?\d{1,3}\.\d{3}$/.test(prima.trim()) ? (el.type === 'number' ? prima.trim() : prima.trim().replace('.', ',')) : null;
        avvisino(`«${prima.trim()}» letto come ${r.v}. Il punto separa le migliaia, la virgola i decimali.`, dec && (() => {
          const c = el.isConnected ? el : [...document.querySelectorAll(CAMPO_NUM)].find(x => x.value === r.v); if (!c) return;
          c.focus(); imp1(c, dec); c.dispatchEvent(new Event('change', { bubbles: true })); c.dataset.fzVisto = dec;
        }), dec && 'Intendevo ' + dec);
      }
    }
    // resta qualcosa che l'app non sa leggere: lo segnalo, altrimenti varrebbe zero senza dirlo
    const t = el.value.trim(); let ok = true;
    if (t) { try { ok = APP === 'commesse' ? (0, eval)('Computi').pn(t) != null : isFinite(parseFloat(t.replace(',', '.'))); } catch (e) { ok = true; } }
    el.toggleAttribute('data-fz-nonnumero', !ok); el.setAttribute('aria-invalid', String(!ok)); if (ok) el.removeAttribute('aria-invalid');
    if (!ok) avvisino(`«${t}» non è un numero: il campo vale zero. Scrivi solo la cifra, per esempio 12,50.`);
  }
  // prima dei gestori dell'app (fase di cattura), così l'app riceve già il numero giusto
  window.addEventListener('change', e => esceDalNumero(e.target), true);
  window.addEventListener('focusout', e => esceDalNumero(e.target), true);
  window.addEventListener('keydown', e => { if (e.key === 'Enter') esceDalNumero(e.target); }, true);

  // Senza archivio collegato le app lavorano come prima in modalità locale.
  if (!configurato || !APP) return;

  // ---------- Collegamento a Supabase ----------
  let sb = null, me = null, livello = 'nessuno', profili = [], pronto = null;
  function avvia() {
    if (pronto) return pronto;
    pronto = (async () => {
      const { createClient } = await import(BASE + 'shared/vendor/supabase.js');
      sb = createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
        auth: { persistSession: true, autoRefreshToken: true, storageKey: 'fusaro-sessione' },
      });
      const { data: { session } } = await sb.auth.getSession();
      if (!session) { vaiA(BASE); throw new Error('non collegato'); }
      const [{ data: p }, { data: l }, { data: tutti }] = await Promise.all([
        sb.from('profili').select('*').eq('id', session.user.id).maybeSingle(),
        sb.rpc('livello_app', { p_app: APP }),
        sb.from('profili').select('id,email,nome,ruolo,disattivato,utente,creato'),
      ]);
      if (!p || p.disattivato) { vaiA(BASE); throw new Error('account non attivo'); }
      me = p; livello = l || 'nessuno'; profili = tutti || [p];
      if (ident && ident.uid === p.id && ident.id !== idApp(p)) {   // il nome dentro le app è cambiato: riparto con quello giusto
        ident.id = idApp(p); st.call(localStorage, 'fusaro-identita', JSON.stringify(ident));
        if (P.sessione && !sessionStorage.getItem('fz-ident')) { sessionStorage.setItem('fz-ident', '1'); location.reload(); await new Promise(() => {}); }
      }
      if (p.preferenze && p.preferenze.look) { try { st.call(localStorage, LOOK_K, JSON.stringify({ ...LOOK_BASE, ...p.preferenze.look })); } catch (e) {} }
      if (livello === 'nessuno') { vaiA(BASE + '?negato=' + encodeURIComponent(APP)); throw new Error('nessun accesso'); }
      tokenAlSW(session);
      sb.auth.onAuthStateChange((_e, s) => { if (s) tokenAlSW(s); });
      ascolta();
      // l'archivio comune parte subito, insieme alle altre raccolte dell'app
      try {
        Object.values(ALIAS_APP || {}).forEach(d => d.dip.forEach(pc => caricaComune(pc).catch(() => {})));
        Object.values(ALIAS_DOC[APP] || {}).forEach(d => caricaComune(d.perc).catch(() => {}));
        caricaComune('impresa').then(aggiornaLogo).catch(() => {});
      } catch (e) {}
      return true;
    })();
    return pronto;
  }

  // Nome utente dentro l'app: 'admin' per l'amministratore, altrimenti la parte dell'e-mail prima della @
  // Con più amministratori solo il primo creato resta 'admin' (è l'autore dei documenti già salvati), gli altri hanno il loro nome.
  const primoAdmin = () => (profili || []).filter(p => p.ruolo === 'admin').sort((a, b) => String(a.creato || '').localeCompare(String(b.creato || '')))[0];
  const idApp = p => p.ruolo === 'admin' && (!primoAdmin() || primoAdmin().id === p.id) ? 'admin'
    : (p.utente || String(p.email || p.id).split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g, '') || p.id);

  // ---------- Archivio in memoria, allineato con il database ----------
  const cache = new Map();          // percorso -> Map(id -> dati)
  const ascoltatori = new Set();    // { percorso, id?, cb }
  const raccolta = p => { if (!cache.has(p)) cache.set(p, new Map()); return cache.get(p); };
  const copia = o => o == null ? o : JSON.parse(JSON.stringify(o));
  // Confronto che non dipende dall'ordine delle chiavi: il database (jsonb) le riordina, e prima ogni copia
  // tornata dal server sembrava "cambiata" e faceva ridisegnare l'app (si perdeva il campo in cui si scriveva)
  const stabile = o => Array.isArray(o) ? '[' + o.map(stabile).join(',') + ']'
    : o && typeof o === 'object' ? '{' + Object.keys(o).filter(k => o[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + stabile(o[k])).join(',') + '}'
    : JSON.stringify(o === undefined ? null : o);
  const uguali = (a, b) => a === b || stabile(a) === stabile(b);

  // ---------- Più persone sullo stesso documento ----------
  // Ogni documento ha la data della sua ultima versione: al salvataggio il database controlla che sia ancora quella
  // (funzione salva_documento). Se intanto l'ha cambiato un altro, si uniscono le due modifiche; se hanno toccato
  // lo stesso dato si chiede quale tenere. Mai più sovrascritture senza avviso.
  const versioni = new Map(), estranei = new Map(), inVolo = new Map();
  const kv = (app, perc, id) => app + '|' + perc + '|' + id;
  const tempoV = s => Date.parse(s) || 0;
  const ultimoVince = (perc, id) => /^team\/(auth|backup)(\/|$)/.test(perc) || (perc === 'team' && id !== 'settings');
  const META = new Set(['updatedAt', 'by', 'updatedBy', 'updatedUser', 'aggiornato', 'modificatoDa', '_at', 'nvoci', 'tot', 'nvars', 'seen']);
  const conId = (a, k) => Array.isArray(a) && a.every(x => x && typeof x === 'object' && x[k] != null) && new Set(a.map(x => x[k])).size === a.length;
  const oggetto = x => x && typeof x === 'object' && !Array.isArray(x);
  // P = versione di partenza, M = la mia, T = quella dell'altro. 'tieni' = 'mia' | 'sua' per i dati toccati da entrambi
  function unisci3(P, M, T, tieni) {
    const conflitti = []; let prese = 0;
    const scelta = (via, m, t) => { conflitti.push({ via, mio: m, suo: t }); return tieni === 'sua' ? t : m; };
    const giro = (p, m, t, via) => {
      if (uguali(m, t)) return m;
      if (uguali(t, p)) return m;
      if (uguali(m, p)) { prese++; return t; }
      if (oggetto(m) && oggetto(t)) {
        const o = {}, pp = oggetto(p) ? p : {};
        new Set([...Object.keys(m), ...Object.keys(t)]).forEach(k => {
          if (META.has(k)) { o[k] = m[k] !== undefined ? m[k] : t[k]; return; }
          if ((k === 'hist' || k === 'storia') && Array.isArray(m[k]) && Array.isArray(t[k])) { o[k] = storie(k, m[k], t[k]); return; }
          const v = giro(pp[k], m[k], t[k], [...via, k]); if (v !== undefined) o[k] = v;
        });
        return o;
      }
      if (Array.isArray(m) && Array.isArray(t)) {
        const pa = Array.isArray(p) ? p : [], ch = ['id', 'uid', '_id'].find(k => conId(m, k) && conId(t, k) && conId(pa, k));
        if (ch) {
          const mp = new Map(pa.map(x => [x[ch], x])), mm = new Map(m.map(x => [x[ch], x])), mt = new Map(t.map(x => [x[ch], x])), out = [];
          const dentro = new Set();
          const nome = x => String(x.desc || x.titolo || x.nome || x.name || x.den || x.d || x.sigla || '').slice(0, 60);
          const metti = id => {
            if (dentro.has(id)) return; dentro.add(id);
            const a = mp.get(id), b = mm.get(id), c = mt.get(id), v = [...via, nome(b || c || a) || 'riga'];
            if (b && c) out.push(giro(a, b, c, v));
            else if (b && !a) out.push(b);
            else if (c && !a) { prese++; out.push(c); }
            else if (b && a) { if (uguali(a, b)) prese++; else if (scelta(v, b, undefined) !== undefined) out.push(b); }   // l'altro l'ha eliminato
            else if (c && a) { if (!uguali(a, c) && scelta(v, undefined, c) !== undefined) out.push(c); }                  // l'ho eliminato io
          };
          const ordM = m.map(x => x[ch]), ordP = pa.map(x => x[ch]).filter(id => mm.has(id));
          const base = uguali(ordM.filter(id => mp.has(id)), ordP) ? [t, m] : [m, t];   // ordine cambiato da me: vale il mio
          const ids = base[0].map(x => x[ch]);
          base[1].forEach((x, i) => { if (ids.includes(x[ch])) return; const pr = base[1].slice(0, i).reverse().find(y => ids.includes(y[ch])); ids.splice(pr ? ids.indexOf(pr[ch]) + 1 : 0, 0, x[ch]); });
          ids.forEach(metti);
          return out;
        }
        if (pa.length === m.length && m.length === t.length) return m.map((x, i) => giro(pa[i], x, t[i], [...via, i + 1]));
      }
      return scelta(via, m, t);
    };
    const storie = (k, a, b) => {
      const c = k === 'hist' ? 'at' : 't', q = k === 'hist' ? 'by' : 'u', m = new Map();
      [...b, ...a].forEach(x => x && m.set(x[c] + '|' + x[q], x));
      const v = [...m.values()].sort((x, y) => (x[c] < y[c] ? -1 : x[c] > y[c] ? 1 : 0));
      return k === 'hist' ? v.reverse().slice(0, 25) : v.slice(-40);
    };
    return { dati: giro(P, M, T, []), conflitti, prese };
  }
  const nomeDi = uid => { if (me && uid === me.id) return 'tu, da un\'altra scheda o da un altro dispositivo'; const p = profili.find(x => x.id === uid); return p ? (p.nome || p.utente || 'un altro utente') : 'un altro utente'; };
  const titoloDoc = d => { d = d || {}; const v = d.values || {}; return pulito(d.titolo || d.name || d.nome || (v.dico_num && 'DiCo ' + v.dico_num) || (d.anag && d.anag.nome) || d.num || d.desc || d.den || 'documento'); };
  const comeCopia = d => {
    const o = copia(d), x = ' (copia di ' + (me.nome || idApp(me)) + ' ' + new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) + ')';
    const k = ['titolo', 'name', 'nome', 'desc', 'den', 'num'].find(c => pulito(o[c]));
    if (k) o[k] += x; else if (o.values && o.values.dico_num) { o.values.dico_num += '-copia'; o.numManual = true; } else if (o.anag) o.anag.nome = pulito(o.anag.nome) + x;
    delete o.hist; return o;
  };
  const CAMPI = { q: 'quantità', prezzo: 'prezzo', desc: 'descrizione', d: 'descrizione', um: 'U.M.', cod: 'codice', titolo: 'titolo', note: 'note', iva: 'IVA', rib: 'ribasso', sic: 'sicurezza', values: '', voci: '', capitoli: '', misure: 'misure', an: 'analisi', costo: 'costo', riep: 'riepilogo', costi: 'costi e ricarichi', cop: 'copertina', quadri: '', colonne: '', rows: '', anag: 'dati generali' };
  const testoV = v => v === undefined ? 'eliminato' : v == null || v === '' ? 'vuoto' : typeof v === 'object' ? 'modificato' : String(v).slice(0, 60);

  // Finestra con le scelte (pulsanti grandi, una sotto l'altra sul telefono). Restituisce il valore del pulsante premuto
  function finestra(titolo, corpoHtml, scelte) {
    return new Promise(ok => {
      const el = document.createElement('div'); el.className = 'fz-fin';
      const sfondo = coloreSolido(document.querySelector('.card, .panel') || document.body), chiaro = (() => { const m = sfondo.match(/\d+/g).map(Number); return (m[0] * .299 + m[1] * .587 + m[2] * .114) > 140; })();
      el.style.cssText = `--b:${sfondo};--t:${chiaro ? '#1b1f24' : '#eef1f4'};--a:${chiaro ? '#a4521a' : '#e08a4c'};--ai:${chiaro ? '#fff' : '#16100b'}`;
      el.innerHTML = `<div class="fz-fin-c" role="alertdialog" aria-modal="true" aria-labelledby="fz-fin-t"><h2 id="fz-fin-t">${escH(titolo)}</h2><div class="fz-fin-b">${corpoHtml}</div><div class="fz-fin-p">${scelte.map((s, i) => `<button type="button" data-i="${i}"${i ? '' : ' class="pri"'}>${escH(s[1])}</button>`).join('')}</div></div>`;
      if (!document.getElementById('fz-fin-css')) {
        const c = document.createElement('style'); c.id = 'fz-fin-css';
        c.textContent = '.fz-fin{position:fixed;inset:0;z-index:2147483400;display:grid;place-items:center;padding:16px;background:rgba(10,14,18,.55);font:15px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}' +
          '.fz-fin-c{width:min(520px,100%);max-height:calc(100dvh - 32px);overflow:auto;box-sizing:border-box;padding:20px;border-radius:16px;background:var(--b);color:var(--t);border:1px solid color-mix(in srgb,var(--t) 16%,transparent);display:grid;gap:14px;overflow-wrap:anywhere}' +
          '.fz-fin h2{margin:0;font-size:18px;line-height:1.3;color:inherit}.fz-fin p{margin:0 0 8px;color:inherit}.fz-fin ul{margin:0;padding-left:20px}.fz-fin li{margin:4px 0}' +
          '.fz-fin-p{display:grid;gap:8px}.fz-fin-p button{min-height:44px;padding:8px 14px;border-radius:10px;border:1px solid color-mix(in srgb,var(--t) 28%,transparent);background:transparent;color:inherit;font:inherit;font-weight:600;cursor:pointer}' +
          '.fz-fin-p .pri{background:var(--a);border-color:var(--a);color:var(--ai)}.fz-fin-p button:focus-visible{outline:2px solid var(--a);outline-offset:2px}';
        document.head.appendChild(c);
      }
      document.body.appendChild(el);
      const prima = document.activeElement;
      const fine = i => { el.remove(); try { prima && prima.focus && prima.focus({ preventScroll: true }); } catch (e) {} ok(scelte[i][0]); };
      el.addEventListener('click', e => { e.stopPropagation(); const b = e.target.closest('button'); if (b) fine(+b.dataset.i); });
      el.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Tab') { const b = [...el.querySelectorAll('button')], i = b.indexOf(document.activeElement); e.preventDefault(); b[(i + (e.shiftKey ? -1 : 1) + b.length) % b.length].focus(); } });
      el.querySelector('button').focus({ preventScroll: true });
    });
  }
  // Salvataggi in corso o non ancora partiti, e modifiche non salvate: lo chiedono la pagina iniziale prima di chiudere
  // una scheda e il browser prima di uscire
  const editorCommesse = () => { try { return APP === 'commesse' && !!S0().me && (() => { const z = S0(); return !!((z.view === 'edit' || z.view === 'medit') && z.dirty) || !!(z.view === 'coedit' && z.coedit && z.coedit.dirty) || !!(z.view === 'qedit' && z.qdirty) || !!(z.view === 'muedit' && z.mudirty) || !!(z.view === 'cbedit' && z.cbdirty); })(); } catch (e) { return false; } };
  const S0 = () => (0, eval)('typeof S === "undefined" ? {} : S');   // lo stato dell'app Commesse
  window.fzStato = {
    occupata: () => inVolo.size > 0 || !!(window.fzOccupata && window.fzOccupata()) || (APP !== 'commesse' && Date.now() - ultimoTasto < 1200 && !!campoToccato),
    daSalvare: () => editorCommesse(),
    salva: () => { try { const a = document.activeElement; if (a && a.blur) a.blur(); if (window.fzSalvaSubito) window.fzSalvaSubito(); } catch (e) {} },
  };
  addEventListener('beforeunload', e => { if (window.fzStato.occupata() || window.fzStato.daSalvare()) { window.fzStato.salva(); fermaUscita(e); } });

  // Una versione arrivata dal server, scritta da altri: la ricordo finché non so che l'app l'ha recepita
  function daServer(app, perc, id, dati, agg, da, cacheM, applicaFn) {
    const k = kv(app, perc, id), v = versioni.get(k);
    if (inVolo.get(k)) return;                                            // sto salvando proprio questo: decide il salvataggio
    if (agg && v && tempoV(agg) < tempoV(v)) return;                      // avviso arrivato in ritardo
    const prima = cacheM.get(id);
    if (dati === undefined) { estranei.delete(k); return applicaFn(perc, id, undefined); }   // la versione resta: salvando si avvisa che è stato eliminato
    if (agg) versioni.set(k, agg);
    if (prima !== undefined && !uguali(senzaCred(app, perc, prima), senzaCred(app, perc, dati)) && !ultimoVince(perc, id)) {
      const e = estranei.get(k);
      estranei.set(k, { prima: e && !(e.quando && Date.now() - e.quando > 2500) ? e.prima : senzaCred(app, perc, prima), dopo: dati, da });
    }
    applicaFn(perc, id, dati);
    avvisa(() => { const e = estranei.get(k); if (e) e.quando = Date.now(); });
  }

  let conVersioni = true;   // diventa false se nel database manca ancora la funzione salva_documento
  // opz: prima (dati che l'app aveva), base (updatedAt da cui è partita la modifica), unico (campo che non può ripetersi)
  function salvaRiga(app, perc, id, dati, opz) {
    const k = kv(app, perc, id), turno = (inVolo.get(k) || Promise.resolve()).catch(() => {}).then(() => salvaOra(app, perc, id, dati, opz || {}));
    inVolo.set(k, turno);
    const fine = () => { if (inVolo.get(k) === turno) inVolo.delete(k); };
    turno.then(fine, fine);
    return turno;
  }
  async function salvaOra(app, perc, id, mia, opz) {
    const k = kv(app, perc, id), T = () => sb.from('documenti_app');
    const vecchio = async () => {
      const { error } = await conRete(() => T().upsert({ app, percorso: perc, id, dati: mia }));
      if (error) throw mappaErrore(error);
      versioni.delete(k); return { dati: mia, unito: false };
    };
    if (!conVersioni || ultimoVince(perc, id)) return vecchio();
    let invio = mia, unito = false, tieni = null, chi = null;
    const fondi = async (P, altra, da) => {
      let r = unisci3(P, invio, altra, tieni);
      if (r.conflitti.length && !tieni) {
        const righe = r.conflitti.slice(0, 5).map(c => `<li><b>${escH(c.via.map(x => CAMPI[x] === undefined ? x : CAMPI[x]).filter(x => x !== '').join(' › ') || 'contenuto')}</b>: tu «${escH(testoV(c.mio))}», altra versione «${escH(testoV(c.suo))}»</li>`).join('');
        tieni = await finestra('Documento modificato anche da altri', `<p><b>${escH(titoloDoc(mia))}</b> è stato salvato da ${escH(nomeDi(da))} mentre lo modificavi. Avete cambiato gli stessi dati:</p><ul>${righe}${r.conflitti.length > 5 ? `<li>e altri ${r.conflitti.length - 5}</li>` : ''}</ul><p style="margin-top:10px">Tutte le altre modifiche, tue e sue, vengono tenute.</p>`,
          [['mia', 'Tieni i miei valori'], ['sua', 'Tieni i valori dell\'altra versione'], ['copia', 'Salva la mia come copia a parte']]);
        if (tieni === 'copia') {
          const nid = nuovoId(), c = comeCopia(invio), { error } = await conRete(() => T().insert({ app, percorso: perc, id: nid, dati: c }));
          if (error) throw mappaErrore(error);
          if (app === APP) applica(perc, nid, c); else applicaComune(perc, nid, c);
          avvisino('La tua versione è salvata come copia. Il documento resta come l\'ha salvato l\'altra persona.');
          return altra;
        }
        r = unisci3(P, invio, altra, tieni);
      }
      chi = da; return r.dati;
    };
    const e = estranei.get(k);
    if (e && (opz.base !== undefined ? opz.base !== e.dopo.updatedAt : APP === 'commesse' || !(e.quando && Date.now() - e.quando > 2500))) {
      const x = await fondi(e.prima, e.dopo, e.da);
      if (tieni === 'copia') { estranei.set(k, { prima: mia, dopo: x, da: e.da }); return { dati: x, unito: true }; }
      if (!uguali(x, invio)) { invio = x; unito = true; }
    }
    let P = opz.prima, ver = versioni.get(k), unico = opz.unico || null;
    for (let giro = 0; giro < 6; giro++) {
      const { data: r, error } = await conRete(() => sb.rpc('salva_documento', { p_app: app, p_percorso: perc, p_id: id, p_dati: invio, p_base: ver || null, p_unico: unico }));
      if (error) {
        if (/salva_documento|schema cache|PGRST202/i.test(error.message + ' ' + error.code)) { conVersioni = false; mia = invio; return { ...(await vecchio()), unito }; }
        throw mappaErrore(error);
      }
      if (r.esito === 'ok') {
        versioni.set(k, r.aggiornato);
        if (unito) { estranei.set(k, { prima: mia, dopo: invio, da: chi }); avvisino(`Salvato insieme alle modifiche di ${nomeDi(chi)}: controlla il risultato.`); }
        else estranei.delete(k);
        return { dati: invio, unito };
      }
      if (r.esito === 'numero') { const er = new Error('Numero già usato in un altro documento'); er.code = 'numero'; er.usati = r.usati || []; throw er; }
      if (r.esito === 'eliminato') {
        const s = await finestra('Documento eliminato', `<p><b>${escH(titoloDoc(mia))}</b> è stato eliminato da un altro utente mentre lo modificavi.</p>`, [['ricrea', 'Salvalo di nuovo con le mie modifiche'], ['no', 'Non salvarlo']]);
        if (s === 'no') { versioni.delete(k); const er = new Error('Non salvato: il documento era stato eliminato da un altro utente'); er.code = 'eliminato'; throw er; }
        ver = null; continue;
      }
      // cambiato da altri dopo l'ultima versione che avevo
      if (r.dati == null) throw mappaErrore({ message: 'permission denied' });
      if (opz.nuovo) { const er = new Error('Esiste già un documento con questo codice'); er.code = 'numero'; er.usati = []; throw er; }
      ver = r.aggiornato;
      const T0 = r.dati;
      if (uguali(T0, invio)) { versioni.set(k, ver); return { dati: invio, unito }; }
      if (P !== undefined && !uguali(P, T0)) {
        const x = await fondi(P, T0, r.da);
        if (tieni === 'copia') { versioni.set(k, ver); estranei.set(k, { prima: mia, dopo: x, da: r.da }); return { dati: x, unito: true }; }
        if (!uguali(x, invio)) { invio = x; unito = true; }
      }
      P = T0;
    }
    const er = new Error('Il documento sta cambiando di continuo: riprova tra qualche secondo'); er.code = 'unavailable'; throw er;
  }
  // Sessione scaduta: la rinnovo e riprovo una volta, prima di dare errore
  async function conRete(fn) {
    let r = await fn().then(x => x, e => ({ error: e }));
    if (r.error && /JWT|expired|PGRST30[13]/i.test((r.error.message || '') + (r.error.code || '')) && sb.auth.refreshSession) {
      try { const n = await sb.auth.refreshSession(); if (!n.error && n.data && n.data.session) r = await fn().then(x => x, e => ({ error: e })); } catch (e) {}
    }
    return r;
  }

  // ---------- Credenziali degli impianti FV: raccolta a parte, solo per gli amministratori ----------
  const CRED = 'impianti_cred', credNascoste = new Map();
  const conAdmin = () => !!me && me.ruolo === 'admin';
  const senzaCred = (app, perc, d) => { if (app !== 'fv' || perc !== 'impianti' || !d || d.cred === undefined) return d; const o = { ...d }; delete o.cred; return o; };
  function conCred(id, d) {
    if (!d) return d;
    if (!conAdmin()) { if (d.cred !== undefined) credNascoste.set(id, d.cred); return senzaCred('fv', 'impianti', d); }
    const c = raccolta(CRED).get(id);
    return c && Array.isArray(c.cred) ? { ...d, cred: c.cred } : d;
  }

  // Mentre si scrive in un campo, gli avvisi di dati cambiati aspettano: arrivano appena si esce dal campo
  // o dopo un attimo senza scrivere. Così l'app non ridisegna la pagina sotto le dita.
  // L'attesa dura finché si resta nel campo in cui si è scritto (anche fermandosi a pensare): prima bastava una pausa
  // di 2,5 s perché un aggiornamento (es. la sessione ogni 45 s in Commesse) ridisegnasse la pagina e facesse uscire.
  // Un campo solo selezionato, mai toccato, non blocca nulla; dopo 10 minuti fermi gli aggiornamenti passano comunque.
  let ultimoTasto = 0, campoToccato = null; const inAttesa = [];
  const scrivendo = () => { const a = document.activeElement; return !!a && a === campoToccato && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|file|range|color)$/i.test(a.type)) || a.isContentEditable) && Date.now() - ultimoTasto < 600000; };
  const svuotaAttesa = () => { while (inAttesa.length) { try { inAttesa.shift()(); } catch (e) { console.error(e); } } };
  document.addEventListener('input', e => { ultimoTasto = Date.now(); campoToccato = e.target; }, true);
  document.addEventListener('keydown', e => { ultimoTasto = Date.now(); if (e.key && e.key.length === 1) campoToccato = e.target; }, true);
  document.addEventListener('focusin', e => { if (e.target !== campoToccato) campoToccato = null; }, true);
  document.addEventListener('focusout', () => setTimeout(() => { if (!scrivendo()) svuotaAttesa(); }, 0), true);
  setInterval(() => { if (inAttesa.length && !scrivendo()) svuotaAttesa(); }, 800);
  const avvisa = fn => { if (scrivendo()) inAttesa.push(fn); else fn(); };
  // per le app: «sto scrivendo?» e «fallo quando esco dal campo» (Commesse lo usa nel suo ridisegno)
  window.fzScrivendo = scrivendo;
  window.fzDopo = fn => { if (!inAttesa.includes(fn)) inAttesa.push(fn); };

  // Ogni raccolta si scarica la prima volta che l'app la apre (a blocchi da 1000 righe)
  const caricate = new Map();

  // Copia locale delle raccolte grandi (es. listino materiale di Commesse): alla riapertura si scaricano
  // solo le righe cambiate dall'ultima volta e l'elenco degli id (per accorgersi di quelle eliminate).
  // Sta nel browser dell'utente (IndexedDB), separata per utente; si cancella all'uscita dal portale.
  const COPIA_MIN = 200, MARGINE_MS = 120000;
  const idb = () => new Promise((ok, ko) => { const r = indexedDB.open('fusaro-cache', 1); r.onupgradeneeded = () => r.result.createObjectStore('raccolte'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
  async function copiaLeggi(k) { try { const db = await idb(); return await new Promise(ok => { const q = db.transaction('raccolte').objectStore('raccolte').get(k); q.onsuccess = () => ok(q.result || null); q.onerror = () => ok(null); }); } catch (e) { return null; } }
  async function copiaScrivi(k, v) { try { const db = await idb(); db.transaction('raccolte', 'readwrite').objectStore('raccolte').put(v, k); } catch (e) {} }
  async function utenteId() { try { const { data } = await sb.auth.getSession(); return data.session && data.session.user.id; } catch (e) { return null; } }
  async function scaricaTutto(percorso, campi, filtro) {
    const righe = [];
    for (let da = 0; ; da += 1000) {
      let q = sb.from('documenti_app').select(campi).eq('app', APP).eq('percorso', percorso);
      if (filtro) q = filtro(q);
      const { data, error } = await q.order('id').range(da, da + 999);
      if (error) throw mappaErrore(error);
      righe.push(...data);
      if (data.length < 1000) break;
    }
    return righe;
  }
  async function caricaRaccolta(percorso) {
    if (/\/(listino|covars|copie|sessioni)$/.test(percorso)) return caricaRaccolta1(percorso);
    cariche.n++; cariche.viste++;
    try { return await caricaRaccolta1(percorso); } finally { setTimeout(() => { cariche.n--; }, 60); }
  }
  async function caricaRaccolta1(percorso) {
    const uid = await utenteId(), chiaveCopia = uid && [uid, APP, percorso].join('|');
    const copia = chiaveCopia ? await copiaLeggi(chiaveCopia) : null;
    const piuRecente = righe => righe.reduce((m, r) => (r.aggiornato && r.aggiornato > m ? r.aggiornato : m), '');
    if (copia && copia.ts && Array.isArray(copia.righe)) {
      const dal = new Date(Date.parse(copia.ts) - MARGINE_MS).toISOString();
      const [nuove, ids] = await Promise.all([
        scaricaTutto(percorso, 'id,dati,aggiornato', q => q.gt('aggiornato', dal)),
        scaricaTutto(percorso, 'id,aggiornato'),
      ]);
      const m = new Map(copia.righe), vivi = new Set(ids.map(r => r.id));
      ids.forEach(r => versioni.set(kv(APP, percorso, r.id), r.aggiornato));
      nuove.forEach(r => m.set(r.id, r.dati));
      for (const id of [...m.keys()]) if (!vivi.has(id)) m.delete(id);
      if ([...vivi].every(id => m.has(id))) {   // la copia è completa: la uso
        m.forEach((d, id) => raccolta(percorso).set(id, d));
        const ts = [copia.ts, piuRecente(nuove)].sort().pop();
        if (nuove.length || m.size !== copia.righe.length) copiaScrivi(chiaveCopia, { ts, righe: [...m] });
        return;
      }
    }
    const righe = await scaricaTutto(percorso, 'id,dati,aggiornato');
    righe.forEach(r => { raccolta(percorso).set(r.id, r.dati); versioni.set(kv(APP, percorso, r.id), r.aggiornato); });
    if (chiaveCopia && righe.length >= COPIA_MIN) copiaScrivi(chiaveCopia, { ts: piuRecente(righe), righe: righe.map(r => [r.id, r.dati]) });
  }

  function carica(percorso) {
    if (virtuale(percorso)) return Promise.resolve();
    if (alias(percorso)) return caricaAlias(percorso);
    if (!caricate.has(percorso)) caricate.set(percorso, (async () => {
      try {
        await caricaRaccolta(percorso);
        if (APP === 'fv' && percorso === 'impianti') {   // credenziali: solo per gli amministratori, da un'altra raccolta
          if (conAdmin()) await caricaRaccolta(CRED);
          raccolta(percorso).forEach((d, id) => raccolta(percorso).set(id, conCred(id, d)));
          if (conAdmin()) caricate.set(CRED, Promise.resolve());
        }
      } catch (e) { caricate.delete(percorso); throw e; }
      const dd = docAlias(percorso);   // un documento di questa raccolta sta nell'archivio comune
      if (dd) { await caricaComune(dd.perc); sovrapponi(percorso); }
      if (copertinaFv(percorso, 'copertina')) {   // FV: il logo della copertina viene dall'archivio comune
        await caricaComune('impresa').then(aggiornaLogo).catch(() => {});
        const c = raccolta(percorso).get('copertina');
        if (c !== undefined || logoLocale()) raccolta(percorso).set('copertina', conLogo(c || {}));
      }
    })());
    return caricate.get(percorso);
  }

  // Confronto le versioni (solo id e data, a blocchi da 1000) e scarico soltanto i documenti cambiati
  async function ricontrollaRaccolta(app, perc, cacheM, applicaFn, salta) {
    const inizio = [...cacheM.keys()], righe = [];
    for (let da = 0; ; da += 1000) {
      const { data, error } = await sb.from('documenti_app').select('id,aggiornato').eq('app', app).eq('percorso', perc).order('id').range(da, da + 999).then(r => r, e => ({ error: e }));
      if (error || !data) return;
      righe.push(...data); if (data.length < 1000) break;
    }
    const visti = new Set(righe.map(r => r.id)); if (salta) visti.add(salta);
    for (const r of righe) {
      if (r.id === salta || (cacheM.has(r.id) && versioni.get(kv(app, perc, r.id)) === r.aggiornato) || inVolo.get(kv(app, perc, r.id))) continue;
      const { data } = await sb.from('documenti_app').select('id,dati,aggiornato,aggiornato_da').eq('app', app).eq('percorso', perc).eq('id', r.id).maybeSingle().then(x => x, () => ({}));
      if (data) daServer(app, perc, data.id, data.dati, data.aggiornato, data.aggiornato_da, cacheM, applicaFn);
    }
    inizio.forEach(id => { if (!visti.has(id) && cacheM.has(id)) daServer(app, perc, id, undefined, null, null, cacheM, applicaFn); });
  }

  function ascolta() {
    let ok = false;
    try {
      sb.channel('documenti-' + APP)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'documenti_app', filter: 'app=eq.' + APP }, ev => {
          const r = ev.new && ev.new.percorso ? ev.new : ev.old;
          if (!r || !r.percorso || (r.app && r.app !== APP) || !caricate.has(r.percorso) || alias(r.percorso)) return;
          if (docAlias(r.percorso) && docAlias(r.percorso).id === r.id) return;
          daServer(APP, r.percorso, r.id, ev.eventType === 'DELETE' ? undefined : ev.new.dati, ev.new && ev.new.aggiornato, ev.new && ev.new.aggiornato_da, raccolta(r.percorso), applica);
        })
        .subscribe(stato => { if (stato === 'SUBSCRIBED') ok = true; });
      sb.channel('documenti-archivio-' + APP)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'documenti_app', filter: 'app=eq.' + COMUNE }, ev => {
          const r = ev.new && ev.new.percorso ? ev.new : ev.old;
          if (!r || !r.percorso || (r.app && r.app !== COMUNE) || !comuniCaricati.has(r.percorso)) return;
          daServer(COMUNE, r.percorso, r.id, ev.eventType === 'DELETE' ? undefined : ev.new.dati, ev.new && ev.new.aggiornato, ev.new && ev.new.aggiornato_da, archivioC(r.percorso), applicaComune);
        })
        .subscribe();
    } catch (e) {}
    setInterval(async () => {   // archivio comune: ricontrollo ogni 30 secondi se la scheda è visibile
      if (document.hidden) return;
      for (const perc of comuniCaricati.keys()) {
        await ricontrollaRaccolta(COMUNE, perc, archivioC(perc), applicaComune);
      }
    }, 30000);
    // Se il tempo reale non è disponibile, ricontrollo ogni 20 secondi
    setInterval(async () => {
      if (ok || document.hidden) return;
      for (const percorso of caricate.keys()) {
        if (alias(percorso)) continue;
        const dd = docAlias(percorso);
        await ricontrollaRaccolta(APP, percorso, raccolta(percorso), applica, dd && dd.id);
      }
    }, 20000);
  }

  // Applica una modifica alla cache e avvisa chi ascolta (solo se è davvero cambiato qualcosa)
  function applica(percorso, id, dati) {
    if (dati !== undefined && copertinaFv(percorso, id)) dati = conLogo(dati);
    if (APP === 'fv' && percorso === 'impianti' && dati !== undefined && dati.cred === undefined) dati = conCred(id, dati);
    else if (APP === 'fv' && percorso === 'impianti' && dati !== undefined && !conAdmin()) dati = conCred(id, dati);
    const m = raccolta(percorso), prima = m.get(id);
    if (dati === undefined) { if (!m.has(id)) return; m.delete(id); }
    else { if (prima !== undefined && uguali(prima, dati)) return; m.set(id, dati); }
    const tipo = dati === undefined ? 'removed' : prima === undefined ? 'added' : 'modified';
    avvisa(() => ascoltatori.forEach(a => {
      if (a.percorso !== percorso) return;
      if (a.id != null) { if (a.id === id) a.cb(fotoDoc(percorso, id)); }
      else a.cb(fotoRaccolta(percorso, [{ type: tipo, id }]));
    }));
    if (APP === 'fv' && percorso === CRED && raccolta('impianti').has(id)) applica('impianti', id, { ...raccolta('impianti').get(id), cred: (dati && dati.cred) || [] });
  }

  // ---------- Oggetti come quelli che le app si aspettano ----------
  function docSnap(percorso, id, dati) {
    return { id, ref: new Doc(percorso + '/' + id), exists: dati !== undefined, data: () => copia(dati), get: k => dati && copia(dati[k]) };
  }
  function fotoDoc(percorso, id) {
    const s = docSnap(percorso, id, raccolta(percorso).get(id));
    s.metadata = { fromCache: false, hasPendingWrites: false };
    return s;
  }
  function fotoRaccolta(percorso, cambi) {
    const m = virtuale(percorso) ? utentiVirtuali() : raccolta(percorso);
    const docs = [...m.entries()].map(([id, d]) => docSnap(percorso, id, d));
    const ch = cambi || docs.map(d => ({ type: 'added', id: d.id }));
    return {
      docs, size: docs.length, empty: docs.length === 0,
      metadata: { fromCache: false, hasPendingWrites: false },
      forEach: fn => docs.forEach(fn),
      docChanges: () => ch.map(c => ({ type: c.type, doc: docSnap(percorso, c.id, m.get(c.id)) })),
    };
  }

  // Raccolta utenti dell'app: viene dal login unico (i permessi si gestiscono nella pagina iniziale)
  const virtuale = percorso => P.utenti && percorso === P.utenti;
  function utentiVirtuali() {
    const m = new Map();
    profili.filter(p => !p.disattivato).forEach(p => {
      const ruolo = p.ruolo === 'admin' ? 'admin' : p.id === me.id ? (livello === 'modifica' ? 'editor' : 'viewer')
        : p.ruolo === 'viewer' ? 'viewer' : p.ruolo === 'external' ? 'external' : 'editor';
      m.set(idApp(p), { id: idApp(p), nome: p.nome || '', name: p.nome || '', role: ruolo, hash: SEGNO, salt: 'sso',
        disabled: false, mustChange: false, access: { mode: 'all', grants: {} }, creato: '', created: 0,
        ...(APP === 'fv' && ruolo !== 'admin' ? { moduli: ['lavori', 'impianti', 'clienti', 'catalogo', 'norme'] } : {}),
        look: p.id === me.id ? lookGlobale() : undefined });
    });
    return m;
  }

  function mappaErrore(e) {
    const t = String((e && (e.message || e.code)) || e), c = String((e && e.code) || '');
    const [code, testo] = /JWT|PGRST30[13]|refresh token|not authenticated/i.test(t + c) ? ['unavailable', 'Sessione scaduta. Quello che hai scritto è ancora qui: apri il portale in un\'altra scheda del browser, accedi e salva di nuovo.']
      : /row-level security|permission|42501/i.test(t + c) ? ['invalid_argument', 'Il tuo account non può modificare questi dati. Chiedi all\'amministratore.']
      : /payload|too large|413|exceeded/i.test(t) ? ['quota_exceeded', 'File o documento troppo grande per l\'archivio.']
      : /already exists|duplicate/i.test(t) ? ['invalid_argument', 'Esiste già un elemento con lo stesso codice.']
      : /fetch|network|Failed|timeout|Load failed|connection/i.test(t) ? ['unavailable', 'Manca la connessione. Quello che hai scritto è ancora qui: controlla la rete e salva di nuovo.']
      : ['invalid_argument', 'Salvataggio non riuscito (' + t.slice(0, 140) + ').'];
    const err = new Error(testo); err.code = code; err.dettaglio = t;
    return err;
  }
  const nuovoId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/-/g, '').slice(0, 20);
  const pulisci = d => JSON.parse(JSON.stringify(d === undefined ? {} : d));   // come Firestore: via undefined e funzioni

  // ---------- Avanzamento delle importazioni e dei ripristini ----------
  // Quando un'app salva molti documenti di fila (backup, importazioni) mostro una barra di
  // avanzamento e blocco lo schermo, così un tocco per sbaglio non interrompe il lavoro.
  // Il totale lo stimo dal file .json appena letto dall'app (numero di voci contenute).
  const imp = { attivo: false, fatti: 0, inCorso: 0, stima: 0, stimaAl: 0, recenti: [], chiudi: null, lock: null };
  function stimaDaTesto(s) {
    if (!s || s.length < 200 || !/^\s*[{[]/.test(s)) return;
    let j; try { j = JSON.parse(s); } catch (e) { return; }
    let n = 0;
    const giro = (o, d) => { if (!o || typeof o !== 'object' || d > 3) return;
      if (Array.isArray(o)) { if (o.length && typeof o[0] === 'object') n += o.length; return; }
      Object.values(o).forEach(v => giro(v, d + 1)); };
    giro(j, 0);
    if (n > 0) { imp.stima = n; imp.stimaAl = Date.now(); }
  }
  const testoOrig = Blob.prototype.text;
  Blob.prototype.text = async function () { const s = await testoOrig.call(this); try { stimaDaTesto(s); } catch (e) {} return s; };
  const leggiOrig = FileReader.prototype.readAsText;
  FileReader.prototype.readAsText = function () { this.addEventListener('load', () => { try { stimaDaTesto(this.result); } catch (e) {} }, { once: true }); return leggiOrig.apply(this, arguments); };
  function avvisaImport(stato) {
    const dati = { fz: 'importa', stato, fatti: imp.fatti, totale: imp.stima && Date.now() - imp.stimaAl < 30 * 60e3 ? Math.max(imp.stima, imp.fatti) : 0, app: APP };
    if (inScheda) { try { window.top.postMessage(dati, location.origin); } catch (e) {} }
    else disegnaImport(dati);
  }
  function scritturaInizio() {
    imp.inCorso++; const ora = Date.now();
    imp.recenti = imp.recenti.filter(x => ora - x < 4000); imp.recenti.push(ora);
    clearTimeout(imp.chiudi);
    const daFile = imp.stima && ora - imp.stimaAl < 10 * 60e3;   // un file .json letto da poco: è un'importazione
    if (!imp.attivo && (daFile ? imp.recenti.length >= 5 : imp.recenti.length >= 25)) {
      imp.attivo = true; imp.fatti = Math.max(imp.fatti, imp.recenti.length - imp.inCorso);
      addEventListener('beforeunload', fermaUscita);
      try { navigator.wakeLock && navigator.wakeLock.request('screen').then(l => { imp.lock = l; }, () => {}); } catch (e) {}
      avvisaImport('via');
    }
  }
  let ultimoAvviso = 0;
  function scritturaFine() {
    imp.inCorso = Math.max(0, imp.inCorso - 1); imp.fatti++;
    if (!imp.attivo) { if (!imp.inCorso) imp.chiudi = setTimeout(() => { imp.fatti = 0; }, 3000); return; }
    if (Date.now() - ultimoAvviso > 250) { ultimoAvviso = Date.now(); avvisaImport('avanza'); }
    if (!imp.inCorso) imp.chiudi = setTimeout(() => {
      imp.attivo = false; removeEventListener('beforeunload', fermaUscita);
      try { imp.lock && imp.lock.release(); } catch (e) {} imp.lock = null;
      avvisaImport('fine'); imp.fatti = 0; imp.stima = 0;
    }, 2500);
  }
  function fermaUscita(e) { e.preventDefault(); e.returnValue = ''; }
  function disegnaImport(d) {   // pagina aperta da sola (fuori dalle schede): stesso riquadro della pagina iniziale
    let el = document.getElementById('fz-import');
    if (!el) {
      el = document.createElement('div'); el.id = 'fz-import';
      el.innerHTML = '<div class="fz-ic" role="dialog" aria-modal="true" aria-live="polite"><b class="fz-it"></b><div class="fz-ib"><i></i></div><p class="fz-in"></p><p class="fz-ih"></p><button type="button" hidden>Ok</button></div>';
      const css = document.createElement('style');
      css.textContent = '#fz-import{position:fixed;inset:0;z-index:2147483600;display:grid;place-items:center;padding:16px;background:rgba(10,14,18,.55);touch-action:none;font:15px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}#fz-import[hidden]{display:none}' +
        '#fz-import .fz-ic{width:min(420px,100%);box-sizing:border-box;padding:20px;border-radius:16px;background:#fff;color:#1b1f24;box-shadow:0 20px 50px -15px rgba(0,0,0,.5);display:grid;gap:12px}' +
        '@media (prefers-color-scheme:dark){#fz-import .fz-ic{background:#1f252b;color:#eef1f4}}' +
        '#fz-import .fz-it{font-size:17px}#fz-import p{margin:0}#fz-import .fz-ih{font-size:13.5px;opacity:.75}' +
        '#fz-import .fz-ib{height:10px;border-radius:99px;background:rgba(127,127,127,.25);overflow:hidden}#fz-import .fz-ib i{display:block;height:100%;width:0;border-radius:99px;background:#a5521d;transition:width .3s}' +
        '#fz-import .fz-ib.ind i{width:35%!important;animation:fzind 1.2s ease-in-out infinite}@keyframes fzind{0%{transform:translateX(-100%)}100%{transform:translateX(300%)}}' +
        '#fz-import button{justify-self:end;min-height:44px;min-width:96px;border:0;border-radius:10px;background:#a5521d;color:#fff;font:inherit;font-weight:600;cursor:pointer}';
      document.head.appendChild(css); document.body.appendChild(el);
      el.querySelector('button').onclick = () => { el.hidden = true; };
      ['pointerdown', 'click', 'touchstart', 'wheel', 'keydown'].forEach(ev => el.addEventListener(ev, e => { if (!e.target.closest('button')) { e.stopPropagation(); if (ev !== 'wheel' && ev !== 'touchstart') e.preventDefault(); } }, true));
    }
    mostraImport(el, d);
  }
  window.FZ_MOSTRA_IMPORT = (el, d) => {
    const fine = d.stato === 'fine', pc = d.totale ? Math.min(100, Math.round(d.fatti / d.totale * 100)) : 0;
    el.hidden = false;
    el.querySelector('.fz-it').textContent = fine ? 'Importazione completata' : 'Importazione in corso…';
    el.querySelector('.fz-ib').classList.toggle('ind', !fine && !d.totale);
    el.querySelector('.fz-ib i').style.width = (fine ? 100 : pc) + '%';
    const n = d.fatti.toLocaleString('it-IT');
    el.querySelector('.fz-in').textContent = fine ? `${n} documenti salvati nell'archivio centrale.`
      : d.totale ? `${n} di circa ${d.totale.toLocaleString('it-IT')} documenti salvati (${pc}%)` : `${n} documenti salvati`;
    el.querySelector('.fz-ih').textContent = fine ? 'Controlla i dati nell\'app, poi premi Ok.' : 'Non chiudere la pagina e non cambiare scheda finché non finisce: lo schermo è bloccato per evitare tocchi per sbaglio.';
    el.querySelector('button').hidden = !fine;
    if (fine) el.querySelector('button').focus();
  };
  const mostraImport = (el, d) => window.FZ_MOSTRA_IMPORT(el, d);

  // ---------- Archivio comune (clienti, indirizzi, lavori) ----------
  // Commesse e Archivio FV leggono e scrivono gli stessi clienti, indirizzi e lavori, salvati una
  // volta sola (app 'archivio'). Ogni app li vede con i nomi dei campi che già usava: qui si
  // traducono in entrambe le direzioni, senza perdere i campi propri dell'altra app.
  const COMUNE = 'archivio';
  const pulito = s => String(s == null ? '' : s).trim();
  const GIUR_RE = /\b(s\.?\s?r\.?\s?l|s\.?\s?p\.?\s?a|s\.?\s?n\.?\s?c|s\.?\s?a\.?\s?s|scarl|soc\.?|società|cooperativa|coop|consorzio|condominio|casa di cura|fondazione|associazione|ditta|impianti|group|holding)\b/i;
  const PA_RE = /^(comune|provincia|regione|ministero|unione dei comuni|azienda (ulss|ospedaliera)|istituto comprensivo|scuola)\b/i;
  const giuridico = d => d.tipoSoggetto === 'Persona giuridica' || d.tipoSoggetto === 'Pubblica amministrazione';
  const nomeFv = d => giuridico(d) ? pulito(d.ragSoc) : [pulito(d.nomePers), pulito(d.cognome)].filter(Boolean).join(' ') || pulito(d.ragSoc);
  // nome unico (Commesse) -> campi di FV
  function nomiFv(nome, d) {
    const r = {}, n = pulito(nome);
    const tipo = d.tipoSoggetto || (PA_RE.test(n) ? 'Pubblica amministrazione' : (pulito(d.piva) || GIUR_RE.test(n)) ? 'Persona giuridica' : 'Persona fisica');
    r.tipoSoggetto = tipo;
    if (tipo !== 'Persona fisica') { r.ragSoc = n; }
    else { const i = n.indexOf(' '); r.nomePers = i < 0 ? n : n.slice(0, i); r.cognome = i < 0 ? '' : n.slice(i + 1); r.ragSoc = d.ragSoc && tipo === 'Persona fisica' ? '' : (d.ragSoc || ''); }
    return r;
  }
  const SEDE = [['via', 'sedeVia'], ['civ', 'sedeCivico'], ['cap', 'sedeCap'], ['comune', 'sedeComune'], ['prov', 'sedeProv']];
  const chiaveInd = a => [a.via, a.civ, a.comune].map(x => pulito(x).toLowerCase()).join('|');
  const unisci = (prev, nuovi) => ({ ...(prev || {}), ...nuovi });

  const ALIAS_DEF = {
    commesse: {
      'team/archivio/clienti': {
        perc: 'clienti', dip: ['clienti'],
        vista: d => { const v = { ...d }; if (!pulito(v.nome)) v.nome = nomeFv(v); SEDE.forEach(([a, b]) => { if (v[a] == null && v[b] != null) v[a] = v[b]; }); return v; },
        salva: (id, n, prev) => {
          const r = unisci(prev, n);
          SEDE.forEach(([a, b]) => { r[b] = r[a] == null ? '' : r[a]; });
          if (!prev || pulito(r.nome) !== nomeFv(prev)) Object.assign(r, nomiFv(r.nome, r));
          return [{ perc: 'clienti', id, dati: r }];
        },
      },
      'team/archivio/indirizzi': {
        perc: 'indirizzi', dip: ['indirizzi'],
        vista: d => { const v = { ...d }; if (v.via == null && v.indirizzo != null) v.via = v.indirizzo; if (v.civ == null && v.civico != null) v.civ = v.civico; return v; },
        salva: (id, n, prev) => [{ perc: 'indirizzi', id, dati: unisci(prev, n) }],
      },
      'team/archivio/lavori': { perc: 'lavori', dip: ['lavori'], vista: d => ({ ...d }), salva: (id, n, prev) => [{ perc: 'lavori', id, dati: unisci(prev, n) }] },
    },
    fv: {
      clienti: {
        perc: 'clienti', dip: ['clienti', 'indirizzi'],
        vista: (d, id) => {
          const v = { ...d };
          if (!pulito(v.ragSoc) && !pulito(v.nomePers) && !pulito(v.cognome) && pulito(v.nome)) Object.assign(v, nomiFv(v.nome, v));
          SEDE.forEach(([a, b]) => { if (v[b] == null && v[a] != null) v[b] = v[a]; });
          v.indirizzi = indirizziDi(id).map(([iid, a]) => {
            const x = { ...a, indirizzo: a.via == null ? (a.indirizzo || '') : a.via, civico: a.civ == null ? (a.civico || '') : a.civ, _id: iid };
            delete x.via; delete x.civ; delete x.clienteId; delete x.ord; return x;
          });
          return v;
        },
        salva: (id, n, prev) => {
          const r = unisci(prev, n); const arr = Array.isArray(n.indirizzi) ? n.indirizzi : null; delete r.indirizzi;
          r.nome = nomeFv(r) || pulito(prev && prev.nome);
          SEDE.forEach(([a, b]) => { if (r[b] != null) r[a] = r[b]; });
          const ops = [{ perc: 'clienti', id, dati: r }];
          if (arr) {
            const esistenti = indirizziDi(id), usati = new Set();
            arr.forEach((x, i) => {
              const a = { ...x, via: pulito(x.indirizzo), civ: pulito(x.civico) }; delete a.indirizzo; delete a.civico; delete a._id;
              let iid = x._id && esistenti.some(([e]) => e === x._id) ? x._id : null;
              if (!iid) { const m = esistenti.find(([e, d]) => !usati.has(e) && chiaveInd(d) === chiaveInd(a) && chiaveInd(a) !== '||'); if (m) iid = m[0]; }
              if (!iid) iid = nuovoId();
              usati.add(iid);
              const prima = archivioC('indirizzi').get(iid);
              ops.push({ perc: 'indirizzi', id: iid, dati: { ...(prima || {}), ...a, clienteId: id, ord: i } });
            });
            esistenti.forEach(([e]) => { if (!usati.has(e)) ops.push({ perc: 'indirizzi', id: e, dati: undefined }); });
          }
          return ops;
        },
        elimina: id => [{ perc: 'clienti', id, dati: undefined }],
      },
      lavori: {
        perc: 'lavori', dip: ['lavori'], idVista: id => 'job_' + id, idComune: id => String(id).replace(/^job_/, ''),
        vista: d => ({ ...d }),
        // FV ricrea da solo la scheda di un cantiere se, aprendo "Cantieri", non l'ha ancora ricevuta:
        // in quel caso (scheda già esistente, data di creazione diversa) i dati già salvati hanno la precedenza
        salva: (id, n, prev) => [{ perc: 'lavori', id, dati: prev && n.creato && n.creato !== prev.creato
          ? { ...n, ...prev, ...(prev.clienteId ? {} : n.clienteId ? { clienteId: n.clienteId } : {}) } : unisci(prev, n) }],
      },
    },
  };
  // Dati dell'impresa: un solo documento per tutte le app (Commesse: 'La mia impresa', FV: 'Azienda')
  const dueNomi = s => { const n = pulito(s), i = n.indexOf(' '); return i < 0 ? [n, ''] : [n.slice(0, i), n.slice(i + 1)]; };
  const unNome = (a, b) => [pulito(a), pulito(b)].filter(Boolean).join(' ');
  const IMPRESA_C = [['rag', 'ragSoc'], ['piva', 'piva'], ['via', 'sedeVia'], ['civ', 'sedeCivico'], ['cap', 'sedeCap'], ['comune', 'sedeComune'], ['prov', 'sedeProv'], ['tel', 'tel'], ['mail', 'email']];
  const IMPRESA = {
    daComm: (n, prev) => {
      const r = unisci(prev, n);
      IMPRESA_C.forEach(([c, f]) => { if (r[c] != null) r[f] = r[c]; });
      if (pulito(r.resp) !== unNome(r.lrNome, r.lrCognome)) [r.lrNome, r.lrCognome] = dueNomi(r.resp);
      if (pulito(r.rt) !== unNome(r.rtNome, r.rtCognome)) [r.rtNome, r.rtCognome] = dueNomi(r.rt);
      return r;
    },
    daFv: (n, prev) => {
      const r = unisci(prev, n);
      IMPRESA_C.forEach(([c, f]) => { if (r[f] != null) r[c] = r[f]; });
      if (!pulito(r.mail) && pulito(r.pec)) r.mail = r.pec;
      const lr = unNome(r.lrNome, r.lrCognome), rt = unNome(r.rtNome, r.rtCognome);
      if (lr) r.resp = lr; if (rt) r.rt = rt;
      return r;
    },
    vistaComm: d => { const v = { ...d }; IMPRESA_C.forEach(([c, f]) => { if (v[c] == null && v[f] != null) v[c] = v[f]; }); if (!pulito(v.resp)) v.resp = unNome(v.lrNome, v.lrCognome); return v; },
    vistaFv: d => { const v = { ...d }; IMPRESA_C.forEach(([c, f]) => { if (v[f] == null && v[c] != null) v[f] = v[c]; });
      if (!pulito(v.lrNome) && !pulito(v.lrCognome) && pulito(v.resp)) [v.lrNome, v.lrCognome] = dueNomi(v.resp);
      if (!pulito(v.rtNome) && !pulito(v.rtCognome) && pulito(v.rt)) [v.rtNome, v.rtCognome] = dueNomi(v.rt); return v; },
  };
  const ALIAS_DOC = {
    commesse: { team: { id: 'impresa', perc: 'impresa', idc: 'impresa', vista: IMPRESA.vistaComm, salva: IMPRESA.daComm } },
    fv: { config: { id: 'azienda', perc: 'impresa', idc: 'impresa', vista: IMPRESA.vistaFv, salva: IMPRESA.daFv } },
  };
  const docAlias = percorso => (ALIAS_DOC[APP] && ALIAS_DOC[APP][percorso]) || null;
  function sovrapponi(percorso) {
    const dd = docAlias(percorso), d = archivioC(dd.perc).get(dd.idc);
    if (d !== undefined) applica(percorso, dd.id, dd.vista(d));
  }
  const ALIAS_APP = ALIAS_DEF[APP] || null;
  const alias = percorso => (ALIAS_APP && ALIAS_APP[percorso]) || null;
  const comuni = new Map(), comuniCaricati = new Map();
  const archivioC = perc => { if (!comuni.has(perc)) comuni.set(perc, new Map()); return comuni.get(perc); };
  const indirizziDi = cid => [...archivioC('indirizzi').entries()].filter(([, a]) => a && a.clienteId === cid)
    .sort((x, y) => (x[1].ord ?? 1e9) - (y[1].ord ?? 1e9) || String(x[0]).localeCompare(String(y[0])));
  function caricaComune(perc) {
    if (!comuniCaricati.has(perc)) comuniCaricati.set(perc, (async () => {
      for (let da = 0; ; da += 1000) {
        const { data, error } = await sb.from('documenti_app').select('id,dati,aggiornato').eq('app', COMUNE).eq('percorso', perc).order('id').range(da, da + 999);
        if (error) { comuniCaricati.delete(perc); throw mappaErrore(error); }
        data.forEach(r => { archivioC(perc).set(r.id, r.dati); versioni.set(kv(COMUNE, perc, r.id), r.aggiornato); });
        if (data.length < 1000) break;
      }
    })());
    return comuniCaricati.get(perc);
  }
  function caricaAlias(percorso) {
    if (!caricate.has(percorso)) caricate.set(percorso, (async () => {
      const def = alias(percorso);
      await Promise.all(def.dip.map(caricaComune));
      ricostruisci(percorso);
    })().catch(e => { caricate.delete(percorso); throw e; }));
    return caricate.get(percorso);
  }
  // ricalcola la vista di un'app sulla raccolta comune e avvisa chi ascolta solo dei cambi veri
  function ricostruisci(percorso) {
    const def = alias(percorso), idV = def.idVista || (x => x), nuova = new Map();
    archivioC(def.perc).forEach((d, id) => { if (d !== undefined) nuova.set(idV(id), def.vista(d, id)); });
    const att = raccolta(percorso);
    [...att.keys()].forEach(id => { if (!nuova.has(id)) applica(percorso, id, undefined); });
    nuova.forEach((v, id) => applica(percorso, id, v));
  }
  function applicaComune(perc, id, dati) {
    const m = archivioC(perc), prima = m.get(id);
    if (dati === undefined) { if (!m.has(id)) return; m.delete(id); }
    else { if (prima !== undefined && uguali(prima, dati)) return; m.set(id, dati); }
    if (perc === 'impresa' && id === 'impresa') aggiornaLogo().catch(() => {});
    Object.keys(ALIAS_APP || {}).forEach(p => { if (caricate.has(p) && alias(p).dip.includes(perc)) ricostruisci(p); });
    Object.keys(ALIAS_DOC[APP] || {}).forEach(p => { if (caricate.has(p) && docAlias(p).perc === perc && archivioC(perc).has(docAlias(p).idc)) sovrapponi(p); });
  }
  async function scriviComune(ops, opz) {
    let esito;
    for (const o of ops) {
      const prima = archivioC(o.perc).get(o.id);
      if (o.dati !== undefined && prima !== undefined && uguali(prima, o.dati)) continue;
      if (o.dati !== undefined && APP !== 'commesse') o.dati = { ...o.dati, updatedAt: Date.now() };   // Commesse lo usa per capire da quale versione parte
      applicaComune(o.perc, o.id, o.dati);
      scritturaInizio();
      try {
        if (o.dati === undefined) {
          const { error } = await conRete(() => sb.from('documenti_app').delete().match({ app: COMUNE, percorso: o.perc, id: o.id }));
          if (error) throw mappaErrore(error);
          versioni.delete(kv(COMUNE, o.perc, o.id));
        } else {
          const r = await salvaRiga(COMUNE, o.perc, o.id, o.dati, { prima, base: opz && opz.base, nuovo: opz && opz.nuovo });
          if (r.unito) { esito = r; applicaComune(o.perc, o.id, r.dati); }
        }
      } catch (e) { applicaComune(o.perc, o.id, prima); throw e; } finally { scritturaFine(); }
    }
    return esito;
  }

  const mimeDi = d => (/^data:(image\/[a-z+]+)/i.exec(d || '') || [])[1] || 'image/png';
  const misura = d => new Promise(ok => { const i = new Image(); i.onload = () => ok([i.naturalWidth || 1, i.naturalHeight || 1]); i.onerror = () => ok([1, 1]); i.src = d; });
  function logoDiImpresa(d) {
    if (!d) return undefined;
    // in Commesse è il "logo della copertina" (logoCop); le immagini stanno nelle raccolte logos, logosCop, logosPie…
    const sel = pulito(d.logoCop != null ? d.logoCop : d.logo), lib = tuttiLoghi(d);
    if (!sel || !sel.startsWith('lib:') && !sel.startsWith('data:')) return null;
    const e = sel.startsWith('data:') ? { id: '', d: sel } : lib.find(x => x && x.id === sel.slice(4));
    return e && e.d ? { id: e.id, d: e.d, w: +e.w || 0, h: +e.h || 0, mime: e.mime || mimeDi(e.d) } : null;
  }
  const tuttiLoghi = d => Object.keys(d || {}).filter(k => /^logos/.test(k) && Array.isArray(d[k])).flatMap(k => d[k]);
  let logoFirma = null;
  async function aggiornaLogo() {
    const imp = archivioC('impresa').get('impresa');
    if (imp) { const rag = pulito(imp.rag || imp.ragSoc), r = ragLocale(); if (rag && rag !== r.rag) { try { st.call(localStorage, RAG_K, JSON.stringify({ rag, prima: r.rag || '' })); } catch (e) {} } }
    const l = logoDiImpresa(archivioC('impresa').get('impresa'));
    if (l === undefined) return;
    if (l && (!l.w || !l.h)) { const prima = logoLocale(); if (prima && prima.d === l.d && prima.w) [l.w, l.h] = [prima.w, prima.h]; else [l.w, l.h] = await misura(l.d); }
    const firma = l ? l.d.length + ':' + l.d.slice(-64) + ':' + l.w : 'nessuno';
    try { st.call(localStorage, LOGO_K, JSON.stringify(l)); } catch (e) {}
    if (firma === logoFirma) return;
    logoFirma = firma;
    if (APP === 'fv' && caricate.has('config') && raccolta('config').has('copertina')) applica('config', 'copertina', raccolta('config').get('copertina'));
  }
  // Un'app ha cambiato o tolto il logo: lo scrivo nell'archivio comune (riuso la voce se è già nella raccolta)
  async function impostaLogo(d, info) {
    await avvia(); await caricaComune('impresa');
    const prev = archivioC('impresa').get('impresa') || {}, lib = Array.isArray(prev.logosCop) ? prev.logosCop.slice() : [];
    let sel = '';
    if (d) {
      let e = tuttiLoghi(prev).find(x => x && x.d === d);
      if (!e) {
        const [w, h] = info && +info.w && +info.h ? [+info.w, +info.h] : await misura(d);
        e = { id: 'fz' + Date.now().toString(36), n: 'Logo ' + ({ fv: 'FV', cavi: 'Quadri e cavi', pulsantiere: 'Domotica', luci: 'Luci' }[APP] || APP), d, w, h, mime: mimeDi(d) };
        lib.push(e);
      }
      sel = 'lib:' + e.id;
    }
    if (pulito(prev.logoCop) === sel) return;
    await scriviComune([{ perc: 'impresa', id: 'impresa', dati: { ...prev, logosCop: lib, logoCop: sel } }]);
    await aggiornaLogo();
  }
  // FV: la copertina tiene i suoi dati, ma il logo viene dall'archivio comune
  const copertinaFv = (percorso, id) => APP === 'fv' && percorso === 'config' && id === 'copertina';
  function conLogo(dati) {
    const c = logoLocale();
    if (c === undefined || !dati) { if (dati && logoVisto === undefined) logoVisto = dati.logo || ''; return dati; }
    logoVisto = c ? c.d : '';
    return c ? { ...dati, logo: c.d, logoW: c.w, logoH: c.h } : { ...dati, logo: '' };
  }

  // ---------- Catalogo Metel dal database (Commesse) ----------
  // Commesse cercava nei blocchi di testo caricati nell'artefatto; qui la ricerca la fa il server (supabase/metel.sql)
  if (APP === 'commesse' && configurato) {
    // Marche nel database: ricerca sul server. Le altre: file compresso per marca (bucket 'metel'), aperto solo
    // quando si sceglie quella marca o si scrive un suo codice; resta nel browser finché il catalogo non cambia.
    let info = null;
    const leggiInfo = async () => {
      if (info) return info;
      await avvia();
      const { data, error } = await sb.from('metel_info').select('*').maybeSingle();
      info = !error && data && data.articoli ? data : null;
      return info;
    };
    const inDb = s => { const l = info && Array.isArray(info.in_db) ? info.in_db : null; return !l || !l.length || !info.file_ok || l.includes(s); };
    const memFile = new Map();
    async function fileMarca(sigla) {
      if (memFile.has(sigla)) return memFile.get(sigla);
      const chiave = 'metel|' + sigla + '|' + (info && info.caricato);
      let testo = (await copiaLeggi(chiave)) || null;
      if (testo == null) {
        const { data, error } = await sb.storage.from('metel').download(sigla.replace(/[^A-Za-z0-9&._-]/g, '_') + '.tsv.gz');
        if (error) throw error;
        testo = await new Response(data.stream().pipeThrough(new DecompressionStream('gzip'))).text();
        copiaScrivi(chiave, testo);
      }
      const righe = testo ? testo.split('\n') : [];
      memFile.set(sigla, righe);
      return righe;
    }
    const parole = s => String(s || '').toLowerCase().split(/\s+/).filter(Boolean);
    const ordina = (a, b) => { const x = a.split('\t'), y = b.split('\t'); return x[0].localeCompare(y[0]) || x[1].localeCompare(y[1], 'it', { numeric: true }); };
    window.fzMetel = {
      async manifest() {
        const d = await leggiInfo(); if (!d) return null;
        return { articoli: d.articoli, aggiornato: d.aggiornato, fonte: d.fonte, names: d.nomi || {}, shards: [{ sigle: d.sigle || {} }], db: true };
      },
      async cerca(testo, sigle, limite) {
        const d = await leggiInfo(); limite = limite || 150;
        const ws = parole(testo); if (!ws.length) return { rows: [], tot: 0 };
        const tutte = Object.keys((d && d.sigle) || {});
        let scelte = sigle ? [...sigle] : null;
        // codice di una marca che non è nel database (es. "ABL12345"): apro anche il file di quella marca
        const daCodice = ws.map(w => w.slice(0, 3).toUpperCase()).filter((s, i) => /\d/.test(ws[i]) && ws[i].length >= 5 && tutte.includes(s) && !inDb(s));
        const fileDaAprire = [...new Set([...(scelte ? scelte.filter(s => !inDb(s)) : []), ...daCodice])];
        const sigleDb = scelte ? scelte.filter(inDb) : null;
        const lavori = [];
        if (!scelte || sigleDb.length) lavori.push((async () => {
          const { data, error } = await sb.rpc('cerca_metel', { p_testo: testo, p_sigle: sigleDb, p_limite: limite });
          if (error) throw error;
          return { rows: (data || []).map(r => r.riga), tot: data && data.length ? +data[0].totale : 0 };
        })());
        for (const s of fileDaAprire) lavori.push(fileMarca(s).then(righe => {
          const r = righe.filter(l => { const x = l.toLowerCase(); return ws.every(w => x.includes(w)); });
          return { rows: r.slice(0, limite), tot: r.length };
        }));
        const parti = await Promise.all(lavori);
        return { rows: parti.flatMap(p => p.rows).sort(ordina).slice(0, limite), tot: parti.reduce((a, p) => a + p.tot, 0) };
      },
      // righe con lo stesso codice articolo in qualsiasi marca (solo marche nel database)
      async perArticoli(art) {
        const out = [];
        for (let i = 0; i < art.length; i += 300) {
          const { data, error } = await sb.rpc('metel_per_articoli', { p_art: art.slice(i, i + 300) });
          if (error) throw error;
          (data || []).forEach(x => out.push(typeof x === 'string' ? x : x.metel_per_articoli));
        }
        return out;
      },
      async perCodici(codici) {
        await leggiInfo();
        const out = [], trovati = new Set();
        for (let i = 0; i < codici.length; i += 400) {
          const { data, error } = await sb.rpc('metel_per_codici', { p_codici: codici.slice(i, i + 400) });
          if (error) throw error;
          (data || []).forEach(x => { const l = typeof x === 'string' ? x : x.metel_per_codici; out.push(l); trovati.add(l.split('\t')[1].toUpperCase()); });
        }
        // codici non trovati nel database: li cerco nel file della marca (prime tre lettere del codice)
        const mancano = codici.map(c => String(c).trim().toUpperCase()).filter(c => c && !trovati.has(c));
        const perSigla = new Map(); mancano.forEach(c => { const s = c.slice(0, 3); if (info && info.sigle && info.sigle[s] && !inDb(s)) (perSigla.get(s) || perSigla.set(s, new Set()).get(s)).add(c); });
        for (const [s, cod] of perSigla) { try { (await fileMarca(s)).forEach(l => { if (cod.has((l.split('\t')[1] || '').toUpperCase())) out.push(l); }); } catch (e) {} }
        return out;
      },
    };
  }

  // ---------- Suggerimenti dall'archivio comune (Cavi, Pulsantiere, Luci) ----------
  // Nei campi Commessa / Cantiere, Cliente e Indirizzo compaiono i lavori, i clienti e gli indirizzi
  // dell'archivio comune. Scegliendo un lavoro, cliente e indirizzo vuoti si compilano da soli.
  const SUGG = ['cavi', 'pulsantiere', 'luci'].includes(APP);
  const RE_LAV = /^(commessa|n\.?\s*(lavoro|commessa)|numero (lavoro|commessa)|cantiere|lavoro)\b/i, RE_CLI = /^(cliente|committente)\b/i, RE_IND = /^indirizzo\b/i;
  const indTesto = a => [[pulito(a.via), pulito(a.civ)].filter(Boolean).join(' '), [pulito(a.comune), a.prov ? '(' + pulito(a.prov) + ')' : ''].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  function etichettaCampo(inp) {
    const l = inp.closest('label'); let s = l ? (l.innerText || '') : '';
    if (!s && inp.id) { const f = [...document.querySelectorAll('label[for]')].find(x => x.htmlFor === inp.id); if (f) s = f.innerText; }
    if (!s) { const p = inp.previousElementSibling; if (p && !/^(INPUT|SELECT|TEXTAREA)$/.test(p.tagName)) s = p.innerText || ''; }
    return pulito((s || inp.getAttribute('aria-label') || inp.placeholder || '').split('\n')[0]);
  }
  function dlSuggerimenti() {
    let box = document.getElementById('fz-dl'); if (!box) { box = document.createElement('div'); box.id = 'fz-dl'; box.hidden = true; document.body.appendChild(box); }
    const cli = archivioC('clienti'), opt = (v, l) => `<option value="${escH(v)}"${l ? ` label="${escH(l)}"` : ''}></option>`;
    const nomeCli = id => { const c = cli.get(id); return c ? (pulito(c.nome) || nomeFv(c)) : ''; };
    box.innerHTML = `<datalist id="fz-dl-lavori">${[...archivioC('lavori').entries()].sort((a, b) => String(b[0]).localeCompare(String(a[0]), 'it', { numeric: true }))
        .map(([id, l]) => opt(pulito(l.job) || id, [pulito(l.descr), nomeCli(l.clienteId)].filter(Boolean).join(' · '))).join('')}</datalist>` +
      `<datalist id="fz-dl-clienti">${[...cli.values()].map(c => pulito(c.nome) || nomeFv(c)).filter(Boolean).sort((a, b) => a.localeCompare(b, 'it')).map(n => opt(n)).join('')}</datalist>` +
      `<datalist id="fz-dl-indirizzi">${[...new Set([...archivioC('indirizzi').values(), ...cli.values()].map(indTesto).filter(x => x.length > 3))].sort().map(x => opt(x)).join('')}</datalist>`;
  }
  const imposta = (inp, v) => { const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; s.call(inp, v); inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); };
  function collegaCampi() {
    document.querySelectorAll('input:not([type]), input[type=text], input[type=search]').forEach(inp => {
      if (inp.hasAttribute('data-fz-sugg') || inp.closest('#fz-testa, #fz-menu') || inp.getAttribute('list')) return;
      const e = etichettaCampo(inp), tipo = RE_LAV.test(e) ? 'lavori' : RE_CLI.test(e) ? 'clienti' : RE_IND.test(e) ? 'indirizzi' : '';
      inp.setAttribute('data-fz-sugg', tipo);
      if (!tipo) return;
      inp.setAttribute('list', 'fz-dl-' + tipo); inp.setAttribute('autocomplete', 'off');
      if (tipo === 'lavori') inp.addEventListener('change', () => {
        const v = pulito(inp.value); if (!v) return;
        const l = [...archivioC('lavori').values()].find(x => pulito(x.job).toLowerCase() === v.toLowerCase()); if (!l) return;
        const c = archivioC('clienti').get(l.clienteId); if (!c) return;
        const ind = indirizziDi(l.clienteId).map(([, a]) => a)[0] || c;
        const zona = inp.closest('form, section, .panel, .card, [role=dialog]') || document;
        zona.querySelectorAll('input[data-fz-sugg="clienti"]').forEach(x => { if (!pulito(x.value)) imposta(x, pulito(c.nome) || nomeFv(c)); });
        zona.querySelectorAll('input[data-fz-sugg="indirizzi"]').forEach(x => { if (!pulito(x.value) && indTesto(ind)) imposta(x, indTesto(ind)); });
      });
    });
  }
  if (SUGG) {
    let pronti = false;
    const via = () => Promise.all(['clienti', 'indirizzi', 'lavori'].map(caricaComune)).then(() => { pronti = true; dlSuggerimenti(); }, () => {});
    avvia().then(via, () => {});
    setInterval(() => { if (pronti) collegaCampi(); }, 1000);
    setInterval(() => { if (pronti && !document.hidden) dlSuggerimenti(); }, 30000);
  }

  class Coll {
    constructor(percorso) { this.path = percorso; this.id = percorso.split('/').pop(); }
    doc(id) { return new Doc(this.path + '/' + (id || nuovoId())); }
    async add(dati) { const d = this.doc(); await d.set(dati); return d; }
    async get() { await avvia(); await carica(this.path); return fotoRaccolta(this.path); }
    onSnapshot(cb, errCb) {
      const a = { percorso: this.path, cb: typeof cb === 'function' ? cb : cb.next };
      ascoltatori.add(a);
      avvia().then(() => carica(this.path)).then(() => { if (ascoltatori.has(a)) a.cb(fotoRaccolta(this.path)); }, e => errCb && errCb(mappaErrore(e)));
      return () => ascoltatori.delete(a);
    }
  }
  class Doc {
    constructor(percorso) {
      const parti = percorso.split('/');
      this.path = percorso; this.id = parti.pop(); this.parent = parti.join('/');
    }
    collection(nome) { return new Coll(this.path + '/' + nome); }
    async get() {
      await avvia();
      if (virtuale(this.parent)) return docSnap(this.parent, this.id, utentiVirtuali().get(this.id));
      await carica(this.parent);
      return fotoDoc(this.parent, this.id);
    }
    async set(dati, opz) {
      await avvia();
      if (virtuale(this.parent)) {   // gli utenti si gestiscono dalla pagina iniziale; tengo solo l'aspetto scelto
        if (this.id === idApp(me) && dati && dati.look) salvaLook({ tema: dati.look.tema, palette: dati.look.palette, glass: dati.look.glass !== false, tone: dati.look.tone === 'caldo' ? 'caldo' : 'grigio' });
        return;
      }
      await carica(this.parent);
      let nuovi = pulisci(dati);
      if (opz && opz.merge) nuovi = { ...(raccolta(this.parent).get(this.id) || {}), ...nuovi };
      const def = alias(this.parent);
      if (def) {
        const idc = def.idComune ? def.idComune(this.id) : this.id;
        { const r = await scriviComune(def.salva(idc, nuovi, archivioC(def.perc).get(idc)), opz); return r ? { unito: raccolta(this.parent).get(this.id) } : undefined; }
      }
      if (copertinaFv(this.parent, this.id)) {
        const d = pulito(nuovi.logo);
        if (d !== (logoVisto || '')) { logoVisto = d; await impostaLogo(d, { w: nuovi.logoW, h: nuovi.logoH }); }
        nuovi = { ...nuovi }; delete nuovi.logo;   // il logo resta solo nell'archivio comune
      }
      const dd = docAlias(this.parent);
      if (dd && this.id === dd.id) {
        await caricaComune(dd.perc);
        await scriviComune([{ perc: dd.perc, id: dd.idc, dati: dd.salva(nuovi, archivioC(dd.perc).get(dd.idc)) }]); return;
      }
      const prima = raccolta(this.parent).get(this.id);
      applica(this.parent, this.id, nuovi);                     // subito a schermo, come prima
      scritturaInizio();
      try {
        const cred = APP === 'fv' && this.parent === 'impianti' && conAdmin() ? nuovi.cred || [] : null;
        let invio = senzaCred(APP, this.parent, nuovi);
        if (APP === 'fv' && this.parent === 'impianti' && !cred && credNascoste.has(this.id)) invio = { ...invio, cred: credNascoste.get(this.id) };
        const r = await salvaRiga(APP, this.parent, this.id, invio, { prima: senzaCred(APP, this.parent, prima), base: opz && opz.base, unico: opz && opz.unico, nuovo: opz && opz.nuovo });
        if (cred && !uguali(cred, (raccolta(CRED).get(this.id) || {}).cred || [])) {
          const c = { cred }, primaC = raccolta(CRED).get(this.id);
          raccolta(CRED).set(this.id, c);
          await salvaRiga(APP, CRED, this.id, c, { prima: primaC }).then(x => { if (x.unito) applica(CRED, this.id, x.dati); }, e => { if (primaC) raccolta(CRED).set(this.id, primaC); else raccolta(CRED).delete(this.id); throw e; });
        }
        if (r.unito) {
          const via = () => { applica(this.parent, this.id, r.dati); avvisa(() => { const e = estranei.get(kv(APP, this.parent, this.id)); if (e) e.quando = Date.now(); }); };
          if (APP === 'commesse') via(); else setTimeout(via, 80);   // le altre app ascoltano appena finito il loro salvataggio
          return { unito: copia(r.dati) };
        }
      } catch (e) { applica(this.parent, this.id, prima); throw e; } finally { scritturaFine(); }
    }
    async update(campi) {
      await avvia();
      if (virtuale(this.parent)) return;
      await carica(this.parent);
      const att = raccolta(this.parent).get(this.id);
      if (att === undefined) { const e = new Error('Documento inesistente'); e.code = 'not_found'; throw e; }
      const nuovi = copia(att);
      Object.entries(pulisci(campi)).forEach(([k, v]) => {      // anche 'a.b.c' come in Firestore
        const p = k.split('.'); let o = nuovi;
        p.slice(0, -1).forEach(x => { if (typeof o[x] !== 'object' || o[x] === null) o[x] = {}; o = o[x]; });
        o[p[p.length - 1]] = v;
      });
      return this.set(nuovi);
    }
    async delete() {
      await avvia();
      if (virtuale(this.parent)) return;
      const def = alias(this.parent);
      if (def) {
        await carica(this.parent);
        const idc = def.idComune ? def.idComune(this.id) : this.id;
        return scriviComune(def.elimina ? def.elimina(idc) : [{ perc: def.perc, id: idc, dati: undefined }]);
      }
      const prima = raccolta(this.parent).get(this.id);
      applica(this.parent, this.id, undefined);
      scritturaInizio();
      const via = perc => conRete(() => sb.from('documenti_app').delete().match({ app: APP, percorso: perc, id: this.id }));
      const { error } = await via(this.parent);
      scritturaFine();
      if (error) { if (prima !== undefined) applica(this.parent, this.id, prima); throw mappaErrore(error); }
      versioni.delete(kv(APP, this.parent, this.id)); estranei.delete(kv(APP, this.parent, this.id));
      if (APP === 'fv' && this.parent === 'impianti' && conAdmin() && raccolta(CRED).has(this.id)) { await via(CRED); raccolta(CRED).delete(this.id); versioni.delete(kv(APP, CRED, this.id)); }
    }
    onSnapshot(cb, errCb) {
      const a = { percorso: this.parent, id: this.id, cb: typeof cb === 'function' ? cb : cb.next };
      ascoltatori.add(a);
      avvia().then(() => carica(this.parent)).then(() => { if (ascoltatori.has(a)) a.cb(fotoDoc(this.parent, this.id)); }, e => errCb && errCb(mappaErrore(e)));
      return () => ascoltatori.delete(a);
    }
  }
  const db = {
    collection: p => new Coll(p),
    doc: p => new Doc(p),
    batch() {   // scritture raggruppate (eseguite in sequenza)
      const ops = [], b = {
        set: (d, x, o) => { ops.push(() => d.set(x, o)); return b; },
        update: (d, x) => { ops.push(() => d.update(x)); return b; },
        delete: d => { ops.push(() => d.delete()); return b; },
        commit: async () => { for (const f of ops) await f(); },
      };
      return b;
    },
  };

  // ---------- Utente ----------
  const user = {
    id: async () => { await avvia(); return idApp(me); },
    // Le app negli artefatti bloccavano tutto se l'account non poteva scrivere: qui chi ha accesso
    // in lettura entra comunque, e la sola lettura la fa l'app con il ruolo "viewer" (e il database).
    can: async () => { await avvia(); return true; },
    isOwner: async () => { await avvia(); return me.ruolo === 'admin'; },
    profiles: async ids => {
      await avvia();
      const o = {};
      (ids || []).forEach(id => { const p = profili.find(x => idApp(x) === id || x.id === id); if (p) o[id] = { name: p.nome || idApp(p) }; });
      return o;
    },
  };

  // ---------- Download di file ----------
  const downloads = {
    save: async ({ filename, data, type }) => {
      const blob = data instanceof Blob ? data : new Blob([data], { type: type || 'application/octet-stream' });
      const url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = filename || 'file'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      return { ok: true };
    },
  };

  // ---------- File caricati (foto, PDF, copie di backup) ----------
  const urlFile = id => BASE + '_blob/' + id;
  const assets = {
    upload: async (blob, opz) => {
      await avvia();
      const id = APP + '/' + nuovoId();
      const { error } = await sb.storage.from('allegati').upload(id, blob, { contentType: (opz && opz.type) || blob.type || 'application/octet-stream' });
      if (error) throw mappaErrore(error);
      return { id, url: urlFile(id) };
    },
    delete: async id => {
      await avvia();
      const { error } = await sb.storage.from('allegati').remove([id]);
      if (error) throw mappaErrore(error);
      return { ok: true };
    },
    url: id => urlFile(id),
  };
  async function scaricaFile(id) {
    await avvia();
    const { data, error } = await sb.storage.from('allegati').download(id);
    if (error) return new Response('', { status: 404 });
    return new Response(data, { status: 200, headers: { 'Content-Type': data.type || 'application/octet-stream' } });
  }
  // Le app leggono i file con fetch('/_blob/<id>'): lo giro sull'archivio dei file
  const fetchOrig = window.fetch.bind(window);
  window.fetch = function (input, init) {
    const u = typeof input === 'string' ? input : input && input.url;
    const m = u && String(u).match(/\/_blob\/(.+)$/);
    if (m) return scaricaFile(decodeURIComponent(m[1].split('?')[0]));
    return fetchOrig(input, init);
  };
  // Link "Apri PDF" verso /_blob/…: apro il file dall'archivio in una nuova finestra
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[href*="/_blob/"]');
    if (!a) return;
    e.preventDefault();
    const w = window.open('', '_blank');
    const m = a.getAttribute('href').match(/\/_blob\/(.+)$/);
    scaricaFile(decodeURIComponent(m[1])).then(r => r.blob()).then(b => { const u = URL.createObjectURL(b); if (w) w.location.href = u; else location.href = u; });
  }, true);
  // Il service worker serve i file anche a <img src="…/_blob/…">: gli passo il permesso di lettura
  function tokenAlSW(s) {
    if (!navigator.serviceWorker || !navigator.serviceWorker.controller) return;
    navigator.serviceWorker.controller.postMessage({ tipo: 'token', token: s.access_token, url: CFG.supabaseUrl, chiave: CFG.supabaseAnonKey });
  }

  window.claude = {
    use: async nome => {
      await avvia();
      return { db, user, downloads, assets }[nome] || null;
    },
  };
  avvia().catch(() => {});
})();
