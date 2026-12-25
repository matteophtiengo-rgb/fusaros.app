// Modulo comune delle app Fusaro Impianti: archivio, login, permessi, tema.
// Ogni app lo importa con:  import { fz } from '../shared/fusaro.js';
export const CONFIG = window.FZ_CONFIG || {};

// Copia nel sito, versione fissa (shared/vendor/VERSIONI.md): prima arrivava da un sito esterno e si aggiornava da sola
const LIB_SUPABASE = './vendor/supabase.js';

export const configurato = Boolean(CONFIG.supabaseUrl && CONFIG.supabaseAnonKey);

let _client = null;
export async function client() {
  if (!configurato) return null;
  if (_client) return _client;
  const { createClient } = await import(LIB_SUPABASE);
  // Stessa chiave di sessione per tutte le app: entri una volta e vale ovunque.
  _client = createClient(CONFIG.supabaseUrl, CONFIG.supabaseAnonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'fusaro-sessione' },
  });
  return _client;
}

// ---- Aspetto: tema, palette, vetro e tono, uguali in tutte le app (vedi aspetto.js) ----
import { applicaLook, leggiLook, scriviLook } from './aspetto.js';
export { applicaLook, leggiLook, scriviLook };
export function temaAttuale() { return leggiLook().tema; }
export function applicaTema(t) { const l = leggiLook(); if (t) l.tema = t; scriviLook(l); applicaLook(l); }

// ---- Utente e permessi ----
export async function sessione() {
  const sb = await client();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session;
}

export async function profilo() {
  const sb = await client();
  const s = await sessione();
  if (!sb || !s) return null;
  const { data, error } = await sb.from('profili').select('*').eq('id', s.user.id).maybeSingle();
  if (error) throw error;
  if (data) {
    if (data.ruolo === 'admin') {   // con più amministratori solo il primo creato resta 'admin' dentro le app
      const r = await sb.from('profili').select('id,creato').eq('ruolo', 'admin').order('creato').limit(1);
      data.primoAdmin = !r.data || !r.data[0] || r.data[0].id === data.id;
    }
    salvaIdentita(data);
  }
  return data;
}

// Restituisce 'nessuno' | 'lettura' | 'modifica' per l'utente collegato
// Nome utente usato dentro le app trasferite: il primo amministratore è 'admin', gli altri il loro nome utente o la parte
// dell'e-mail prima della @ (es. luca.bianchi). Lo legge il ponte delle app.
export function idApp(p) {
  if (!p) return '';
  if (p.ruolo === 'admin' && p.primoAdmin !== false) return 'admin';
  return p.utente || String(p.email || p.id).split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g, '') || p.id;
}
function salvaIdentita(p) {
  try { localStorage.setItem('fusaro-identita', JSON.stringify({ id: idApp(p), uid: p.id, nome: p.nome || '', ruolo: p.ruolo })); } catch {}
}

export async function livello(app) {
  const sb = await client();
  if (!sb) return 'nessuno';
  const { data, error } = await sb.rpc('livello_app', { p_app: app });
  if (error) throw error;
  return data;
}

// Le tessere visibili all'utente collegato, con il suo livello su ognuna
export async function mieSezioni() {
  const sb = await client();
  if (!sb) return [];
  const { data, error } = await sb.rpc('mie_sezioni');
  if (error) throw error;
  return data || [];
}

// Da chiamare all'avvio di ogni app: se non sei collegato torni alla pagina iniziale.
export async function richiediLogin(app) {
  const s = await sessione();
  const base = new URL('../', import.meta.url);
  if (!s) { location.href = base.href + '?torna=' + encodeURIComponent(location.pathname); return null; }
  const p = await profilo();
  if (!p || p.disattivato) { location.href = base.href; return null; }
  const l = app ? await livello(app) : 'modifica';
  if (l === 'nessuno') { location.href = base.href + '?negato=' + encodeURIComponent(app); return null; }
  return { profilo: p, livello: l, sola_lettura: l === 'lettura' };
}

export async function esci() {
  const sb = await client();
  if (sb) await sb.auth.signOut();
  try { localStorage.removeItem('fusaro-identita'); } catch {}
  location.href = new URL('../', import.meta.url).href;
}

// Controllo doppioni prima di salvare un soggetto
export async function soggettiSimili(denominazione, cf = null, piva = null, escludi = null) {
  const sb = await client();
  if (!sb) return [];
  const { data, error } = await sb.rpc('soggetti_simili', {
    p_denominazione: denominazione, p_cf: cf, p_piva: piva, p_escludi: escludi,
  });
  if (error) throw error;
  return data || [];
}

export const RUOLI = {
  admin: 'Amministratore', editor: 'Editor', viewer: 'Visualizzatore', external: 'Esterno',
};
export const LIVELLI = { nessuno: 'Nessun accesso', lettura: 'Lettura', modifica: 'Modifica' };

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const fz = { CONFIG, configurato, client, sessione, profilo, livello, richiediLogin, esci,
  mieSezioni, soggettiSimili, applicaTema, temaAttuale, applicaLook, leggiLook, scriviLook, RUOLI, LIVELLI, esc };
