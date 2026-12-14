import sys, re, pathlib
sys.argv=['x', sys.argv[1] if len(sys.argv)>1 else '.', sys.argv[2] if len(sys.argv)>2 else '/tmp/imp']
src=open('tests/prova_testata.py').read()
pre=src[:src.index("errori, esiti = [], []")]
exec(pre)
OUT.mkdir(exist_ok=True)
with sync_playwright() as p:
    br=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    for tema,(w,h) in [('light',(1280,820)),('dark',(390,844))]:
        ctx=br.new_context(viewport={'width':w,'height':h},color_scheme=tema)
        ctx.route('**/shared/config.js', lambda r: r.fulfill(body="window.FZ_CONFIG={supabaseUrl:'https://f.supabase.co',supabaseAnonKey:'x'};", content_type='application/javascript'))
        ctx.route('**/@supabase/supabase-js@2/**', finto)
        ctx.add_init_script("localStorage.setItem('fusaro-mock-sess', JSON.stringify({user:{id:'u1'}})); localStorage.setItem('fusaro-identita', JSON.stringify({id:'admin',uid:'u1',nome:'Matteo',ruolo:'admin'})); window.__MOCK_LIVELLO='modifica';")
        pg=ctx.new_page(); err=[]; pg.on('pageerror',lambda e: err.append(str(e)))
        pg.goto('http://127.0.0.1:8786/'); pg.wait_for_selector('a[data-pagina]')
        pg.locator('a[data-pagina]',has_text='Elenco tasti').first.click(); pg.wait_for_timeout(4000)
        f=pg.frames[-1]
        f.evaluate("""async()=>{ const items=Array.from({length:60},(_,i)=>({id:'p'+i,name:'Casa '+i,dati:'x'.repeat(10)}));
          const s=JSON.stringify({version:1,projects:items}); await new Blob([s]).text();
          const db=await window.claude.use('db'); window.__fine=false;
          (async()=>{ for(const it of items){ await db.collection('projects').doc(it.id).set(it); await new Promise(r=>setTimeout(r,60)); } window.__fine=true; })(); }""")
        pg.wait_for_timeout(1800)
        pg.screenshot(path=f''+str(OUT)+'/{tema}-{w}-durante.png')
        vis=pg.evaluate("!!document.getElementById('importa') && !document.getElementById('importa').hidden")
        # tocco per sbaglio sulla scheda casa: non deve cambiare scheda
        pg.mouse.click(20,20); pg.wait_for_timeout(200)
        att=pg.evaluate("document.body.classList.contains('in-scheda')")
        pg.wait_for_function("document.querySelector('#importa-t') && document.querySelector('#importa-t').textContent.startsWith('Importazione completata')", timeout=30000)
        pg.screenshot(path=f''+str(OUT)+'/{tema}-{w}-fine.png')
        print(tema,w,'barra visibile',vis,'ancora nella scheda dopo il tocco',att,'testo',pg.inner_text('.importa-n'),'errori',err)
        ctx.close()
