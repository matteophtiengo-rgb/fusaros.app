// Finestra "Richiedi assistenza": la usano la pagina iniziale e tutte le app (tramite il ponte).
// Il ticket va nella tabella public.ticket: lo leggono solo gli amministratori.
// Uso: import('…/shared/assistenza.js').then(m => m.apriAssistenza({ sb, app, sezione }))

const CSS = `
#fz-aiuto{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;padding:16px;background:rgba(0,0,0,.45);font:15px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
#fz-aiuto .fa-c{width:min(520px,100%);max-height:calc(100dvh - 32px);overflow:auto;border-radius:14px;padding:20px;box-shadow:0 18px 50px rgba(0,0,0,.35);background:var(--fa-bg);color:var(--fa-ink);border:1px solid var(--fa-line)}
#fz-aiuto h2{margin:0 0 4px;font-size:18px;display:flex;align-items:center;gap:8px;color:var(--fa-ink)}
#fz-aiuto p{margin:0 0 12px;color:var(--fa-mute);font-size:14px}
#fz-aiuto label{display:block;font-weight:600;font-size:14px;margin:12px 0 6px;color:var(--fa-ink)}
#fz-aiuto input,#fz-aiuto textarea{box-sizing:border-box;width:100%;font:inherit;padding:10px 12px;border-radius:10px;border:1px solid var(--fa-line2);background:var(--fa-field);color:var(--fa-ink)}
#fz-aiuto textarea{min-height:140px;resize:vertical}
#fz-aiuto input:focus,#fz-aiuto textarea:focus{outline:2px solid var(--fa-acc);outline-offset:0;border-color:var(--fa-acc)}
#fz-aiuto .fa-info{margin-top:10px;font-size:13px;color:var(--fa-mute)}
#fz-aiuto .fa-az{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;margin-top:16px}
#fz-aiuto button{min-height:44px;padding:0 18px;border-radius:10px;font:inherit;font-weight:600;cursor:pointer;border:1px solid var(--fa-line2);background:var(--fa-field);color:var(--fa-ink)}
#fz-aiuto button.fa-pri{background:var(--fa-acc);border-color:var(--fa-acc);color:#fff}
#fz-aiuto button:disabled{opacity:.6;cursor:default}
#fz-aiuto .fa-msg{min-height:1.4em;margin-top:10px;font-size:14px}
#fz-aiuto .fa-msg.err{color:var(--fa-err)} #fz-aiuto .fa-msg.ok{color:var(--fa-ok)}
@media (max-width:420px){#fz-aiuto .fa-az button{flex:1 1 100%}}
`;

// Chiaro o scuro in base allo sfondo effettivo della pagina (le app usano temi diversi)
function scuro() {
  const c = getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g);
  if (c && c.length >= 3 && (c.length < 4 || +c[3] > 0.2)) return (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) < 128;
  const h = document.documentElement;
  if (/dark|mid|dim/.test(h.dataset.theme || h.dataset.ui || '')) return true;
  return matchMedia('(prefers-color-scheme: dark)').matches;
}
const COLORI = {
  chiaro: { bg: '#ffffff', ink: '#18181b', mute: '#52525b', line: '#e4e4e7', line2: '#d4d4d8', field: '#fafafa', acc: '#b0303a', err: '#b42318', ok: '#1f7a4d' },
  scuro: { bg: '#1c1c20', ink: '#ececef', mute: '#a1a1aa', line: '#2e2e34', line2: '#3f3f46', field: '#232327', acc: '#e0605a', err: '#ff7b6e', ok: '#58c48d' },
};

export function apriAssistenza({ sb, app = 'portale', sezione = '', nomeApp = '' } = {}) {
  if (document.getElementById('fz-aiuto')) return;
  if (!document.getElementById('fz-aiuto-css')) { const s = document.createElement('style'); s.id = 'fz-aiuto-css'; s.textContent = CSS; document.head.appendChild(s); }
  const k = COLORI[scuro() ? 'scuro' : 'chiaro'];
  const el = document.createElement('div'); el.id = 'fz-aiuto';
  Object.entries(k).forEach(([n, v]) => el.style.setProperty('--fa-' + n, v));
  const dove = [nomeApp, sezione].filter(Boolean).join(' · ');
  el.innerHTML = `<form class="fa-c" role="dialog" aria-modal="true" aria-labelledby="fa-t" novalidate>
    <h2 id="fa-t">Richiedi assistenza</h2>
    <p>Descrivi il problema o la richiesta: la ricevono gli amministratori.</p>
    <label for="fa-o">Oggetto</label><input id="fa-o" maxlength="200" required placeholder="es. Non riesco a salvare un impianto">
    <label for="fa-d">Descrizione</label><textarea id="fa-d" maxlength="8000" required placeholder="Cosa stavi facendo, cosa ti aspettavi e cosa è successo."></textarea>
    <div class="fa-info">Al ticket si aggiungono da soli${dove ? ` la sezione aperta (${dove}),` : ''} l'indirizzo della pagina, il browser e la misura dello schermo.</div>
    <div class="fa-msg" role="status"></div>
    <div class="fa-az"><button type="button" class="fa-no">Annulla</button><button type="submit" class="fa-pri">Invia ticket</button></div>
  </form>`;
  document.body.appendChild(el);
  const f = el.querySelector('form'), msg = el.querySelector('.fa-msg'), invia = el.querySelector('.fa-pri');
  const chiudi = () => { el.remove(); document.removeEventListener('keydown', esc, true); };
  const esc = e => { if (e.key === 'Escape') { e.stopPropagation(); chiudi(); } };
  document.addEventListener('keydown', esc, true);
  el.addEventListener('click', e => { if (e.target === el) chiudi(); });
  el.querySelector('.fa-no').onclick = chiudi;
  const scrivi = (t, ok) => { msg.textContent = t; msg.className = 'fa-msg ' + (ok ? 'ok' : 'err'); };
  f.onsubmit = async e => {
    e.preventDefault();
    const oggetto = el.querySelector('#fa-o').value.trim(), testo = el.querySelector('#fa-d').value.trim();
    if (oggetto.length < 3) return scrivi('Scrivi un oggetto (almeno 3 caratteri).');
    if (!testo) return scrivi('Scrivi una descrizione.');
    if (!sb) return scrivi('L\'archivio non è collegato: il ticket non si può inviare.');
    invia.disabled = true; scrivi('Invio in corso…', true);
    let url = location.href;
    try { if (window.top !== window && window.top.location.origin === location.origin) url = window.top.location.href + ' › ' + location.href; } catch (x) {}
    const dettagli = { pagina: url, browser: navigator.userAgent, schermo: `${screen.width}×${screen.height} (finestra ${innerWidth}×${innerHeight})`, lingua: navigator.language };
    const { error } = await sb.from('ticket').insert({ oggetto, testo, app, sezione: sezione || null, dettagli });
    invia.disabled = false;
    if (error) return scrivi(/relation|does not exist|schema cache/i.test(error.message) ? 'Funzione non ancora attiva: va eseguito su Supabase lo script supabase/ticket.sql.' : 'Ticket non inviato: ' + error.message);
    f.querySelectorAll('input,textarea').forEach(x => { x.disabled = true; });
    invia.hidden = true; el.querySelector('.fa-no').textContent = 'Chiudi';
    scrivi('Ticket inviato agli amministratori.', true);
    el.querySelector('.fa-no').focus();
  };
  setTimeout(() => el.querySelector('#fa-o').focus(), 30);
}
