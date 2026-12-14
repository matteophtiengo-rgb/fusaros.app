"""Confronto tra gli artefatti originali e le app trasferite nel sito.
Per ogni app: apre l'originale (modalità locale) e la copia nel sito collegata a un Supabase finto,
poi confronta errori, pulsanti visibili e accesso automatico; prova l'apertura diretta delle sezioni.
Uso: python3 tests/prova_app.py <cartella sito> <cartella artefatti originali> <cartella screenshot> [app...]"""
import sys, threading, http.server, functools, json, pathlib, re
from playwright.sync_api import sync_playwright

SITO, ORIG, OUT = map(pathlib.Path, sys.argv[1:4])
SOLO = sys.argv[4:] or ['commesse', 'fv', 'cavi', 'pulsantiere', 'luci']
OUT.mkdir(parents=True, exist_ok=True)

class H(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        if path.startswith('/orig/'): return str(ORIG / path[6:].split('?')[0])
        return str(SITO / path.lstrip('/').split('?')[0]) if not path.endswith('/') else str(SITO / path.lstrip('/').split('?')[0] / 'index.html')
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8766), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()
B = 'http://127.0.0.1:8766/'
FINTO = (SITO / 'tests/supabase_finto.js').read_text()
CONFIG = "window.FZ_CONFIG={supabaseUrl:'https://finto.supabase.co',supabaseAnonKey:'x',permettiRegistrazione:false};"
APRI = {  # una sezione per app da aprire con la tessera del launcher
    'commesse': ['Computi', 'Dichiarazioni', 'Cabine MT'], 'fv': ['Impianti', 'Credenziali', 'CCI'],
    'cavi': ['Lista cavi', 'Pressacavi e piastre', 'Quadri BT'], 'pulsantiere': [], 'luci': [],
}
risultati = {}

def testi_pulsanti(pg):
    return sorted({t.strip().split('\n')[0] for t in pg.eval_on_selector_all(
        'button, a, [role=button]', 'els => els.filter(e => e.offsetParent !== null && !e.closest("#fz-testa, #fz-menu")).map(e => e.innerText)') if t.strip()})

with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    def nuova(collegata, livello='modifica'):
        ctx = br.new_context(viewport={'width': 390, 'height': 844})
        pg = ctx.new_page(); err = []
        pg.on('pageerror', lambda e: err.append(str(e)[:200]))
        pg.on('console', lambda m: m.type == 'error' and not re.search(r'favicon|ERR_|Failed to load resource', m.text) and err.append(m.text[:200]))
        if not collegata:  # originale e anteprima senza archivio
            pg.route('**/shared/config.js', lambda r: r.fulfill(body="window.FZ_CONFIG={supabaseUrl:'',supabaseAnonKey:''};", content_type='application/javascript'))
        if collegata:
            pg.route('**/shared/config.js', lambda r: r.fulfill(body=CONFIG, content_type='application/javascript'))
            pg.route('**/@supabase/supabase-js@2/**', lambda r: r.fulfill(body=FINTO, content_type='application/javascript'))
            pg.add_init_script(f"localStorage.setItem('fusaro-identita', JSON.stringify({{id:'admin',uid:'u1',nome:'Matteo Fusaro',ruolo:'admin'}})); window.__MOCK_LIVELLO='{livello}';")
        return ctx, pg, err

    for app in SOLO:
        r = risultati[app] = {}
        # 1. originale, come girava fuori da Claude (modalità locale)
        ctx, pg, err = nuova(False)
        pg.goto(f'{B}orig/{app}.html'); pg.wait_for_timeout(5000)
        r['orig_errori'] = err[:]; r['orig_pulsanti'] = testi_pulsanti(pg)
        pg.screenshot(path=str(OUT / f'{app}-originale.png'))
        ctx.close()
        # 2. copia nel sito, senza archivio (anteprima)
        ctx, pg, err = nuova(False)
        pg.goto(f'{B}app/{app}/'); pg.wait_for_timeout(5000)
        r['anteprima_errori'] = err[:]; r['anteprima_pulsanti'] = testi_pulsanti(pg)
        ctx.close()
        # 3. copia nel sito collegata all'archivio (finto)
        ctx, pg, err = nuova(True)
        pg.goto(f'{B}app/{app}/'); pg.wait_for_timeout(6000)
        r['coll_errori'] = err[:]; r['coll_pulsanti'] = testi_pulsanti(pg)
        r['password_visibile'] = pg.locator('input[type=password]:visible').count()
        r['testo'] = pg.inner_text('body')[:600]
        pg.screenshot(path=str(OUT / f'{app}-collegata.png'))
        r['documenti'] = pg.evaluate("(JSON.parse(localStorage.getItem('fusaro-mockdb')||'{}').documenti_app||[]).map(d=>d.percorso+'/'+d.id)")
        # apertura diretta delle sezioni
        r['apri'] = {}
        for sez in APRI[app]:
            pg.goto(f'{B}app/{app}/?apri={sez}'); pg.wait_for_timeout(4500)
            r['apri'][sez] = {'url': pg.url, 'testo': pg.inner_text('body')[:300].replace('\n', ' | ')}
            pg.screenshot(path=str(OUT / f'{app}-apri-{sez.replace(" ", "_")}.png'))
        ctx.close()
    br.close()
srv.shutdown()
(OUT / 'risultati.json').write_text(json.dumps(risultati, ensure_ascii=False, indent=1))
for app, r in risultati.items():
    print(f"\n===== {app}")
    print(' errori originale:', len(r['orig_errori']), '| anteprima:', len(r['anteprima_errori']), '| collegata:', len(r['coll_errori']))
    for e in r['coll_errori'][:5]: print('   errore collegata:', e)
    nuovi = set(r['coll_pulsanti']) - set(r['orig_pulsanti']); mancanti = set(r['orig_pulsanti']) - set(r['coll_pulsanti'])
    print(' pulsanti originale', len(r['orig_pulsanti']), '| collegata', len(r['coll_pulsanti']))
    print('   solo nella collegata:', sorted(nuovi)[:15]); print('   solo nell\'originale:', sorted(mancanti)[:15])
    print(' campo password visibile (collegata):', r['password_visibile'], '| documenti scritti:', r['documenti'][:8])
    for s, v in r['apri'].items(): print(f"  apri {s}: {v['testo'][:160]}")
