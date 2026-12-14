"""Prove funzionali sulle app trasferite: creazione di un elemento (salvato nell'archivio e
ritrovato dopo il ricaricamento) e calcoli identici tra artefatto originale e copia nel sito.
Uso: python3 tests/prova_scritture.py <cartella sito> <cartella artefatti originali> <cartella screenshot>"""
import sys, threading, http.server, json, pathlib, re
from playwright.sync_api import sync_playwright
SITO, ORIG, OUT = map(pathlib.Path, sys.argv[1:4]); OUT.mkdir(parents=True, exist_ok=True)
class H(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        path = path.split('?')[0]
        if path.startswith('/orig/'): return str(ORIG / path[6:])
        return str(SITO / path.lstrip('/') / ('index.html' if path.endswith('/') else ''))
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8767), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
B = 'http://127.0.0.1:8767/'
FINTO = (SITO / 'tests/supabase_finto.js').read_text()
CONFIG = "window.FZ_CONFIG={supabaseUrl:'https://finto.supabase.co',supabaseAnonKey:'x',permettiRegistrazione:false};"
CREA = {'pulsantiere': 'Nuova casa', 'cavi': 'Nuovo progetto', 'fv': 'Nuovo impianto', 'luci': 'Nuovo Progetto luci'}
CALCOLI = {'cavi': ['Cavo singolo', 'Riempimento tubi e canali', 'Pressacavi e piastre'], 'pulsantiere': ['Elenco tasti'], 'fv': ['Soglie e norme', 'Catalogo modelli']}
esito, errori = [], []
def clic_testo(pg, t):
    return pg.evaluate("""t => { const n = s => String(s||'').trim().toLowerCase().replace(/\\s+/g,' ');
      const el = [...document.querySelectorAll('button, a, [role=button]')].find(e => e.offsetParent && !e.closest('#fz-testa, #fz-menu') && (e.innerText||'').split('\\n').some(r => n(r).replace(/^[+\\s]+/,'') === n(t)));
      if (el) { el.click(); return true } return false }""", t)
def testo(pg):
    return pg.evaluate("(() => { const b = document.getElementById('fz-barra-launcher'); const t = document.body.innerText; return b ? t.replace(b.innerText, '') : t })()")
def norm(t):  # tolgo saluti e date che cambiano da una prova all'altra
    t = re.sub(r'Buon(giorno|asera|anotte|pomeriggio), \w+', '', t)
    return re.sub(r'\d{2}/\d{2}/\d{4}( \d{2}:\d{2})?', '', t).strip()
with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    def pagina(collegata):
        ctx = br.new_context(viewport={'width': 1280, 'height': 900}); pg = ctx.new_page()
        pg.on('pageerror', lambda e: errori.append(str(e)[:200]))
        if not collegata:  # originale e anteprima senza archivio
            pg.route('**/shared/config.js', lambda r: r.fulfill(body="window.FZ_CONFIG={supabaseUrl:'',supabaseAnonKey:''};", content_type='application/javascript'))
        if collegata:
            pg.route('**/shared/config.js', lambda r: r.fulfill(body=CONFIG, content_type='application/javascript'))
            pg.route('**/@supabase/supabase-js@2/**', lambda r: r.fulfill(body=FINTO, content_type='application/javascript'))
            pg.add_init_script("localStorage.setItem('fusaro-identita', JSON.stringify({id:'admin',uid:'u1',nome:'Matteo Fusaro',ruolo:'admin'}));")
        return ctx, pg
    # 1. creazione e persistenza
    for app, bottone in CREA.items():
        ctx, pg = pagina(True)
        pg.goto(f'{B}app/{app}/'); pg.wait_for_timeout(5000)
        ok = clic_testo(pg, bottone); pg.wait_for_timeout(2500)
        # alcune app chiedono un nome in una finestra: confermo con Invio se c'è un campo attivo
        if pg.evaluate("document.activeElement && ['INPUT','TEXTAREA'].includes(document.activeElement.tagName)"):
            pg.keyboard.type('Prova trasferimento'); pg.keyboard.press('Enter'); pg.wait_for_timeout(2500)
        docs = pg.evaluate("(JSON.parse(localStorage.getItem('fusaro-mockdb')||'{}').documenti_app||[]).filter(d=>d.app===%r).map(d=>d.percorso)" % app)
        pg.screenshot(path=str(OUT / f'{app}-creato.png'))
        pg.reload(); pg.wait_for_timeout(5000)
        dopo = testo(pg)
        esito.append(f"{app}: pulsante '{bottone}' {'trovato' if ok else 'NON trovato'} · documenti salvati: {sorted(set(docs))} · dopo il ricaricamento la Home mostra ancora l'elemento: {'sì' if ('Nessun' not in dopo.split('ARCHIVI')[0] and docs) else 'da verificare'}")
        ctx.close()
    # 2. calcoli: stessa sezione, originale contro copia
    for app, sezioni in CALCOLI.items():
        for sez in sezioni:
            ctx, pg = pagina(False); pg.goto(f'{B}orig/{app}.html'); pg.wait_for_timeout(4500)
            clic_testo(pg, sez); pg.wait_for_timeout(2500); a = norm(testo(pg)); ctx.close()
            ctx, pg = pagina(True); pg.goto(f'{B}app/{app}/?apri={sez}'); pg.wait_for_timeout(6000); b = norm(testo(pg)); ctx.close()
            ra = [r for r in a.split('\n') if r.strip()]; rb = [r for r in b.split('\n') if r.strip()]
            diverse = [r for r in ra if r not in rb][:6]
            esito.append(f"{app} · {sez}: righe originale {len(ra)}, copia {len(rb)}, righe dell'originale assenti nella copia: {len(diverse)} {diverse}")
    br.close()
srv.shutdown()
print('\n'.join(esito)); print('errori JavaScript:', errori[:10] or 'nessuno')
