"""Archivio comune: Commesse e Archivio FV vedono gli stessi clienti, indirizzi e lavori.
Uso: python3 tests/prova_archivio_comune.py <cartella sito> <cartella screenshot>"""
import sys, threading, http.server, pathlib, json
from playwright.sync_api import sync_playwright
SITO, OUT = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]); OUT.mkdir(parents=True, exist_ok=True)
class H(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        path = path.split('?')[0]; return str(SITO / path.lstrip('/') / ('index.html' if path.endswith('/') else ''))
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8791), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
F = (SITO / 'tests/supabase_finto.js').read_text()
CONFIG = "window.FZ_CONFIG={supabaseUrl:'https://f.supabase.co',supabaseAnonKey:'x'};"
R = lambda perc, id, d: {'app': 'archivio', 'percorso': perc, 'id': id, 'dati': d}
DOC = [
    R('clienti', 'c1', {'nome': 'ROSSI IMPIANTI SRL', 'piva': '01234567890', 'cf': '01234567890', 'via': 'Via Roma', 'civ': '1', 'cap': '45011', 'comune': 'Adria', 'prov': 'RO', 'tel': '', 'email': ''}),
    R('clienti', 'c2', {'nome': 'Mario Bianchi', 'via': 'Via Po', 'civ': '3', 'cap': '45030', 'comune': 'Crespino', 'prov': 'RO'}),
    R('clienti', 'f1', {'tipoSoggetto': 'Pubblica amministrazione', 'ragSoc': 'COMUNE DI PROVA', 'cf': '80000000000', 'piva': '00000000001', 'sedeVia': 'Piazza Grande', 'sedeCivico': '1', 'sedeCap': '30014', 'sedeComune': 'Prova', 'sedeProv': 'VE', 'nome': 'COMUNE DI PROVA', 'via': 'Piazza Grande', 'civ': '1', 'cap': '30014', 'comune': 'Prova', 'prov': 'VE', 'paTipo': 'Comune'}),
    R('clienti', 'f2', {'tipoSoggetto': 'Persona fisica', 'nomePers': 'ALBERTO', 'cognome': 'VERDI', 'nome': 'ALBERTO VERDI'}),
    R('indirizzi', 'f1_0', {'clienteId': 'f1', 'ord': 0, 'etichetta': 'SCUOLA', 'via': 'Via Marconi', 'civ': '65', 'cap': '30014', 'comune': 'Prova', 'prov': 'VE', 'pod': 'IT001E00000001'}),
    R('impresa', 'impresa', {'rag': 'FUSARO IMPIANTI SRL', 'piva': '01415100294', 'via': 'Via Mons. Pozzato', 'civ': '8/G', 'cap': '45011', 'comune': 'Adria', 'prov': 'RO', 'resp': 'Davide Fusaro', 'rt': 'Davide Fusaro', 'mail': 'info@fusaroimpianti.it', 'tel': '0426 900975', 'logos': [{'id': 'x', 'd': 'data:image/png;base64,AA'}]}),
    {'app': 'commesse', 'percorso': 'team', 'id': 'settings', 'dati': {'tema': 'auto'}},
    R('lavori', '790', {'job': '790', 'descr': 'SCUOLA', 'clienteId': 'f1', 'pratiche': 'Sì – gestiamo noi le pratiche'}),
]
SEME = {'profili': [{'id': 'u1', 'email': 'matteo@fusaroimpianti.it', 'nome': 'Matteo Fusaro', 'ruolo': 'admin', 'disattivato': False, 'preferenze': {}}], 'documenti_app': DOC, 'file': {}}
err, esiti = [], []
def ok(cond, msg): esiti.append(('OK ' if cond else 'NO ') + msg)

