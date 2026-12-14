"""Testata unica: una scheda per app, cambio di sezione nella stessa scheda (dalla pagina iniziale e dal selettore),
menu del selettore su telefono, tablet e PC, tema chiaro e scuro.
Uso: python3 tests/prova_testata.py <cartella sito> <cartella screenshot>"""
import sys, threading, http.server, pathlib, re
from playwright.sync_api import sync_playwright
SITO, OUT = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]); OUT.mkdir(parents=True, exist_ok=True)
class H(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        path = path.split('?')[0]; return str(SITO / path.lstrip('/') / ('index.html' if path.endswith('/') else ''))
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8786), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
F = (SITO / 'tests/supabase_finto.js').read_text()
# finto Supabase della pagina iniziale: lo stesso di prova_pagina.py
_src = (SITO / 'tests/prova_pagina.py').read_text()
_ns = {'SITO': SITO, 'json': __import__('json')}
exec(_src[_src.index('APPS = ['):_src.index('FORMATI =')], _ns)
F_CASA = _ns['FINTO']
def finto(r):
    fr = r.request.frame
    r.fulfill(body=F if fr and '/app/' in fr.url else F_CASA, content_type='application/javascript')
# per ogni app: prima sezione, seconda sezione (dalla pagina iniziale), terza (dal selettore) e un testo che la riconosce
CASI = {
    'commesse': ('Computi', 'Dichiarazioni', 'Manutenzioni'),
    'fv': ('Impianti FV', 'CCI', 'Cantieri FV'),
    'cavi': ('Lista cavi', 'Quadri BT', 'Pressacavi e piastre'),
    'pulsantiere': ('Case e pulsantiere', 'Elenco tasti', 'Foglio di cantiere'),
    'luci': ('Progetti luci', 'Punti luce', 'Riepilogo luci'),
}
errori, esiti = [], []
def tessera(pg, nome):
    if pg.locator('#tab-casa').is_visible(): pg.locator('#tab-casa').click(); pg.wait_for_timeout(300)
    pg.locator('a[data-pagina]', has_text=re.compile('^\\s*' + re.escape(nome) + '\\b')).first.click()

with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for tema in ['light', 'dark']:
        for w, h in [(1280, 820), (820, 1100), (390, 844)]:
            ctx = br.new_context(viewport={'width': w, 'height': h}, color_scheme=tema)
            ctx.route('**/shared/config.js', lambda r: r.fulfill(body="window.FZ_CONFIG={supabaseUrl:'https://f.supabase.co',supabaseAnonKey:'x'};", content_type='application/javascript'))
            ctx.route('**/@supabase/supabase-js@2/**', finto)
            ctx.add_init_script("localStorage.setItem('fusaro-mock-sess', JSON.stringify({user:{id:'u1'}})); localStorage.setItem('fusaro-identita', JSON.stringify({id:'admin',uid:'u1',nome:'Matteo Fusaro',ruolo:'admin'})); window.__MOCK_LIVELLO='modifica';"
                                f"if(!localStorage.getItem('fusaro-look'))localStorage.setItem('fusaro-look', JSON.stringify({{tema:'{tema}'}}));")
            pg = ctx.new_page()
            pg.on('pageerror', lambda e: errori.append(str(e)[:200]))
            pg.goto('http://127.0.0.1:8786/'); pg.wait_for_selector('a[data-pagina]', timeout=15000)
            solo = CASI if (tema, w) == ('light', 1280) else {'commesse': CASI['commesse'], 'cavi': CASI['cavi'], 'luci': CASI['luci']}
            for app, (s1, s2, s3) in solo.items():
                tessera(pg, s1); pg.wait_for_timeout(3500)
                tessera(pg, s2); pg.wait_for_timeout(3000)
                n = pg.locator('#schede-in .tab').count()
                fr = pg.frame_locator('#cornici iframe:not(.nascosto)')
                lab = fr.locator('#fz-testa .fz-sel').inner_text(timeout=8000)
                esiti.append((tema, w, app, 'schede', n, 'etichetta', lab.replace('\n', ' ')))
                fr.locator('#fz-testa .fz-sel').click(); pg.wait_for_timeout(400)
                pg.screenshot(path=str(OUT / f'{tema}-{w}-{app}-menu.png'))
                box = fr.locator('#fz-menu').bounding_box()
                if not box or box['x'] < 0 or box['x'] + box['width'] > w + 1: errori.append(f'menu fuori schermo {tema} {w} {app} {box}')
                fr.locator('#fz-menu button', has_text=s3).first.click(); pg.wait_for_timeout(3000)
                pg.screenshot(path=str(OUT / f'{tema}-{w}-{app}-dopo.png'))
                sw = pg.evaluate("(() => { const f = document.querySelector('#cornici iframe:not(.nascosto)'); const d = f.contentDocument.documentElement; return d.scrollWidth - d.clientWidth; })()")
                if sw > 2: errori.append(f'scorrimento laterale {tema} {w} {app}: {sw}px')
            ctx.close()
    br.close()
srv.shutdown()
for e in esiti: print(*e)
print('ERRORI:', len(errori)); [print('  ', e) for e in errori[:30]]
