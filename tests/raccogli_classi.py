# Uso: python3 tests/raccogli_classi.py <app> … (dalla cartella del sito; serve tests/prova_archivio_comune.py). Scrive /home/claude/lav/classi.json: copia ogni elenco in strumenti/classi_<app>.json
# Raccoglie le classi usate davvero dalle app (anche quelle composte dal codice) aprendo tutte le sezioni
import json,re,sys
src=open('/home/claude/fusaros.app/tests/prova_archivio_comune.py').read().split("err, esiti")[0]
src=src.replace("8791","8809").replace("sys.argv[1]","'/home/claude/fusaros.app'").replace("sys.argv[2]","'/home/claude/lav/arch'")
exec(src)
cat=json.loads(re.search(r'CATALOGO = (\[.*\]);',open('/home/claude/fusaros.app/shared/catalogo.js').read(),re.S).group(1))
SONDA="""window.__cls=new Set(); const prendi=()=>{document.querySelectorAll('[class]').forEach(e=>{const c=e.getAttribute('class'); if(c) c.split(/\\s+/).forEach(x=>x&&window.__cls.add(x));});};
new MutationObserver(prendi).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['class']}); setInterval(prendi,300);"""
out={}
with sync_playwright() as p:
    br=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    for app in sys.argv[1:]:
        cls=set()
        pag=[z['pagina'] for z in cat if (z.get('pagina') or '').startswith(f'app/{app}/')]+[f'app/{app}/?apri=Impostazioni', f'app/{app}/']
        for tema in ['light','dark','mid']:
          for w in [1280,390]:
            ctx=br.new_context(viewport={'width':w,'height':850})
            ctx.route('**/shared/config.js', lambda r: r.fulfill(body=CONFIG, content_type='application/javascript'))
            ctx.route('**/@supabase/supabase-js@2/**', lambda r: r.fulfill(body=F, content_type='application/javascript'))
            look=json.dumps({'tema':tema,'palette':'classica','glass':True,'tone':'grigio'})
            ctx.add_init_script("if(!sessionStorage.getItem('s')){localStorage.setItem('fusaro-mockdb',"+json.dumps(json.dumps(SEME))+");sessionStorage.setItem('s','1')}localStorage.setItem('fusaro-identita', JSON.stringify({id:'admin',uid:'u1',nome:'Matteo',ruolo:'admin'}));localStorage.setItem('fusaro-look',"+json.dumps(look)+"); window.__MOCK_LIVELLO='modifica';"+SONDA)
            pg=ctx.new_page()
            for u in pag:
                pg.goto('http://127.0.0.1:8809/'+u); pg.wait_for_timeout(2500)
                # apro i primi pulsanti/elementi della pagina per far comparire finestre e menu
                for i in range(6):
                    try:
                        b=pg.locator('main button:visible, .pp button:visible').nth(i)
                        t=(b.inner_text(timeout=500) or '').lower()
                        if any(k in t for k in ['elimina','cancella','svuota','esci','ripristina']): continue
                        b.click(timeout=800); pg.wait_for_timeout(350); pg.keyboard.press('Escape'); pg.wait_for_timeout(150)
                    except Exception: pass
                cls |= set(pg.evaluate("[...window.__cls]"))
            ctx.close()
        out[app]=sorted(cls); print(app, len(cls))
json.dump(out,open('/home/claude/lav/classi.json','w'))
