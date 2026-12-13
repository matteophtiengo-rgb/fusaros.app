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
  const PREF = 'app.' + APP + '.';
  const comune = k => /^(fusaro-|sb-)/.test(String(k));
  const S = Storage.prototype, g = S.getItem, st = S.setItem, rm = S.removeItem;

  // ---------- Aspetto comune (tema, palette, vetro, tono) ----------
  // Si sceglie nella pagina iniziale o in qualsiasi app e vale ovunque: ogni app lo legge
  // nella sua chiave di sempre, con i nomi che già usava.
  const LOOK_K = 'fusaro-look', LOOK_BASE = { tema: 'auto', palette: 'classica', glass: true, tone: 'grigio' };
  const lookGlobale = () => { try { return { ...LOOK_BASE, ...(JSON.parse(g.call(localStorage, LOOK_K)) || {}) }; } catch (e) { return { ...LOOK_BASE }; } };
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
    const att = lookGlobale(), nuovo = { ...att, ...l };
    if (JSON.stringify(att) === JSON.stringify(nuovo)) return;
    try { st.call(localStorage, LOOK_K, JSON.stringify(nuovo)); } catch (e) {}
    clearTimeout(timerLook);
    timerLook = setTimeout(() => { try { if (sb && me) { me.preferenze = { ...(me.preferenze || {}), look: nuovo }; sb.rpc('salva_preferenze', { p: me.preferenze }).then(() => {}, () => {}); } } catch (e) {} }, 800);
  }
  const chiave = (self, k) => comune(k) || self !== window.localStorage ? k : PREF + k;
  S.getItem = function (k) {
    const v = g.call(this, chiave(this, k));
    if (AD && this === window.localStorage && k === AD.chiave) {
      let o = null; try { o = v ? JSON.parse(v) : null; } catch (e) {}
      return JSON.stringify(AD.leggi(o, lookGlobale()));
    }
    return v;
  };
  S.setItem = function (k, v) {
    const r = st.call(this, chiave(this, k), v);
    if (AD && this === window.localStorage && k === AD.chiave) { try { salvaLook(AD.estrai(JSON.parse(v))); } catch (e) {} }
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

  // ---------- Barra "Tutte le sezioni" in cima alla pagina ----------
  document.addEventListener('DOMContentLoaded', () => {
    const bar = document.createElement('div');
    bar.id = 'fz-barra-launcher';
    bar.innerHTML = '<a href="' + BASE + '" aria-label="Torna a tutte le sezioni">&#8592; Tutte le sezioni</a>' +
      (configurato ? '' : '<span>Anteprima: dati salvati solo su questo dispositivo</span>');
    const css = document.createElement('style');
    css.textContent = '#fz-barra-launcher{display:flex;align-items:center;gap:12px;min-height:40px;padding:0 16px;font:500 14px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:#1b1f24;color:#fff;position:relative;z-index:2147483000}' +
      '#fz-barra-launcher a{color:#fff;text-decoration:none;min-height:40px;display:inline-flex;align-items:center}' +
      '#fz-barra-launcher span{color:#f0b54a;font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}';
    document.head.appendChild(css);
    // Dentro le schede della pagina iniziale la barra non serve: c'è già la barra delle schede
    if (window.top === window) document.body.insertBefore(bar, document.body.firstChild);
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

  // ---------- Apertura diretta di una sezione (tessera del launcher) ----------
  // ?apri=Computi: quando la Home dell'app è pronta, premo la sua tessera con quel nome.
  const daAprire = new URLSearchParams(location.search).get('apri');
  if (daAprire) {
    const cerca = daAprire.trim().toLowerCase().replace(/[’']/g, "'");
    const norm = t => String(t || '').trim().toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ');
    let fatto = false;
    const prova = () => {
      if (fatto) return;
      const el = [...document.querySelectorAll('button, a, [role=button], [data-view], [data-go]')].find(e =>
        !e.closest('#fz-barra-launcher') && e.offsetParent !== null &&
        (e.innerText || '').split('\n').some(r => { const x = norm(r); return x === cerca || x.replace(/\s*(beta|nuovo|new)$/, '') === cerca; }));
      if (el) { fatto = true; obs.disconnect(); setTimeout(() => el.click(), 50);
        history.replaceState(null, '', location.pathname); }
    };
    const obs = new MutationObserver(prova);
    document.addEventListener('DOMContentLoaded', () => { obs.observe(document.body, { childList: true, subtree: true }); prova(); });
    // Se l'app riapre l'ultima schermata usata invece della Home, torno prima alla sua Home
    // Se è una voce del menu utente (es. "Backup e ripristino"), apro il menu
    let homeFatta = false, menuFatto = false;
    const versoHome = setInterval(() => {
      if (fatto) return clearInterval(versoHome);
      const h = document.querySelector('[aria-label="Vai alla Home"]');
      if (h && !homeFatta && h.offsetParent !== null) { homeFatta = true; h.click(); setTimeout(prova, 300); return; }
      homeFatta = true;
      if ((homeFatta || !h) && !menuFatto && ident) {
        const m = [...document.querySelectorAll('button')].find(b => b.offsetParent !== null && !b.closest('#fz-barra-launcher') &&
          norm(b.innerText).split(' ')[0] === norm(ident.id));
        if (m) { menuFatto = true; m.click(); setTimeout(prova, 300); }
      }
    }, 2500);
    setTimeout(() => { obs.disconnect(); clearInterval(versoHome); }, 20000);
  }

  // ---------- Comandi che ora stanno nella pagina iniziale ----------
  // Account, utenti, password, uscita e schede si gestiscono una volta sola per tutte le app.
  const SPOSTATI = [
    [/^(account e utenti|il mio account|utenti)$/, () => ident && ident.ruolo === 'admin' ? 'utenti' : 'profilo'],
    [/^(imposta|cambia) (la )?password$/, () => 'password'],
    [/^(esci|disconnetti|esci dall'account)$/, () => 'esci'],
    [/^duplica questa scheda$/, () => 'duplica'],
  ];
  document.addEventListener('click', e => {
    if (!configurato) return;
    const el = e.target.closest && e.target.closest('button, a, [role=menuitem], [role=button]');
    if (!el || el.closest('#fz-barra-launcher')) return;
    const t = String(el.innerText || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const r = SPOSTATI.find(([re]) => re.test(t));
    if (!r) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const azione = r[1]();
    if (window.top !== window) window.top.postMessage({ fz: 'azione', azione, app: APP, url: location.pathname }, location.origin);
    else location.href = BASE + (azione === 'utenti' ? '#/s/utenti' : '#/' + azione);
  }, true);

  // Senza archivio collegato le app lavorano come prima in modalità locale.
  if (!configurato || !APP) return;

  // ---------- Collegamento a Supabase ----------
  let sb = null, me = null, livello = 'nessuno', profili = [], pronto = null;
  function avvia() {
    if (pronto) return pronto;
    pronto = (async () => {
      const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
      sb = createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
        auth: { persistSession: true, autoRefreshToken: true, storageKey: 'fusaro-sessione' },
      });
      const { data: { session } } = await sb.auth.getSession();
      if (!session) { vaiA(BASE); throw new Error('non collegato'); }
      const [{ data: p }, { data: l }, { data: tutti }] = await Promise.all([
        sb.from('profili').select('*').eq('id', session.user.id).maybeSingle(),
        sb.rpc('livello_app', { p_app: APP }),
        sb.from('profili').select('id,email,nome,ruolo,disattivato,utente'),
      ]);
      if (!p || p.disattivato) { vaiA(BASE); throw new Error('account non attivo'); }
      me = p; livello = l || 'nessuno'; profili = tutti || [p];
      if (p.preferenze && p.preferenze.look) { try { st.call(localStorage, LOOK_K, JSON.stringify({ ...LOOK_BASE, ...p.preferenze.look })); } catch (e) {} }
      if (livello === 'nessuno') { vaiA(BASE + '?negato=' + encodeURIComponent(APP)); throw new Error('nessun accesso'); }
      tokenAlSW(session);
      sb.auth.onAuthStateChange((_e, s) => { if (s) tokenAlSW(s); });
      ascolta();
      return true;
    })();
    return pronto;
  }

  // Nome utente dentro l'app: 'admin' per l'amministratore, altrimenti la parte dell'e-mail prima della @
  const idApp = p => p.ruolo === 'admin' ? 'admin'
    : (p.utente || String(p.email || p.id).split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g, '') || p.id);

  // ---------- Archivio in memoria, allineato con il database ----------
  const cache = new Map();          // percorso -> Map(id -> dati)
  const ascoltatori = new Set();    // { percorso, id?, cb }
  const raccolta = p => { if (!cache.has(p)) cache.set(p, new Map()); return cache.get(p); };
  const copia = o => o == null ? o : JSON.parse(JSON.stringify(o));

  // Ogni raccolta si scarica la prima volta che l'app la apre (a blocchi da 1000 righe)
  const caricate = new Map();
  function carica(percorso) {
    if (virtuale(percorso)) return Promise.resolve();
    if (!caricate.has(percorso)) caricate.set(percorso, (async () => {
      for (let da = 0; ; da += 1000) {
        const { data, error } = await sb.from('documenti_app').select('id,dati').eq('app', APP).eq('percorso', percorso).range(da, da + 999);
        if (error) { caricate.delete(percorso); throw mappaErrore(error); }
        data.forEach(r => raccolta(percorso).set(r.id, r.dati));
        if (data.length < 1000) break;
      }
    })());
    return caricate.get(percorso);
  }

  function ascolta() {
    let ok = false;
    try {
      sb.channel('documenti-' + APP)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'documenti_app', filter: 'app=eq.' + APP }, ev => {
          const r = ev.new && ev.new.percorso ? ev.new : ev.old;
          if (!r || !r.percorso || !caricate.has(r.percorso)) return;
          applica(r.percorso, r.id, ev.eventType === 'DELETE' ? undefined : ev.new.dati);
        })
        .subscribe(stato => { if (stato === 'SUBSCRIBED') ok = true; });
    } catch (e) {}
    // Se il tempo reale non è disponibile, ricontrollo ogni 20 secondi
    setInterval(async () => {
      if (ok || document.hidden) return;
      for (const percorso of caricate.keys()) {
        const { data } = await sb.from('documenti_app').select('id,dati').eq('app', APP).eq('percorso', percorso);
        if (!data) continue;
        const visti = new Set(data.map(r => r.id));
        data.forEach(r => applica(percorso, r.id, r.dati));
        [...raccolta(percorso).keys()].forEach(id => { if (!visti.has(id)) applica(percorso, id, undefined); });
      }
    }, 20000);
  }

  // Applica una modifica alla cache e avvisa chi ascolta (solo se è davvero cambiato qualcosa)
  function applica(percorso, id, dati) {
    const m = raccolta(percorso), prima = m.get(id);
    if (dati === undefined) { if (!m.has(id)) return; m.delete(id); }
    else { if (prima !== undefined && JSON.stringify(prima) === JSON.stringify(dati)) return; m.set(id, dati); }
    const tipo = dati === undefined ? 'removed' : prima === undefined ? 'added' : 'modified';
    ascoltatori.forEach(a => {
      if (a.percorso !== percorso) return;
      if (a.id != null) { if (a.id === id) a.cb(fotoDoc(percorso, id)); }
      else a.cb(fotoRaccolta(percorso, [{ type: tipo, id }]));
    });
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
        look: p.id === me.id ? lookGlobale() : undefined });
    });
    return m;
  }

  function mappaErrore(e) {
    const t = String((e && (e.message || e.code)) || e);
    const err = new Error(t);
    err.code = /row-level security|permission|42501|JWT/i.test(t) ? 'invalid_argument'
      : /payload|too large|413/i.test(t) ? 'quota_exceeded'
      : /fetch|network|Failed|timeout/i.test(t) ? 'unavailable' : 'invalid_argument';
    return err;
  }
  const nuovoId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/-/g, '').slice(0, 20);
  const pulisci = d => JSON.parse(JSON.stringify(d === undefined ? {} : d));   // come Firestore: via undefined e funzioni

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
      const prima = raccolta(this.parent).get(this.id);
      applica(this.parent, this.id, nuovi);                     // subito a schermo, come prima
      const { error } = await sb.from('documenti_app').upsert({ app: APP, percorso: this.parent, id: this.id, dati: nuovi });
      if (error) { applica(this.parent, this.id, prima); throw mappaErrore(error); }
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
      const prima = raccolta(this.parent).get(this.id);
      applica(this.parent, this.id, undefined);
      const { error } = await sb.from('documenti_app').delete().match({ app: APP, percorso: this.parent, id: this.id });
      if (error) { if (prima !== undefined) applica(this.parent, this.id, prima); throw mappaErrore(error); }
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
