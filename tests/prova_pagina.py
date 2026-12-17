"""Prova visiva della pagina iniziale: anteprima e, con un archivio finto, accesso, app e utenti.
Uso: python3 tests/prova_pagina.py <cartella del sito> <cartella screenshot>"""
import sys, threading, http.server, functools, json
from pathlib import Path
from playwright.sync_api import sync_playwright

SITO, OUT = Path(sys.argv[1]), Path(sys.argv[2])
MODULI = Path(__file__).parent / 'moduli'   # moduli compilati con dati di prova
OUT.mkdir(parents=True, exist_ok=True)
handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(SITO))
handler.log_message = lambda *a: None
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8765), handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = 'http://127.0.0.1:8765/'

CONFIG_FINTA = """window.FZ_CONFIG = { supabaseUrl:'https://finto.supabase.co', supabaseAnonKey:'finta', permettiRegistrazione:true, nomeSito:'App Fusaro Impianti' };"""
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

import re as _re
_cat = json.loads(_re.search(r'export const CATALOGO = (\[.*\]);', (SITO/'shared/catalogo.js').read_text(), _re.S).group(1))
SOGGETTI = [dict(id='s1',tipo='persona_fisica',denominazione='Mario Rossi',cf='RSSMRA80A01F205X',piva=None,comune='Vicenza',prov='VI'),
            dict(id='s2',tipo='persona_giuridica',denominazione='Condominio Aurora di Via Roma 12 con nome molto lungo per la prova',cf=None,piva='01234567890',comune='Schio',prov='VI')]
