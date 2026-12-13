"""Ogni tessera che apre un'app deve arrivare sulla sua sezione (il ponte toglie ?apri= quando ha premuto la voce)."""
import sys, threading, http.server, pathlib, json, re
from playwright.sync_api import sync_playwright
SITO = pathlib.Path(sys.argv[1])
class H(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        path = path.split('?')[0]; return str(SITO / path.lstrip('/') / ('index.html' if path.endswith('/') else ''))
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8784), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
F = (SITO / 'tests/supabase_finto.js').read_text()
cat = json.loads(re.search(r'CATALOGO = (\[.*\]);', (SITO / 'shared/catalogo.js').read_text(), re.S).group(1))
ok, ko = [], []
with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = br.new_context(viewport={'width': 1280, 'height': 900})
    ctx.route('**/shared/config.js', lambda r: r.fulfill(body="window.FZ_CONFIG={supabaseUrl:'https://f.supabase.co',supabaseAnonKey:'x'};", content_type='application/javascript'))
    ctx.route('**/@supabase/supabase-js@2/**', lambda r: r.fulfill(body=F, content_type='application/javascript'))
    ctx.add_init_script("localStorage.setItem('fusaro-identita', JSON.stringify({id:'admin',ruolo:'admin'}));")
    pg = ctx.new_page()
    for z in cat:
        if not z.get('pagina') or '?apri=' not in z['pagina']: continue
        pg.goto('http://127.0.0.1:8784/' + z['pagina']); 
        try: pg.wait_for_function("!location.search.includes('apri=')", timeout=14000); pg.wait_for_timeout(600); ok.append(z['codice'])
        except Exception: ko.append(z['codice'] + ' → ' + z['pagina'])
    br.close()
srv.shutdown()
print(f'arrivate sulla sezione: {len(ok)} · non arrivate: {len(ko)}'); [print('  NO', k) for k in ko]
