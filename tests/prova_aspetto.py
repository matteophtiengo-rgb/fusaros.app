"""Prova dell'aspetto comune: scelto nella pagina iniziale (Penombra + Verde, vetro, tono grigio),
ogni app deve aprirsi con lo stesso tema e palette; un cambio dentro un'app torna nella pagina iniziale."""
import sys, threading, http.server, pathlib, json
from playwright.sync_api import sync_playwright
SITO, OUT = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]); OUT.mkdir(parents=True, exist_ok=True)
class H(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        path = path.split('?')[0]; return str(SITO / path.lstrip('/') / ('index.html' if path.endswith('/') else ''))
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8773), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
F = (SITO / 'tests/supabase_finto.js').read_text(); err = []; esito = []
LOOK = {'tema': 'mid', 'palette': 'ottanio', 'glass': True, 'tone': 'grigio'}
with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = br.new_context(viewport={'width': 390, 'height': 844})
    ctx.route('**/shared/config.js', lambda r: r.fulfill(body="window.FZ_CONFIG={supabaseUrl:'https://f.supabase.co',supabaseAnonKey:'x'};", content_type='application/javascript'))
    ctx.route('**/@supabase/supabase-js@2/**', lambda r: r.fulfill(body=F, content_type='application/javascript'))
    ctx.add_init_script("localStorage.setItem('fusaro-identita', JSON.stringify({id:'admin'})); if(!localStorage.getItem('fusaro-look')) localStorage.setItem('fusaro-look', JSON.stringify(%s));" % json.dumps(LOOK))
    pg = ctx.new_page(); pg.on('pageerror', lambda e: err.append(str(e)[:150]))
    for app in ['commesse', 'fv', 'cavi', 'pulsantiere', 'luci']:
        pg.goto(f'http://127.0.0.1:8773/app/{app}/'); pg.wait_for_timeout(5000)
        a = pg.evaluate("""() => { const v = getComputedStyle(document.documentElement); const pp = document.querySelector('.pp');
          return { html: [...document.documentElement.attributes].map(x => x.name + '=' + x.value).join(' '), pp: pp ? [...pp.attributes].map(x => x.name + '=' + x.value).join(' ').slice(0, 160) : '' } }""")
        esito.append(f'{app}: {a}'); pg.screenshot(path=str(OUT / f'aspetto-{app}.png')); continue
        a = pg.evaluate("""() => { const e = document.querySelector('[data-theme]') || document.documentElement;
          const c = getComputedStyle(document.body).backgroundColor;
          return { theme: e.getAttribute('data-theme'), accent: e.getAttribute('data-accent') || e.getAttribute('data-palette') || document.documentElement.getAttribute('data-palette'),
                   glass: e.hasAttribute('data-glass') || document.documentElement.hasAttribute('data-glass'), tone: e.getAttribute('data-tone') || document.documentElement.getAttribute('data-tone'), sfondo: c } }""")
        esito.append(f'{app}: {a}')
        pg.screenshot(path=str(OUT / f'aspetto-{app}.png'))
    # cambio dentro un'app (come fa la sua schermata Impostazioni) → torna nell'aspetto comune
    pg.goto('http://127.0.0.1:8773/app/luci/'); pg.wait_for_timeout(5000)
    pg.evaluate("""() => { const k='fusaro.progettazione.luci.settings'; const o = JSON.parse(localStorage.getItem(k)); o.theme='dark'; o.accent='blu'; localStorage.setItem(k, JSON.stringify(o)); }""")
    esito.append('dopo il cambio in Luci: ' + pg.evaluate("localStorage.getItem('fusaro-look')"))
    pg.goto('http://127.0.0.1:8773/app/cavi/'); pg.wait_for_timeout(4500)
    esito.append('Cavi dopo il cambio: ' + pg.evaluate("(() => { const pp=document.querySelector('.pp'); return pp ? [...pp.attributes].map(x => x.name + '=' + x.value).join(' ').slice(0,160) : '' })()"))
    br.close()
srv.shutdown()
print('\n'.join(esito)); print('errori:', err or 'nessuno')