FINTO = """
const DB = %s;
const CAT = %s;
window.__DB = DB;
let sessione = JSON.parse(localStorage.getItem('fusaro-mock-sess') || 'null');
function q(tab){ let rows = DB[tab] || []; const b = {
  select(){return b}, order(){return b}, limit(){return b}, range(){return b}, eq(k,v){rows = rows.filter(r=>r[k]===v); return b},
  match(){return Promise.resolve({error:null})}, delete(){return b}, neq(k,v){rows = rows.filter(r=>r[k]!==v); return b},
  insert(r){(DB[tab]=DB[tab]||[]).push({...r,id:'n'+Date.now(),creato:new Date().toISOString(),stato:'aperto',autore:sessione&&sessione.user.id}); return Promise.resolve({error:null})},
  update(){return {eq:()=>Promise.resolve({error:null})}}, upsert(r){ (Array.isArray(r)?r:[r]).forEach(x=>{ const L=(DB[tab]=DB[tab]||[]); const chiave=y=>y.id!==undefined?y.app+'|'+y.percorso+'|'+y.id:y.sigla+'|'+y.codice; const i=L.findIndex(y=>chiave(y)===chiave(x)); if(i>=0) L[i]=x; else L.push(x); }); return Promise.resolve({error:null})},
  maybeSingle(){return Promise.resolve({data:rows[0]||null,error:null})},
  then(ok){return Promise.resolve({data:rows,count:rows.length,error:null}).then(ok)} }; return b; }
function ruolo(){ return DB.profili.find(x=>x.id===sessione?.user.id)?.ruolo; }
function liv(z){ const u=sessione.user.id, r=ruolo(); if(r==='admin') return 'modifica'; if(z.ruolo_minimo==='admin') return 'nessuno';
  const p=DB.permessi.find(x=>x.utente===u&&x.app===z.app&&(x.sezione===z.codice||x.sezione==='*'));
  let l=p?p.livello:(r==='editor'?'modifica':r==='viewer'?'lettura':'nessuno'); return l; }
export function createClient(){ return {
  auth:{ getSession:async()=>({data:{session:sessione}}), onAuthStateChange(){},
    signInWithPassword:async({email})=>{ sessione={user:{id: email.startsWith('esterno')?'u3':'u1'}}; localStorage.setItem('fusaro-mock-sess', JSON.stringify(sessione)); return {error:null}; },
    signOut:async()=>{sessione=null; localStorage.removeItem('fusaro-mock-sess')}, signUp:async()=>({data:{session:null},error:null}),
    resetPasswordForEmail:async()=>({error:null}), updateUser:async()=>({error:null}) },
  from:q,
  rpc:async(fn,a)=>{
    if(fn==='metel_svuota'){ DB.metel=[]; DB.metel_info=[]; return {error:null}; }
    if(fn==='email_per_accesso') return {data: a.p_utente==='matteo' ? 'matteo@fusaroimpianti.it' : null, error:null};
    if(fn==='mie_sezioni') return {data:CAT.map(z=>({...z,livello:liv(z)})).filter(z=>z.livello!=='nessuno'),error:null};
    if(fn==='soggetti_simili') return {data:DB.soggetti.filter(x=>(a.p_cf&&x.cf===a.p_cf)||x.denominazione.toLowerCase().includes((a.p_denominazione||'').toLowerCase().split(' ')[0])).map(x=>({...x,motivo:'nome simile',somiglianza:.6})),error:null};
    if(fn==='livello_app') return {data:liv({app:a.p_app,codice:'*'}),error:null};
    return {data:'modifica',error:null}; },
  channel(){ const c={on(){return c},subscribe(cb){return c}}; return c; },
  storage:{from:(b)=>({upload:async(id)=>{ if(b==='metel'){ (window.__FILE=window.__FILE||[]).push(id); } return {error:null}; },remove:async()=>({error:null}),download:async()=>({data:null,error:{message:'x'}})})} }; }
""" % (json.dumps(dict(app_elenco=APPS+[dict(codice='archivio',nome='Archivio comune',ordine=5)], documenti_app=[dict(app='archivio',percorso='clienti',id='c1',dati=dict(nome='ROSSI MARIO',cf='RSSMRA80A01A059X',tel=''))], ticket=[dict(id=7,autore='u2',oggetto='Non salva un impianto',testo='Premo Salva e non succede nulla.',app='fv',sezione='Impianti',dettagli=dict(pagina='app/fv/',schermo='390×844'),stato='aperto',creato='2026-12-14T08:00:00Z')], profili=PROFILI, permessi=PERMESSI, soggetti=SOGGETTI, sezioni=_cat)), json.dumps(_cat))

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
        if not finto:  # anteprima: archivio non collegato
            pg.route('**/shared/config.js', lambda r: r.fulfill(body="window.FZ_CONFIG={supabaseUrl:'',supabaseAnonKey:'',permettiRegistrazione:true};", content_type='application/javascript'))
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
            n = pg.locator('.tile').count()
            if n != 43: errori.append(f'{fmt}/{tema} anteprima: {n} tessere invece di 43')
            pg.screenshot(path=str(OUT / f'anteprima-{fmt}-{tema}.png'), full_page=True)
            if larghezza(pg) > 0: errori.append(f'{fmt}/{tema} anteprima: scorrimento laterale')
            pg.fill('#cerca', 'quadr'); pg.wait_for_timeout(100)
            nv = pg.locator('.tile:not(.nascosto)').count()
            if nv < 2: errori.append(f'{fmt}/{tema}: ricerca "quadr" mostra {nv} tessere')
            pg.fill('#cerca', '')
            # vista compatta (predefinita): espando una tessera e chiudo un gruppo
            pg.locator('.tile-info').first.click(); pg.wait_for_timeout(150)
            if not pg.locator('.tile.aperta .tile-dett').first.is_visible(): errori.append(f'{fmt}/{tema}: tessera non si espande')
            pg.locator('.gruppo-testa').nth(1).click(); pg.wait_for_timeout(150)
            pg.screenshot(path=str(OUT / f'compatta-{fmt}-{tema}.png'), full_page=True)
            if larghezza(pg) > 0: errori.append(f'{fmt}/{tema} compatta: scorrimento laterale')
            pg.click('[data-vista=grande]'); pg.wait_for_timeout(150)
            pg.screenshot(path=str(OUT / f'grande-{fmt}-{tema}.png'), full_page=True)
            pg.reload(); pg.wait_for_selector('#gruppi.vista-grande .tile')  # la scelta resta salvata
            if pg.locator('.gruppo.chiuso').count() != 1: errori.append(f'{fmt}/{tema}: gruppo chiuso non ricordato')
            pg.click('[data-vista=compatta]')
            pg.locator('.gruppo.chiuso .gruppo-testa').click()
            pg.click('#btn-menu'); pg.wait_for_timeout(200)
            box = pg.locator('#menu').bounding_box()
            if box['x'] < 0 or box['x'] + box['width'] > FORMATI[fmt][0]: errori.append(f'{fmt}/{tema}: menu esce dallo schermo')
            pg.screenshot(path=str(OUT / f'menu-{fmt}-{tema}.png'))
            ctx.close()
            # 2. archivio finto
            ctx, pg = pagina(fmt, tema, True)
            pg.goto(BASE); pg.wait_for_selector('#v-accesso:not(.nascosto)'); pg.wait_for_timeout(300)
            pg.click('#acc-invia'); pg.wait_for_timeout(150)
            if not pg.inner_text('#acc-msg').strip(): errori.append(f'{fmt}/{tema}: nessun errore con campi vuoti')
            if pg.locator('#campo-nome').is_visible(): errori.append(f'{fmt}/{tema}: campo nome visibile in accesso')
            pg.fill('#acc-email', 'sconosciuto'); pg.fill('#acc-pw', 'password123'); pg.click('#acc-invia'); pg.wait_for_timeout(300)
            if 'non trovato' not in pg.inner_text('#acc-msg'): errori.append(f'{fmt}/{tema}: nome utente sconosciuto non segnalato')
            pg.fill('#acc-email', 'matteo'); pg.click('#acc-invia')   # accesso con il nome utente
            pg.wait_for_selector('#v-home:not(.nascosto) .tile'); pg.wait_for_timeout(400)
            n = pg.locator('.tile').count()
            if n != 50: errori.append(f'{fmt}/{tema}: admin vede {n} tessere invece di 50')
            pg.screenshot(path=str(OUT / f'home-admin-{fmt}-{tema}.png'), full_page=True)
            pg.click('#btn-menu'); pg.click('#m-nome'); pg.wait_for_selector('#v-nome:not(.nascosto)')
            pg.fill('#nome-nuovo', 'Matteo Fusaro'); pg.screenshot(path=str(OUT / f'nome-{fmt}-{tema}.png'))
            pg.click('#nome-annulla'); pg.wait_for_selector('#v-home:not(.nascosto)')
            # schede tipo Chrome: apro due sezioni, passo dall'una all'altra, ricarico, chiudo
            pg.click('a.tile-link[href*="apri=Lista"]'); pg.wait_for_selector('iframe[data-scheda]'); pg.wait_for_timeout(2500)
            pg.click('.tab-nuova'); pg.wait_for_selector('#v-home:not(.nascosto)')
            pg.click('a.tile-link[href*="apri=Computi"]'); pg.wait_for_timeout(2500)
            # Commesse e Impianti FV sono fissate di serie; ogni sezione ha la sua scheda: Quadri e cavi (Lista) + Commesse/Computi = 4
            if pg.locator('#schede-in .tab').count() != 4: errori.append(f'{fmt}/{tema}: schede aperte non sono 4')
            if pg.locator('#schede-in .tab.fissa').count() != 2: errori.append(f'{fmt}/{tema}: schede fissate di serie non sono 2')
            pg.screenshot(path=str(OUT / f'schede-{fmt}-{tema}.png'))
            if larghezza(pg) > 0: errori.append(f'{fmt}/{tema} schede: scorrimento laterale')
            pg.reload(); pg.wait_for_selector('iframe[data-scheda]'); pg.wait_for_timeout(1500)
            if pg.locator('#schede-in .tab').count() != 4: errori.append(f'{fmt}/{tema}: schede non ricordate dopo il ricaricamento')
            if pg.locator('.tab-x').count() != 2: errori.append(f'{fmt}/{tema}: le fissate hanno il tasto chiudi')
            pg.locator('.tab-x').first.click(); pg.wait_for_timeout(300); pg.locator('.tab-x').first.click(); pg.wait_for_timeout(300)
            if pg.locator('#schede-in .tab').count() != 2: errori.append(f'{fmt}/{tema}: chiusa la scheda non fissata, non restano le 2 fissate')
            # tolgo e rimetto una fissata (la scelta segue l'utente)
            pg.locator('#schede-in .tab.fissa').nth(1).click(); pg.wait_for_timeout(1500)
            pg.locator('.tab.attiva .tab-pin').click(); pg.wait_for_timeout(300)
            if pg.locator('#schede-in .tab.fissa').count() != 1: errori.append(f'{fmt}/{tema}: la scheda non si toglie dalle fissate')
            pg.reload(); pg.wait_for_selector('iframe[data-scheda]'); pg.wait_for_timeout(1200)
            if pg.locator('#schede-in .tab.fissa').count() != 1: errori.append(f'{fmt}/{tema}: fissate non ricordate')
            pg.locator('.tab.attiva .tab-pin').click(); pg.wait_for_timeout(300)
            pg.screenshot(path=str(OUT / f'fissate-{fmt}-{tema}.png'))
            if pg.locator('#schede-in .tab.fissa').count() != 2: errori.append(f'{fmt}/{tema}: la scheda non si rimette fissata')
            pg.click('#tab-casa'); pg.wait_for_selector('#v-home:not(.nascosto)')
            # la vecchia sezione 'Clienti e proprietari' è stata unita all'archivio unico (tessera 'Clienti e indirizzi')
            if pg.locator('a.tile-link[href="#/s/soggetti"]').count(): errori.append(f'{fmt}/{tema}: tessera soggetti ancora presente')
            # utenti e permessi
            pg.goto(BASE + '#/s/utenti'); pg.wait_for_selector('.utente'); pg.wait_for_timeout(200)
            pg.locator('.perm-dett summary').first.click(); pg.wait_for_timeout(200)
            pg.locator('.utente').nth(1).locator('.perm-dett summary').last.click(); pg.wait_for_timeout(200)
            pg.screenshot(path=str(OUT / f'utenti-{fmt}-{tema}.png'), full_page=True)
            # nuovo utente creato dall'amministratore (senza e-mail)
            pg.fill('#nu-nome', 'Mario Rossi'); pg.locator('#nu-nome').blur()
            if pg.input_value('#nu-utente') != 'mario.rossi': errori.append(f'{fmt}/{tema}: nome utente non proposto dal nome')
            pg.click('#nu-genera')
            if len(pg.input_value('#nu-pw')) < 8: errori.append(f'{fmt}/{tema}: password generata troppo corta')
            pg.click('#nu-form [type=submit]'); pg.wait_for_timeout(500)
            if 'Utente creato' not in pg.inner_text('#nu-msg'): errori.append(f'{fmt}/{tema}: creazione utente non confermata ({pg.inner_text("#nu-msg")})')
            if larghezza(pg) > 0: errori.append(f'{fmt}/{tema} nuovo utente: scorrimento laterale')
            if larghezza(pg) > 0: errori.append(f'{fmt}/{tema} utenti: scorrimento laterale')
            # importa anagrafiche dai moduli PDF compilati
            pg.goto(BASE + '#/s/anagrafiche'); pg.wait_for_selector('#an-file', state='attached')
            pg.set_input_files('#an-file', [str(MODULI / 'prova_privato.pdf'), str(MODULI / 'prova_societa.pdf')])
            try: pg.wait_for_function("document.querySelectorAll('.an-scheda [data-salva]').length===2", timeout=30000)
            except Exception: print('ANAGRAFICHE:', pg.inner_text('#v-sezione')[:800]); raise
            v = pg.evaluate("[...document.querySelectorAll('.an-scheda')].map(s=>({nome:s.querySelector('[id$=-nome]').value, dest:s.querySelector('[id$=-dest]').value, civ:s.querySelector('[id$=-s-civ]').value, prov:s.querySelector('[id$=-s-prov]').value, note:s.querySelector('textarea').value}))")
            soc = next(x for x in v if 'Edil' in x['nome']); pri = next(x for x in v if 'Rossi' in x['nome'])
            if pri['dest'] != 'c1': errori.append(f'{fmt}/{tema}: cliente già presente (stesso codice fiscale) non riconosciuto')
            if pri['civ'] != '12/A' or pri['prov'] != 'RO': errori.append(f'{fmt}/{tema}: civico o provincia letti male {pri}')
            if 'ampliamento' not in pri['note'] or 'civile' not in pri['note']: errori.append(f'{fmt}/{tema}: caselle del modulo non lette {pri["note"]}')
            if soc['dest'] != '' or 'SDI: M5UXCR1' not in soc['note']: errori.append(f'{fmt}/{tema}: modulo società letto male {soc}')
            pg.screenshot(path=str(OUT / f'anagrafiche-{fmt}-{tema}.png'), full_page=True)
            if larghezza(pg) > 0: errori.append(f'{fmt}/{tema} anagrafiche: scorrimento laterale')
            pg.click('#an-salva-tutti'); pg.wait_for_timeout(800)
            db = pg.evaluate("window.__DB.documenti_app.map(r=>({p:r.percorso,id:r.id,d:r.dati}))")
            cli = [r for r in db if r['p'] == 'clienti']; ind = [r for r in db if r['p'] == 'indirizzi']
            c1 = next(r for r in cli if r['id'] == 'c1')['d']; ed = next((r['d'] for r in cli if 'Edil' in r['d'].get('nome', '')), None)
            if c1.get('nome') != 'ROSSI MARIO' or c1.get('tel') != '333 1234567' or 'Dal modulo' not in c1.get('note', ''): errori.append(f'{fmt}/{tema}: aggiornamento del cliente esistente sbagliato {c1}')
            if not ed or ed.get('piva') != '01234560299' or ed.get('pec') != 'edilprova@pec.it' or ed.get('tipoSoggetto') != 'Persona giuridica' or ed.get('sedeComune') != 'Rovigo': errori.append(f'{fmt}/{tema}: nuova società salvata male {ed}')
            if len([r for r in ind if r['d'].get('etichetta') == 'Luogo di intervento']) < 2: errori.append(f'{fmt}/{tema}: luoghi di intervento non salvati come indirizzi')
            pg.evaluate("window.__DB.documenti_app = window.__DB.documenti_app.filter(r=>r.id==='c1'); window.__DB.documenti_app[0].dati={nome:'ROSSI MARIO',cf:'RSSMRA80A01A059X',tel:''}")
            # catalogo Metel: l'amministratore carica il file del gestionale
            pg.goto(BASE + '#/s/catalogo_metel'); pg.wait_for_selector('#mt-file', state='attached')
            pg.set_input_files('#mt-file', str(MODULI / 'metel_prova.TXT')); pg.wait_for_selector('#mt-via')
            if '3' not in pg.inner_text('#mt-stato'): errori.append(f'{fmt}/{tema}: conteggio articoli Metel sbagliato: {pg.inner_text("#mt-stato")}')
            if pg.locator('#mt-marche input').count() != 2: errori.append(f'{fmt}/{tema}: elenco marche sbagliato')
            pg.locator('#mt-marche input[value="FF2"]').uncheck()   # FF2 solo nei file, VIW nel database
            pg.screenshot(path=str(OUT / f'metel-marche-{fmt}-{tema}.png'), full_page=True)
            if larghezza(pg) > 0: errori.append(f'{fmt}/{tema} metel marche: scorrimento laterale')
            pg.click('#mt-via'); pg.wait_for_function("(window.__DB.metel_info||[]).length===1", timeout=15000)
            if len(pg.evaluate("window.__DB.metel")) != 2: errori.append(f'{fmt}/{tema}: nel database dovevano andare solo i 2 articoli VIW')
            if sorted(pg.evaluate("window.__FILE||[]")) != ['FF2.tsv.gz', 'VIW.tsv.gz']: errori.append(f'{fmt}/{tema}: file per marca sbagliati {pg.evaluate("window.__FILE")}')
            if pg.evaluate("window.__DB.metel_info[0].in_db") != ['VIW']: errori.append(f'{fmt}/{tema}: marche nel database non registrate')
            m = pg.evaluate("window.__DB.metel.find(r=>r.codice==='VIW20002')")
            if m['costo'] != '6' or m['listino'] != '6': errori.append(f'{fmt}/{tema}: prezzo per 100 pezzi non riportato al pezzo {m}')
            pg.screenshot(path=str(OUT / f'metel-{fmt}-{tema}.png'), full_page=True)
            if larghezza(pg) > 0: errori.append(f'{fmt}/{tema} metel: scorrimento laterale')
            pg.evaluate("window.__DB.metel=[]; window.__DB.metel_info=[]; window.__FILE=[]")
            # ticket di assistenza: l'amministratore li vede, chiunque li invia
            pg.goto(BASE + '#/s/ticket'); pg.wait_for_selector('.ticket'); pg.wait_for_timeout(200)
            pg.locator('.ticket .perm-dett summary').first.click(); pg.wait_for_timeout(150)
            pg.screenshot(path=str(OUT / f'ticket-{fmt}-{tema}.png'), full_page=True)
            if larghezza(pg) > 0: errori.append(f'{fmt}/{tema} ticket: scorrimento laterale')
            pg.click('#btn-menu'); pg.wait_for_timeout(150)
            if not pg.locator('#m-ticket-n').is_visible(): errori.append(f'{fmt}/{tema}: numero ticket aperti non mostrato nel menu')
            pg.click('#m-aiuto'); pg.wait_for_selector('#fz-aiuto')
            pg.fill('#fa-o', 'Prova'); pg.fill('#fa-d', 'Descrizione di prova'); pg.screenshot(path=str(OUT / f'aiuto-{fmt}-{tema}.png'))
            pg.click('#fz-aiuto .fa-pri'); pg.wait_for_timeout(400)
            if 'inviato' not in pg.inner_text('#fz-aiuto .fa-msg'): errori.append(f'{fmt}/{tema}: ticket non inviato')
            pg.click('#fz-aiuto .fa-no'); pg.wait_for_timeout(100)
            pg.click('#btn-menu'); pg.click('#m-esci'); pg.wait_for_selector('#v-accesso:not(.nascosto)')
            # l'esterno aveva fissato Commesse, poi l'accesso è stato tolto: la scheda resta, bloccata, con un avviso
            pg.evaluate("localStorage.setItem('fusaro-prefs-u3', JSON.stringify({fissate:[{codice:'app:commesse',titolo:'Commesse',icona:'folders',url:'app/commesse/'},{codice:'app:fv',titolo:'Impianti FV',icona:'solar-panel',url:'app/fv/'}]}))")
            pg.fill('#acc-email', 'esterno@studio.it'); pg.fill('#acc-pw', 'password123'); pg.click('#acc-invia')
            pg.wait_for_selector('#v-home:not(.nascosto)'); pg.wait_for_timeout(400)
            if pg.locator('#schede-in .tab.bloccata').count() != 1: errori.append(f'{fmt}/{tema}: scheda fissata senza accesso non bloccata')
            pg.locator('#schede-in .tab.bloccata').click(); pg.wait_for_timeout(300)
            if not pg.locator('.scheda-bloccata:not(.nascosto)').is_visible(): errori.append(f'{fmt}/{tema}: manca l\'avviso della scheda bloccata')
            if pg.locator('iframe[src*="commesse"]').count(): errori.append(f'{fmt}/{tema}: la scheda bloccata carica l\'app')
            pg.screenshot(path=str(OUT / f'bloccata-{fmt}-{tema}.png'))
            pg.click('#tab-casa'); pg.wait_for_selector('#v-home:not(.nascosto)')
            n = pg.locator('.tile').count()
            if n != 8: errori.append(f'{fmt}/{tema}: esterno vede {n} tessere invece di 8')
            pg.screenshot(path=str(OUT / f'home-esterno-{fmt}-{tema}.png'), full_page=True)
            ctx.close()
    br.close()
srv.shutdown()
print('\n'.join(errori) if errori else 'NESSUN ERRORE')
