"""Prova visiva della pagina iniziale: anteprima e, con un archivio finto, accesso, app e utenti.
Uso: python3 tests/prova_pagina.py <cartella del sito> <cartella screenshot>"""
import sys, threading, http.server, functools, json
from pathlib import Path
from playwright.sync_api import sync_playwright

SITO, OUT = Path(sys.argv[1]), Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)
handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(SITO))
handler.log_message = lambda *a: None
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8765), handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = 'http://127.0.0.1:8765/'

CONFIG_FINTA = """export const CONFIG = { supabaseUrl:'https://finto.supabase.co', supabaseAnonKey:'finta', permettiRegistrazione:true, nomeSito:'App Fusaro Impianti' };"""
APPS = [
 dict(codice='commesse',nome='Gestione documenti commesse',descrizione='Lavori, computi, dichiarazioni, quadri CE, manutenzioni',icona='folders',gruppo='leggera',url_attuale='https://claude.ai/a1',percorso='commesse/',ordine=10,attiva=True),
 dict(codice='fv',nome='Archivio impianti FV',descrizione='Cantieri, impianti, pratiche, credenziali, CCI',icona='solar-panel',gruppo='leggera',url_attuale='https://claude.ai/a2',percorso='fv/',ordine=20,attiva=True),
 dict(codice='cavi',nome='Gestione cavi',descrizione='Pressacavi e piastre, lista cavi, quadri BT',icona='plug',gruppo='leggera',url_attuale='https://claude.ai/a3',percorso='cavi/',ordine=30,attiva=True),
 dict(codice='pulsantiere',nome='Pulsantiere domotica',descrizione='Case e stanze, tasti, foglio cantiere, distinta',icona='device-tablet',gruppo='leggera',url_attuale='https://claude.ai/a4',percorso='pulsantiere/',ordine=40,attiva=True),
 dict(codice='luci',nome='Progettazione luci',descrizione='Planimetrie, punti luce, verifiche, vista 3D',icona='bulb',gruppo='3d',url_attuale='https://claude.ai/a5',percorso='luci/',ordine=50,attiva=True),
 dict(codice='fv3d',nome='Fotovoltaico 3D',descrizione='Falde, moduli, ombre e stringhe (in sviluppo)',icona='cube',gruppo='3d',url_attuale=None,percorso='fv3d/',ordine=60,attiva=True),
]
PROFILI = [
 dict(id='u1',email='matteo@fusaroimpianti.it',nome='Matteo Fusaro',ruolo='admin',disattivato=False),
 dict(id='u2',email='luca.bianchi@fusaroimpianti.it',nome='Luca Bianchi',ruolo='editor',disattivato=False),
 dict(id='u3',email='studio.verdi.progettazione.impianti@esempio-lungo.it',nome='Ing. Giovanna Verdi Dalla Valle',ruolo='external',disattivato=False),
]
PERMESSI = [dict(utente='u2',app='cavi',sezione='*',livello='nessuno'), dict(utente='u3',app='fv',sezione='*',livello='lettura')]

FINTO = """
const DB = %s;
let sessione = null;
function q(tab){ let rows = DB[tab] || []; const b = {
  select(){return b}, order(){return b}, eq(k,v){rows = rows.filter(r=>r[k]===v); return b},
  match(){return Promise.resolve({error:null})}, delete(){return b},
  update(){return {eq:()=>Promise.resolve({error:null})}}, upsert(){return Promise.resolve({error:null})},
  maybeSingle(){return Promise.resolve({data:rows[0]||null,error:null})},
  then(ok){return Promise.resolve({data:rows,error:null}).then(ok)} }; return b; }
export function createClient(){ return {
  auth:{ getSession:async()=>({data:{session:sessione}}), onAuthStateChange(){},
    signInWithPassword:async({email})=>{ sessione={user:{id: email.startsWith('esterno')?'u3':'u1'}}; return {error:null}; },
    signOut:async()=>{sessione=null}, signUp:async()=>({data:{session:null},error:null}),
    resetPasswordForEmail:async()=>({error:null}), updateUser:async()=>({error:null}) },
  from:q,
  rpc:async(fn,a)=>{ const u=sessione?.user.id; const p=DB.permessi.find(x=>x.utente===u&&x.app===a.p_app);
    const r=DB.profili.find(x=>x.id===u).ruolo; let l=p?p.livello:(r==='admin'||r==='editor'?'modifica':r==='viewer'?'lettura':'nessuno');
    if(r==='admin') l='modifica'; return {data:l,error:null}; } }; }
""" % json.dumps(dict(app_elenco=APPS, profili=PROFILI, permessi=PERMESSI))