with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = br.new_context(viewport={'width': 1280, 'height': 900})
    ctx.route('**/shared/config.js', lambda r: r.fulfill(body=CONFIG, content_type='application/javascript'))
    ctx.route('**/@supabase/supabase-js@2/**', lambda r: r.fulfill(body=F, content_type='application/javascript'))
    ctx.add_init_script("if(!sessionStorage.getItem('seme')){localStorage.setItem('fusaro-mockdb'," + json.dumps(json.dumps(SEME)) + ");sessionStorage.setItem('seme','1');}"
                        "localStorage.setItem('fusaro-identita', JSON.stringify({id:'admin',uid:'u1',nome:'Matteo Fusaro',ruolo:'admin'})); window.__MOCK_LIVELLO='modifica';")
    pg = ctx.new_page(); pg.on('pageerror', lambda e: err.append(str(e)[:200]))
    B = 'http://127.0.0.1:8791/'
    leggi = lambda app, perc: pg.evaluate(f"(async()=>{{const db=await window.claude.use('db');const s=await db.collection({json.dumps(perc)}).get();return s.docs.map(d=>[d.id,d.data()]);}})()")

    # FV vede tutti i clienti, con i suoi nomi di campo
    pg.goto(B + 'app/fv/?apri=Clienti'); pg.wait_for_timeout(5000)
    cli = dict(leggi('fv', 'clienti'))
    ok(set(cli) == {'c1', 'c2', 'f1', 'f2'}, f'FV vede 4 clienti: {sorted(cli)}')
    ok(cli['c1'].get('ragSoc') == 'ROSSI IMPIANTI SRL' and cli['c1'].get('tipoSoggetto') == 'Persona giuridica', 'cliente di Commesse in FV: ragione sociale e tipo')
    ok(cli['c2'].get('nomePers') == 'Mario' and cli['c2'].get('cognome') == 'Bianchi', 'persona fisica divisa in nome e cognome')
    ok(cli['c1'].get('sedeVia') == 'Via Roma', 'sede ricavata dall\'indirizzo di Commesse')
    ok(len(cli['f1']['indirizzi']) == 1 and cli['f1']['indirizzi'][0].get('indirizzo') == 'Via Marconi' and cli['f1']['indirizzi'][0].get('pod'), 'indirizzi di FV dall\'archivio comune')
    testo = pg.inner_text('body')
    ok(all(n in testo for n in ['ROSSI IMPIANTI SRL', 'COMUNE DI PROVA', 'VERDI']), 'elenco clienti di FV a schermo')
    pg.screenshot(path=str(OUT / 'fv-clienti.png'))
    az = dict(leggi('fv', 'config')).get('azienda') or {}
    ok(az.get('ragSoc') == 'FUSARO IMPIANTI SRL' and az.get('lrNome') == 'Davide' and az.get('lrCognome') == 'Fusaro' and az.get('sedeComune') == 'Adria', f"FV vede i dati dell'impresa di Commesse: {az.get('ragSoc')}")
    pg.evaluate("(async()=>{const db=await window.claude.use('db');const r=db.collection('config').doc('azienda');const s=(await r.get()).data();s.tel='0426 111';s.pec='fusaro@pec.it';await r.set(s);await db.collection('config').doc('pdf').set({profile:'x'});})()")
    pg.wait_for_timeout(600)
    # FV che ricrea da solo la scheda di un cantiere già esistente non deve cancellarne i dati
    pg.evaluate("(async()=>{const db=await window.claude.use('db');await db.collection('lavori').doc('job_790').set({job:'790',descr:'',creato:new Date().toISOString(),clienteId:'f1'});})()")
    pg.wait_for_timeout(500)
    l790 = [d for d in pg.evaluate("JSON.parse(localStorage.getItem('fusaro-mockdb')).documenti_app") if d['app'] == 'archivio' and d['percorso'] == 'lavori' and d['id'] == '790'][0]['dati']
    ok(l790.get('descr') == 'SCUOLA' and l790.get('pratiche'), f"cantiere ricreato da FV: descrizione conservata ({l790.get('descr')!r})")
    lav = dict(leggi('fv', 'lavori'))
    ok('job_790' in lav, f'FV vede il lavoro come job_790: {list(lav)}')
    # FV aggiunge un indirizzo e cambia la sede
    pg.evaluate("""(async()=>{const db=await window.claude.use('db');const r=db.collection('clienti').doc('f1');const s=(await r.get()).data();
      s.indirizzi.push({etichetta:'PALESTRA',indirizzo:'Via Nuova',civico:'2',comune:'Prova',pod:'IT001E00000002'}); s.sedeVia='Piazza Grande Nuova'; await r.set(s);
      await db.collection('lavori').doc('job_801').set({job:'801',descr:'NUOVO CANTIERE',clienteId:'c2'});})()""")
    pg.wait_for_timeout(800)
    mock = pg.evaluate("JSON.parse(localStorage.getItem('fusaro-mockdb')).documenti_app")
    ind = [d for d in mock if d['app'] == 'archivio' and d['percorso'] == 'indirizzi']
    ok(len(ind) == 2 and any(d['dati'].get('via') == 'Via Nuova' and d['dati'].get('clienteId') == 'f1' for d in ind), f'nuovo indirizzo nell\'archivio comune ({len(ind)})')
    ok(any(d['id'] == 'f1_0' for d in ind), 'l\'indirizzo esistente mantiene il suo codice')
    c = [d for d in mock if d['app'] == 'archivio' and d['id'] == 'f1'][0]['dati']
    ok(c.get('via') == 'Piazza Grande Nuova' and 'indirizzi' not in c, 'sede aggiornata anche nel campo di Commesse, nessuna copia degli indirizzi nel cliente')
    ok(any(d['app'] == 'archivio' and d['percorso'] == 'lavori' and d['id'] == '801' for d in mock), 'lavoro nuovo salvato come 801')

    # Commesse vede gli stessi dati
    pg.goto(B + 'app/commesse/?apri=Clienti e indirizzi'); pg.wait_for_timeout(5000)
    cc = dict(leggi('commesse', 'team/archivio/clienti'))
    ok(set(cc) == {'c1', 'c2', 'f1', 'f2'}, f'Commesse vede 4 clienti: {sorted(cc)}')
    ok(cc['f2'].get('nome') == 'ALBERTO VERDI', 'cliente di FV in Commesse con nome unico')
    team = dict(leggi('commesse', 'team'))
    ok(team.get('impresa', {}).get('tel') == '0426 111' and team['impresa'].get('logos') and 'settings' in team, "Commesse vede il telefono cambiato in FV, logo e impostazioni restano")
    mock = pg.evaluate("JSON.parse(localStorage.getItem('fusaro-mockdb')).documenti_app")
    ok(any(d['app'] == 'fv' and d['percorso'] == 'config' and d['id'] == 'pdf' for d in mock) and not any(d['app'] == 'fv' and d['id'] == 'azienda' for d in mock), "le altre impostazioni di FV restano sue, l'azienda va nell'archivio comune")
    ci = dict(leggi('commesse', 'team/archivio/indirizzi'))
    ok(len(ci) == 2 and all(v.get('clienteId') == 'f1' for v in ci.values()), 'Commesse vede gli indirizzi inseriti da FV')
    cl = dict(leggi('commesse', 'team/archivio/lavori'))
    ok({'790', '801'} <= set(cl), f'Commesse vede i lavori: {sorted(cl)}')
    testo = pg.inner_text('body')
    ok(all(n in testo for n in ['ROSSI IMPIANTI SRL', 'COMUNE DI PROVA', 'ALBERTO VERDI']), 'elenco clienti di Commesse a schermo')
    pg.screenshot(path=str(OUT / 'commesse-clienti.png'))
    # Commesse rinomina un cliente e aggiunge il telefono: FV deve vederlo, senza perdere i campi di FV
    pg.evaluate("""(async()=>{const db=await window.claude.use('db');const r=db.collection('team/archivio/clienti').doc('f1');const s=(await r.get()).data();
      s.nome='COMUNE DI PROVA (VE)'; s.tel='0426 1'; await r.set(s);})()""")
    pg.wait_for_timeout(800)
    mock = pg.evaluate("JSON.parse(localStorage.getItem('fusaro-mockdb')).documenti_app")
    c = [d for d in mock if d['app'] == 'archivio' and d['id'] == 'f1'][0]['dati']
    ok(c.get('ragSoc') == 'COMUNE DI PROVA (VE)' and c.get('paTipo') == 'Comune' and c.get('tel') == '0426 1', 'nome cambiato in Commesse arriva in FV, i campi di FV restano')

    pg.goto(B + 'app/commesse/?apri=Lavori'); pg.wait_for_timeout(5000)
    tl = pg.inner_text('body')
    ok('790' in tl and 'SCUOLA' in tl and '801' in tl, 'Commesse mostra le cartelle dei lavori creati in FV')
    pg.locator('text=790').first.click(); pg.wait_for_timeout(800)
    ok('Nuova' in pg.inner_text('body') or 'DiCo' in pg.inner_text('body'), 'cartella di un lavoro senza documenti si apre')
    pg.screenshot(path=str(OUT / 'commesse-lavori.png'))
    pg.goto(B + 'app/fv/?apri=Clienti'); pg.wait_for_timeout(5000)
    ok('COMUNE DI PROVA (VE)' in pg.inner_text('body'), 'FV mostra il nome cambiato da Commesse')
    br.close()
srv.shutdown()
print('\n'.join(esiti)); print('errori JS:', err or 'nessuno')
