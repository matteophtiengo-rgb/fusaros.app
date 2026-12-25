// Supabase finto in memoria, per provare le app trasferite senza un archivio vero.
// Conserva i dati in localStorage ('fusaro-mockdb') così sopravvivono al ricaricamento.
const K = 'fusaro-mockdb';
const leggi = () => { try { return JSON.parse(localStorage.getItem(K)) || null; } catch { return null; } };
const scrivi = db => localStorage.setItem(K, JSON.stringify(db));
let DB = leggi() || {
  profili: [{ id: 'u1', email: 'matteo@fusaroimpianti.it', nome: 'Matteo Fusaro', ruolo: 'admin', disattivato: false, preferenze: {} },
            { id: 'u2', email: 'luca.bianchi@fusaroimpianti.it', nome: 'Luca Bianchi', ruolo: 'editor', disattivato: false, preferenze: {} }],
  documenti_app: [], file: {},
};
const LIVELLO = (window.__MOCK_LIVELLO || 'modifica');
let sessione = { access_token: 'tok', user: { id: 'u1' } };
const ascolti = []; window.__MOCK_EMETTI = ev => ascolti.forEach(f => f(ev));   // per le prove: simula un evento in tempo reale
function salva() { scrivi(DB); }
function query(tab) {
  let righe = () => DB[tab] || [];
  const filtri = [];
  let da = 0, a = 1e9, singolo = false;
  const esegui = () => {
    let r = righe().filter(x => filtri.every(f => f(x)));
    r = r.slice(da, a + 1).map(x => JSON.parse(JSON.stringify(x)));
    return singolo ? { data: r[0] || null, error: null } : { data: r, error: null };
  };
  const b = {
    select() { return b; }, order() { return b; }, limit() { return b; },
    eq(k, v) { filtri.push(x => x[k] === v); return b; },
    gt(k, v) { window.__MOCK_DELTA = (window.__MOCK_DELTA || 0) + 1; filtri.push(x => (x[k] || '') > v); return b; },
    range(x, y) { da = x; a = y; return b; },
    maybeSingle() { singolo = true; if (tab === 'metel_info') return Promise.resolve({ data: (window.__MOCK_METEL || []).length ? { articoli: window.__MOCK_METEL.length, aggiornato: '14/12/2026', fonte: 'prova.TXT', nomi: { VIW: 'VIMAR SPA', BTI: 'BTICINO', ABL: 'ABL ITALIA' }, sigle: { VIW: 2, BTI: 1, ABL: 2 }, in_db: window.__MOCK_METEL_INDB || [], file_ok: !!window.__MOCK_METEL_INDB, caricato: '2026-12-15T08:00:00Z' } : null, error: null }); return Promise.resolve(esegui()); },
    upsert(rec) {
      if (LIVELLO !== 'modifica' && tab === 'documenti_app') return Promise.resolve({ error: { message: 'new row violates row-level security policy' } });
      const l = DB[tab] = DB[tab] || [];
      const i = l.findIndex(x => x.app === rec.app && x.percorso === rec.percorso && x.id === rec.id);
      const vecchio = i >= 0 ? l[i] : null;
      const ora = new Date().toISOString();
      if (i >= 0) l[i] = { ...rec, aggiornato: ora }; else l.push({ ...rec, aggiornato: ora });
      salva();
      setTimeout(() => ascolti.forEach(f => f({ eventType: vecchio ? 'UPDATE' : 'INSERT', new: rec, old: vecchio || {} })), 5);
      return Promise.resolve({ error: null });
    },
    delete() {
      return { match: m => {
        const l = DB[tab] || [];
        const i = l.findIndex(x => Object.entries(m).every(([k, v]) => x[k] === v));
        if (i >= 0) { const [old] = l.splice(i, 1); salva(); setTimeout(() => ascolti.forEach(f => f({ eventType: 'DELETE', new: {}, old })), 5); }
        return Promise.resolve({ error: null });
      } };
    },
    then(ok, ko) { return Promise.resolve(esegui()).then(ok, ko); },
  };
  return b;
}
export function createClient() {
  return {
    auth: {
      getSession: async () => ({ data: { session: sessione } }),
      onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } } }; },
      signInWithPassword: async () => ({ error: null }), signOut: async () => { sessione = null; },
    },
    from: query,
    rpc: async (fn, a) => {
      if (fn === 'livello_app') return { data: LIVELLO, error: null };
      if (fn === 'salva_documento') {   // come in supabase/schema.sql
        if (LIVELLO !== 'modifica') return { data: null, error: { message: 'new row violates row-level security policy' } };
        const l = DB.documenti_app, x = l.find(y => y.app === a.p_app && y.percorso === a.p_percorso && y.id === a.p_id);
        if (x && !x.aggiornato) x.aggiornato = '2026-01-01T00:00:00Z';   // riga messa a mano dalla prova
        if (x && x.aggiornato !== a.p_base) return { data: { esito: 'cambiato', dati: JSON.parse(JSON.stringify(x.dati)), aggiornato: x.aggiornato, da: 'u2' }, error: null };
        if (!x && a.p_base) return { data: { esito: 'eliminato' }, error: null };
        const ora = new Date().toISOString().replace('Z', String(DB.giro = ((DB.giro || 0) + 1) % 1000).padStart(3, '0') + 'Z');
        const rec = { app: a.p_app, percorso: a.p_percorso, id: a.p_id, dati: JSON.parse(JSON.stringify(a.p_dati)), aggiornato: ora, aggiornato_da: 'u1' };
        if (x) Object.assign(x, rec); else l.push(rec);
        salva(); setTimeout(() => ascolti.forEach(f => f({ eventType: x ? 'UPDATE' : 'INSERT', new: rec, old: {} })), 5);
        return { data: { esito: 'ok', aggiornato: ora }, error: null };
      }
      // catalogo Metel finto (window.__MOCK_METEL = righe "sigla\tcodice\tdescrizione\tum\tlistino\tsconto\tcosto\tfornitore")
      const M = window.__MOCK_METEL || [];
      if (fn === 'cerca_metel') { const w = String(a.p_testo).toLowerCase().split(/\s+/).filter(Boolean);
        const r = M.filter(l => (!a.p_sigle || a.p_sigle.includes(l.split('\t')[0])) && w.every(x => l.toLowerCase().includes(x)));
        return { data: r.slice(0, a.p_limite).map(riga => ({ riga, totale: r.length })), error: null }; }
      if (fn === 'metel_per_codici') { const c = a.p_codici.map(x => x.toUpperCase()); return { data: M.filter(l => c.includes(l.split('\t')[1].toUpperCase())), error: null }; }
      return { data: null, error: null };
    },
    channel() {
      const c = { on(_t, _f, cb) { ascolti.push(cb); return c; }, subscribe(cb) { setTimeout(() => cb && cb('SUBSCRIBED'), 10); return c; } };
      return c;
    },
    storage: { from: (b) => b === 'metel' ? ({
      // file per marca del catalogo Metel finto: window.__MOCK_METEL_FILE = { SIGLA: "righe…" } (compresse al volo)
      download: async id => { const s = id.replace(/\.tsv\.gz$/, ''); const txt = (window.__MOCK_METEL_FILE || {})[s]; if (txt == null) return { data: null, error: { message: 'not found' } };
        window.__MOCK_METEL_SCARICATI = (window.__MOCK_METEL_SCARICATI || 0) + 1;
        return { data: await new Response(new Blob([txt]).stream().pipeThrough(new CompressionStream('gzip'))).blob(), error: null }; },
    }) : ({
      upload: async (id, blob) => { DB.file[id] = await blob.text(); salva(); return { error: null }; },
      remove: async ids => { ids.forEach(i => delete DB.file[i]); salva(); return { error: null }; },
      download: async id => DB.file[id] != null ? { data: new Blob([DB.file[id]]), error: null } : { data: null, error: { message: 'not found' } },
    }) },
  };
}