FORMATI = {'telefono': (390, 844), 'tablet': (820, 1180), 'pc': (1440, 900)}
errori = []

with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    def pagina(fmt, tema, finto):
        w, h = FORMATI[fmt]
        ctx = br.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1, color_scheme='dark' if tema == 'scuro' else 'light')
        pg = ctx.new_page()
        pg.on('console', lambda m: m.type == 'error' and errori.append(f'{fmt}/{tema}: {m.text}'))
        pg.on('pageerror', lambda e: errori.append(f'{fmt}/{tema}: {e}'))
        if finto:
            pg.route('**/shared/config.js', lambda r: r.fulfill(body=CONFIG_FINTA, content_type='application/javascript'))
            pg.route('**/@supabase/supabase-js@2/**', lambda r: r.fulfill(body=FINTO, content_type='application/javascript'))
        return ctx, pg
    def larghezza(pg):
        return pg.evaluate('document.documentElement.scrollWidth - window.innerWidth')

    for fmt in FORMATI:
        for tema in ('chiaro', 'scuro'):
            # 1. anteprima senza archivio
            ctx, pg = pagina(fmt, tema, False)
            pg.goto(BASE); pg.wait_for_selector('#v-home:not(.nascosto) .tile'); pg.wait_for_timeout(600)
            pg.screenshot(path=str(OUT / f'anteprima-{fmt}-{tema}.png'), full_page=True)
            if larghezza(pg) > 0: errori.append(f'{fmt}/{tema} anteprima: scorrimento laterale')
            # menu aperto
            pg.click('#btn-menu'); pg.wait_for_timeout(200)
            box = pg.locator('#menu').bounding_box()
            if box['x'] < 0 or box['x'] + box['width'] > FORMATI[fmt][0]: errori.append(f'{fmt}/{tema}: menu esce dallo schermo')
            pg.screenshot(path=str(OUT / f'menu-{fmt}-{tema}.png'))
            ctx.close()
            # 2. archivio finto: accesso, home admin, utenti, esterno
            ctx, pg = pagina(fmt, tema, True)
            pg.goto(BASE); pg.wait_for_selector('#v-accesso:not(.nascosto)'); pg.wait_for_timeout(400)
            pg.click('#acc-invia'); pg.wait_for_timeout(150)  # campi vuoti → errore
            pg.screenshot(path=str(OUT / f'accesso-{fmt}-{tema}.png'), full_page=True)
            if not pg.inner_text('#acc-msg').strip(): errori.append(f'{fmt}/{tema}: nessun errore con campi vuoti')
            pg.fill('#acc-email', 'matteo@fusaroimpianti.it'); pg.fill('#acc-pw', 'password123'); pg.click('#acc-invia')
            pg.wait_for_selector('#v-home:not(.nascosto) .tile'); pg.wait_for_timeout(400)
            pg.screenshot(path=str(OUT / f'home-admin-{fmt}-{tema}.png'), full_page=True)
            pg.click('#btn-menu'); pg.click('#m-utenti'); pg.wait_for_selector('.utente'); pg.wait_for_timeout(300)
            pg.screenshot(path=str(OUT / f'utenti-{fmt}-{tema}.png'), full_page=True)
            if larghezza(pg) > 0: errori.append(f'{fmt}/{tema} utenti: scorrimento laterale')
            pg.click('#btn-menu'); pg.click('#m-esci'); pg.wait_for_selector('#v-accesso:not(.nascosto)')
            pg.fill('#acc-email', 'esterno@studio.it'); pg.fill('#acc-pw', 'password123'); pg.click('#acc-invia')
            pg.wait_for_selector('#v-home:not(.nascosto)'); pg.wait_for_timeout(400)
            n = pg.locator('.tile').count()
            if n != 1: errori.append(f'{fmt}/{tema}: esterno vede {n} app invece di 1')
            pg.screenshot(path=str(OUT / f'home-esterno-{fmt}-{tema}.png'), full_page=True)
            ctx.close()
    br.close()
srv.shutdown()
print('\n'.join(errori) if errori else 'NESSUN ERRORE')
