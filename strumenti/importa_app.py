"""Copia un artefatto nel sito senza modificarne il codice: aggiunge solo, in cima alla <head>,
le tre righe che lo collegano al login unico e all'archivio centrale (shared/ponte.js).

Uso:  python3 strumenti/importa_app.py <codice app> <file html scaricato dall'artefatto>
Es.:  python3 strumenti/importa_app.py cavi ~/Scaricati/gestione-cavi.html

Va rilanciato ogni volta che l'app viene aggiornata nell'artefatto originale."""
import sys, re, hashlib, pathlib, datetime

APP = {   # raccolta utenti e chiave di sessione che ogni app usava negli artefatti
    'commesse':    dict(utenti='team/auth/users', sessione='dico-sessione'),
    'fv':          dict(utenti='utenti',          sessione='archivio-fv-sessione'),
    'cavi':        dict(utenti='utenti',          sessione='pp.sessione'),
    'pulsantiere': dict(utenti='utenti',          sessione='pp.sessione'),
    'luci':        dict(utenti='users',           sessione='fusaro.progettazione.luci.session'),
}
# Piccole aggiunte all'interfaccia (mai a formule e calcoli): le palette Ottanio e Sabbia di
# Gestione documenti commesse, così l'aspetto è lo stesso in tutte le app.
PAL_OLD = ['{id:"grafite",n:"Grafite",l:"#3f4a55",d:"#aab6c2"}]', '{"id":"grafite","n":"Grafite","l":"#3f4a55","d":"#aab6c2"}]']
PAL_NEW = ['{id:"grafite",n:"Grafite",l:"#3f4a55",d:"#aab6c2"},{id:"ottanio",n:"Ottanio",l:"#1d6c70",d:"#6cc6c9"},{id:"sabbia",n:"Sabbia",l:"#7a5a1e",d:"#e0b866"}]',
           '{"id":"grafite","n":"Grafite","l":"#3f4a55","d":"#aab6c2"},{"id":"ottanio","n":"Ottanio","l":"#1d6c70","d":"#6cc6c9"},{"id":"sabbia","n":"Sabbia","l":"#7a5a1e","d":"#e0b866"}]']
def ritocchi(codice, html):
    if codice == 'commesse':
        # Lavori comuni a tutte le app: le cartelle dei lavori si formano anche dai lavori dell'archivio
        # comune (per esempio i cantieri di Archivio FV), non solo dai documenti di Commesse.
        o = "(vis('manut')?S.data.manutenzioni:[]).forEach(p=>{ const f=get(planJob(p)); f.piani.push(p); f.t=Math.max(f.t,p.updatedAt||0); });\n  for(const f of F.values()){"
        if html.count(o) != 1: sys.exit('commesse: cartelle dei lavori non trovate')
        html = html.replace(o, o.replace("\n  for(const f of F.values()){", " (vis('lavori')?(S.data.lavori||[]):[]).forEach(r=>{ const k=jobKey(r.job); if(k) get(k); });\n  for(const f of F.values()){"))
        o2 = "const all=jobFolders().filter(f=>f.dico.length+f.quadri.length+f.piani.length+f.man.length+f.cab.length);"
        if html.count(o2) != 1: sys.exit('commesse: elenco dei lavori non trovato')
        # un lavoro può avere solo un computo o solo calcoli: la cartella si vede anche così
        html = html.replace(o2, "const all=jobFolders().filter(f=>f.dico.length+f.quadri.length+f.piani.length+f.man.length+f.cab.length+f.com.length||f.rec);")
        fatti = ['cartelle dei lavori anche dai lavori comuni e dai soli computi']
        # Catalogo Metel: nel portale sta nel database e la ricerca la fa il server (window.fzMetel dal ponte);
        # senza ponte (artefatto) resta tutto come prima
        sost = [
            ("async function catManifest(){ if(CAT.man) return CAT.man; if(!BASE) return null;",
             "async function catManifest(){ if(CAT.man) return CAT.man; if(window.fzMetel){ CAT.man=await window.fzMetel.manifest(); return CAT.man; } if(!BASE) return null;"),
            ("async function catSearch(words,sigs,limit,onProg){ ",
             "async function catSearch(words,sigs,limit,onProg){ if(window.fzMetel) return window.fzMetel.cerca(words,sigs,limit); "),
            ("const recs=new Map();\n  for(let i=0;i<m.shards.length;i++){",
             "const recs=new Map();\n  if(window.fzMetel){ for(const ln of await window.fzMetel.perCodici(items.map(x=>String(x.cod).trim()))){ const k=Core.clean(ln.split('\\t',2)[1]||''); if(want.has(k)) recs.set(k,catRec(ln)); } } else\n  for(let i=0;i<m.shards.length;i++){"),
            ("'Scrivi cosa cerchi: la prima ricerca scarica i blocchi dei fornitori scelti (qualche MB), le successive sono immediate.'",
             "(window.fzMetel?'Scrivi cosa cerchi e premi Cerca: la ricerca si fa sul server.':'Scrivi cosa cerchi: la prima ricerca scarica i blocchi dei fornitori scelti (qualche MB), le successive sono immediate.')"),
            ("toast('Il catalogo Metel non è disponibile in questa modalità')",
             "toast(window.fzMetel?'Catalogo Metel non ancora caricato: l\\'amministratore lo carica da Archivi › Catalogo Metel':'Il catalogo Metel non è disponibile in questa modalità')"),
        ]
        for o, n in sost:
            if html.count(o) != 1: sys.exit('commesse: punto del catalogo Metel non trovato: ' + o[:60])
            html = html.replace(o, n)
        fatti.append('catalogo Metel dal database')
        # Ricalcolo rapido delle analisi interne dai prezzi Metel (codice in strumenti/ricalcola_int.js)
        o = '/* prezzo manuale di un articolo: avviso se il salto è forte'
        if html.count(o) != 1: sys.exit('commesse: punto per il ricalcolo delle analisi interne non trovato')
        codice_ric = (pathlib.Path(__file__).resolve().parent / 'ricalcola_int.js').read_text(encoding='utf-8')
        html = html.replace(o, codice_ric + o)
        o = 'Importa estratto linea… <input type="file" id="lsline" accept=".xls,.xlsx,.xlsm,.csv" hidden></label>`'
        if html.count(o) != 1: sys.exit('commesse: pulsanti delle analisi interne non trovati')
        html = html.replace(o, o[:-1] + '<button class="btn sm" data-lsric="1" title="Aggiorna i prezzi dei materiali delle analisi interne (della categoria aperta, o tutte) dai prezzi Metel; la manodopera non cambia">${svgI(\'RefreshCw\',14)} Ricalcola da Metel</button>`')
        fatti.append('ricalcolo delle analisi interne da Metel')
        # Voci e preziario del computo dal listino (codice in strumenti/voce_listino.js)
        o = '/* prezzo manuale di un articolo: avviso se il salto è forte'
        html = html.replace(o, (pathlib.Path(__file__).resolve().parent / 'voce_listino.js').read_text(encoding='utf-8') + o)
        o = '<button class="btn" data-coa="pzfrom" title="Crea una riga di preziario per ogni descrizione diversa del computo e collega le voci uguali">Crea dalle voci del computo</button>'
        if html.count(o) != 1: sys.exit('commesse: pulsanti del preziario non trovati')
        html = html.replace(o, o + '<button class="btn" data-pzagg="1" title="Aggiunge le voci con codice del listino (analisi interne) e aggiorna i prezzi a quelli attuali del listino">${svgI(\'RefreshCw\',14)} Aggiorna dai listini</button>')
        fatti.append('voci con codice di analisi interna e preziario aggiornabile dal listino')
        # Materiali Metel da Excel (distinta con sigla, codice, quantità) nel computo o nell'analisi di una voce
        o = '/* prezzo manuale di un articolo: avviso se il salto è forte'
        html = html.replace(o, (pathlib.Path(__file__).resolve().parent / 'metel_excel.js').read_text(encoding='utf-8') + o)
        o = 'Aggiungi da computo di terzi… <input type="file" id="cofile3b" accept=".xls,.xlsx,.xlsm,.csv,.pdf" hidden></label>'
        if html.count(o) != 1: sys.exit('commesse: pulsante computo di terzi non trovato')
        html = html.replace(o, o + '<label class="btn" title="Distinta materiali in Excel con sigla, codice Metel e quantità (es. un quadro): crea le voci con l’analisi e i prezzi netti Metel">${svgI(\'FileDown\',14)} Materiali Metel da Excel… <input type="file" id="cometx" accept=".xlsx,.xlsm,.xls,.csv" hidden></label>')
        o = '<button class="btn primary" data-coa="anclose">Fatto</button></header><div class="anbody">'
        if html.count(o) != 1: sys.exit('commesse: intestazione analisi non trovata')
        html = html.replace(o, '${ro?\'\':`<label class="btn sm mxan" title="Aggiunge ai componenti gli articoli di una distinta Excel (sigla, codice Metel, quantità) con i prezzi netti Metel">${svgI(\'FileDown\',14)} Importa Excel Metel<input type="file" data-cometv="${h(f.v.id)}" accept=".xlsx,.xlsm,.xls,.csv" hidden></label>`}' + o)
        fatti.append('materiali Metel da Excel nel computo')
        # prezzo della voce sempre modificabile e bloccabile (v.pb): vale il prezzo scritto, anche nei totali e negli Excel
        def sost(o, n, quante=1):
            nonlocal html
            if html.count(o) != quante: sys.exit('commesse (prezzo bloccabile): non trovato ' + o[:60])
            html = html.replace(o, n)
        sost("const p = an ? an.prezzo : (pn(v.prezzo) || 0);", "const p = v.pb && pn(v.prezzo) != null ? pn(v.prezzo) : an ? an.prezzo : (pn(v.prezzo) || 0);")
        sost("if (an || cl) { T = (an || cl).prezzo; F('T', m, RO, T); }", "if (v.pb) { T = res.p || 0; P('T', m, T); } else if (an || cl) { T = (an || cl).prezzo; F('T', m, RO, T); }")
        sost("if (an || cl) { Tv = (an || cl).prezzo; fx(ws,", "if (v.pb) { Tv = res.p || 0; val(ws, 'T' + m, Tv); } else if (an || cl) { Tv = (an || cl).prezzo; fx(ws,")
        sost("cm.F('K' + r, `ROUND(E${r}*J${r},2)`, z2); cmRow[v.id] = r;", "if (v.pb && res) cm.S('J' + r, res.p, z2); cm.F('K' + r, `ROUND(E${r}*J${r},2)`, z2); cmRow[v.id] = r;")
        sost("for(const v of k.voci){ if(!v.pz) continue; const p=(c.pz||[]).find(x=>x.id===v.pz);", "for(const v of k.voci){ if(!v.pz||v.pb) continue; const p=(c.pz||[]).find(x=>x.id===v.pz);")
        i = html.index("${Computi.anOn(v)?`<b class=\"con\" style=\"width:92px;text-align:right\" data-vp=")
        j = html.index("<b class=\"con\" style=\"min-width:96px;text-align:right\" data-vi=", i)
        html = html[:i] + "${coPrezzoHtml(v,ro)}" + html[j:]
        fatti.append('prezzo della voce modificabile e bloccabile')
        # mentre si scrive in un campo, il ridisegno (backup automatico, sessioni, dati) aspetta l'uscita dal campo
        sost("rq=requestAnimationFrame(()=>{rq=0; if(!document.querySelector('.scrim')", "rq=requestAnimationFrame(()=>{rq=0; if(window.fzScrivendo&&window.fzScrivendo()){ window.fzDopo(scheduleRender); return; } if(!document.querySelector('.scrim')")
        fatti.append('niente ridisegni mentre si scrive')
        # Tracciato PriMus (PDF): riconoscimento più robusto, usato anche per il listino, controllo dei numeri d'ordine
        sost("const isPrimus=(P)=>{ const t=P.slice(0,4).flat().map(i=>i.s).join(' '); return /DESIGNAZIONE DEI LAVORI/i.test(t)&&/Num\\.?\\s*Ord/i.test(t)&&P.flat().some(i=>/^\\s*SOMMANO\\b/i.test(i.s)); };",
             "const isPrimus=(P)=>{ const t=P.slice(0,6).flat().map(i=>i.s).join('').replace(/\\s+/g,''); return /DESIGNAZIONEDEILAVORI/i.test(t)&&/Num\\.?Ord/i.test(t)&&P.flat().some(i=>/^\\s*SOMMANO/i.test(i.s)); };\n"
             "/* voci PriMus -> righe per l'importazione generica (listino): N., Codice, Descrizione, U.M., Quantità, Prezzo, Importo */\n"
             "function primusRows(r){ const rows=[['N.','Codice','Descrizione','U.M.','Quantità','Prezzo','Importo']]; const pn2=(s)=>{ const v=parseFloat(String(s==null?'':s).replace(/\\./g,'').replace(',','.')); return isNaN(v)?'':v; }; let n=0;\n"
             "  for(const c of r.capitoli){ rows.push(['','',c.titolo||'Capitolo','','','','']); for(const v of c.voci){ n++; let q=pn2(v.q); if(q===''&&v.misure&&v.misure.length){ q=v.misure.reduce((a,m)=>{ const p=[m.n,m.l,m.w,m.h].filter(x=>x!=='').map(x=>pn2(x)); return a+(p.length?p.reduce((x,y)=>x*y,1):0); },0); } const pr=pn2(v.prezzo); rows.push([n,v.cod||'',v.desc||'',v.um||'',q,pr,(q!==''&&pr!=='')?Math.round(q*pr*100)/100:'']); } } return rows; }")
        sost("let wb; try{ let xb; if(/\\.pdf$/i.test(file.name)||file.type==='application/pdf'){ toast('Leggo il PDF…',2000); const rows=await pdfToRows(file);",
             "let wb; try{ let xb; if(/\\.pdf$/i.test(file.name)||file.type==='application/pdf'){ toast('Leggo il PDF…',2000); let rows=null; try{ const P2=await pdfPages(file); if(isPrimus(P2)){ const r2=primusParse(P2); if(r2&&r2.capitoli.length) rows=primusRows(r2); } }catch(e){ console.error('PriMus listino',e); }\n"
             "    if(!rows&&window.__pdfSomm&&target!=='listino'){ toast('Il PDF è un computo (ha i «SOMMANO») ma non riesco a leggerlo con certezza: non ho importato nulla per non creare righe sbagliate.',8000); return; }\n"
             "    if(!rows) rows=await pdfToRows(file);")
        sost("const P=await pdfPages(file); if(isPrimus(P)){ const r=primusParse(P); if(r&&r.capitoli.length){ await primusDone(file,target,r); return; } } else if(isCapitolato(P))",
             "const P=await pdfPages(file); window.__pdfSomm=P.flat().some(i=>/^\\s*SOMMANO/i.test(i.s)); if(target!=='listino'&&isPrimus(P)){ const r=primusParse(P); if(r&&r.capitoli.length){ await primusDone(file,target,r); return; } } else if(target!=='listino'&&isCapitolato(P))")
        # numeri d'ordine letti: tutti da 1 al massimo, altrimenti si dice quali mancano
        sost("nv:items.length,diff,priced,open:items.filter(v=>!v.closed).length}; }",
             "nv:items.length,diff,priced,open:items.filter(v=>!v.closed).length,ord:(()=>{ const o=items.map(v=>v.n); const mx=o.length?Math.max(...o):0; const miss=[]; for(let i=1;i<=mx;i++) if(!o.includes(i)) miss.push(i); return {max:mx,miss}; })()}; }")
        sost("'Le quantità coincidono con i “SOMMANO” del PDF.'} ${r.priced?",
             "'Le quantità coincidono con i “SOMMANO” del PDF.'} ${r.ord?(r.ord.miss.length?`<span style=\"color:var(--danger,#B3261E)\"><b>Mancano i numeri d’ordine ${r.ord.miss.join(', ')}</b> (voci non lette).</span>`:`Numeri d’ordine completi: ${nv} voci su ${r.ord.max}.`):''} ${r.open?`<span style=\"color:var(--danger,#B3261E)\">${r.open} voci senza «SOMMANO»: controllale.</span>`:''} ${r.priced?")
        # aggiungendo a un computo che ha già dei capitoli, la numerazione prosegue invece di ripartire da 1
        sost("async function primusDone(file,target,r){ const g=r.capitoli; g.forEach((x,i)=>{ x.cod=String(i+1); });",
             "async function primusDone(file,target,r){ const g=r.capitoli; const base0=(target==='append'&&CO())?Math.max(0,...CO().capitoli.map(c=>parseInt(c.cod,10)||0)):0; g.forEach((x,i)=>{ x.cod=String(base0+i+1); });")
        fatti.append('tracciato PDF PriMus: riconoscimento robusto, listino, controllo dei numeri d ordine')
        # il backup automatico ridisegnava la pagina ogni ~6 secondi anche senza fare nulla (la posizione tornava in alto)
        sost("bkBusy=true; try{\n    if(kind==='auto'){", "bkBusy=true; let fatto=kind!=='auto'; try{\n    if(kind==='auto'){")
        sost("await bkPrune(); return rec;", "await bkPrune(); fatto=true; return rec;")
        sost("finally{ bkBusy=false; scheduleRender(); } }", "finally{ bkBusy=false; if(fatto) scheduleRender(); } }")
        o = '/* prezzo manuale di un articolo: avviso se il salto è forte'
        html = html.replace(o, (pathlib.Path(__file__).resolve().parent / 'mantieni_scroll.js').read_text(encoding='utf-8') + o)
        fatti.append('posizione di scorrimento mantenuta e niente ridisegni a vuoto del backup')
        # categorie del listino mancanti nella scaletta (10.50.50, 10.50.60 e il gruppo 10.50.70 degli impianti di terra)
        sost("'10.50.40.40 - SISTEMI BATTISCOPA E CORNICE',", "'10.50.40.40 - SISTEMI BATTISCOPA E CORNICE','10.50.50 - TUBI-SCATOLE ED ACCESSORI Fe-Al','10.50.60 - TUBI-SCATOLE ED ACCESSORI IN PVC','10.50.70 - COMPONENTI IMPIANTI DI TERRA ED EQ','10.50.70.10 - DISPERSORI','10.50.70.20 - COLLETTORI E CONNETTORI','10.50.70.30 - MORSETTIERE',")
        fatti.append('categorie listino: aggiunte 10.50.50, 10.50.60, 10.50.70 (e .10 .20 .30)')
        # Catalogo Metel direttamente dalle analisi (voce del computo e analisi di una voce del listino)
        sost("async function catOpen(){ if(isViewer()) return;", "async function catOpen(pick){ if(isViewer()) return;")
        sost("non è disponibile in questa modalità'); return; }", "non è disponibile in questa modalità'); if(pick) pick([]); return; }")
        sost("Aggiungi al listino Metel (${CAT.sel.size})", "${pick?'Aggiungi all’analisi':'Aggiungi al listino Metel'} (${CAT.sel.size})")
        sost("Se un codice c’è già nel listino, il prezzo viene aggiornato.", "${pick?'Il costo è il prezzo netto del catalogo.':'Se un codice c’è già nel listino, il prezzo viene aggiornato.'}")
        sost("b.textContent='Aggiungi al listino Metel ('+CAT.sel.size+')'", "b.textContent=(pick?'Aggiungi all’analisi':'Aggiungi al listino Metel')+' ('+CAT.sel.size+')'")
        sost("if(t.closest('[data-catclose]')||t.classList.contains('scrim')){ layer.innerHTML=''; return; }", "if(t.closest('[data-catclose]')||t.classList.contains('scrim')){ layer.innerHTML=''; if(pick) pick([]); return; }")
        sost("layer.innerHTML=''; await lsMetApply(recs); return; }", "layer.innerHTML=''; if(pick){ pick([...recs.values()]); return; } await lsMetApply(recs); return; }")
        # analisi di una voce del listino
        sost('<button class="btn sm ghost" data-lsap="1">+ Dal listino</button></div>', '<button class="btn sm ghost" data-lsap="1">+ Dal listino</button><button class="btn sm ghost" data-lsmc="1" title="Cerca un articolo nel catalogo Metel e aggiungilo ai componenti">+ Dal catalogo Metel</button></div>')
        sost("    if(d.lsap){", "    if(d.lsmc){ layer.innerHTML=''; const r=await new Promise(res=>catOpen(res)); (r||[]).forEach(y=>D.comp.push({cod:y.cod||'',d:y.desc||'',um:y.um||'pz',q:'1',c:String(y.costo||'')})); draw(); return; }\n    if(d.lsap){")
        # analisi di una voce del computo
        sost('title="Aggiungi un materiale scegliendolo dal listino">+ Dal listino</button>`}', 'title="Aggiungi un materiale scegliendolo dal listino">+ Dal listino</button><button class="btn sm ghost" data-coa="metpick:${v.id}" title="Cerca un articolo nel catalogo Metel e aggiungilo ai componenti">+ Dal catalogo Metel</button>`}')
        sost("  else if(k==='lspick'){", "  else if(k==='metpick'){ const r=await new Promise(res=>catOpen(res)); coAnModal(); if(r.length) coStruct(()=>{ const f=coFind(p1); f.v.an=f.v.an||{on:false,mo:[],mat:[],nol:[]}; f.v.an.mode='comp'; f.v.an.comp=f.v.an.comp||[]; r.forEach(x=>f.v.an.comp.push({id:Computi.nid(),cod:x.cod||'',d:x.desc||'',um:x.um||'pz',q:'1',c:String(x.costo||''),min:''})); }); return; }\n  else if(k==='lspick'){")
        fatti.append('catalogo Metel dalle analisi (voce del computo e voce del listino)')
        # suggerimenti mentre si scrive nei componenti delle analisi (listino + catalogo Metel)
        o = '/* prezzo manuale di un articolo: avviso se il salto è forte'
        assert html.count(o) == 1
        html = html.replace(o, (pathlib.Path(__file__).resolve().parent / 'suggerisci_art.js').read_text(encoding='utf-8') + o)
        sost('${k===\'cod\'?\'list="dl-listino"\':\'\'}', "")
        sost('${k===\'cod\'||k===\'d\'?\'list="dl-listino"\':\'\'}', "")
        fatti.append('suggerimenti articoli (listino e catalogo Metel) mentre si scrive nelle analisi')
        # tabella del listino: tutte le celle allineate sulla stessa riga (quella dei campi), anche quando la descrizione ha il tasto analisi sotto
        sost('<table class="cosum" style="width:100%;min-width:720px"><thead><tr><th></th><th style="text-align:left">Codice</th>', '<table class="cosum lstbl" style="width:100%;min-width:720px"><thead><tr><th></th><th style="text-align:left">Codice</th>')
        css = '''<style id="lstbl-css">
.lstbl th{vertical-align:bottom}
.lstbl td{vertical-align:top;padding-top:6px;padding-bottom:6px}
.lstbl td>input[type=text],.lstbl td>div>input[type=text]{height:34px;box-sizing:border-box;margin:0}
.lstbl td:first-child{padding-top:6px}.lstbl td:first-child input{margin:9px 0 0}
.lstbl td.con{line-height:34px}
.lstbl td.muted{line-height:17px;padding-top:15px}
.lstbl td details summary{line-height:34px;display:block}
.lstbl td:last-child .btn,.lstbl td:last-child button{height:34px;min-width:34px;display:inline-flex;align-items:center;justify-content:center}
</style>'''
        assert html.count('</head>') == 1
        html = html.replace('</head>', css + '</head>')
        fatti.append('listino: righe della tabella allineate')
        # limite di salvataggio dei computi: 4 MB invece di 250 KB (il database regge molto di più)
        sost("if(sz>250000) throw new Error('il computo base è troppo grande ('+Math.round(sz/1024)+' KB, massimo 256 KB): dividilo in due computi');", "if(sz>4000000) throw new Error('il computo base è troppo grande ('+Math.round(sz/1024)+' KB, massimo 4 MB): dividilo in due computi');")
        sost("if(vs>250000) throw new Error('la variante “'+(v.nome||'')+'” è troppo grande ('+Math.round(vs/1024)+' KB, massimo 256 KB)');", "if(vs>4000000) throw new Error('la variante “'+(v.nome||'')+'” è troppo grande ('+Math.round(vs/1024)+' KB, massimo 4 MB)');")
        fatti.append('limite dei computi alzato a 4 MB')
        # il computo NON alimenta più da solo il listino (articoli e voci come analisi): solo se lo chiede chi fa il computo
        sost("lo fa su tutto il computo.</span></label>", "lo fa su tutto il computo.</span></label><label class=\"chk\" style=\"margin:6px 0 0\"><input type=\"checkbox\" data-cofeed ${c.cop.feed==='1'?'checked':''} ${ro?'disabled':''}><span><b>Aggiungi al listino articoli e analisi di questo computo</b>: se attivo, al salvataggio gli articoli e le voci con analisi finiscono nel listino materiale (fonte «Computo»). Di norma è spento, per tenere leggero il listino.</span></label>")
        sost("else if(t.dataset&&t.dataset.coautoug!==undefined){", "else if(t.dataset&&t.dataset.cofeed!==undefined){ coPush(); c.cop.feed=t.checked?'1':''; coMark(); rerenderEditor(); }\n  else if(t.dataset&&t.dataset.coautoug!==undefined){")
        sost("lsFeedAll(c).then(n=>{", "(c.cop&&c.cop.feed==='1'?lsFeedAll(c):Promise.resolve(0)).then(n=>{")
        sost("else if(kk==='c'&&sec==='comp'){ lsFeed(l,'Computo: '+(CO().titolo||'')).catch(()=>{}); }", "else if(kk==='c'&&sec==='comp'){ if(CO().cop&&CO().cop.feed==='1') lsFeed(l,'Computo: '+(CO().titolo||'')).catch(()=>{}); }")
        fatti.append('listino alimentato dal computo solo se richiesto')
        # allegati del computo (norme, tavole): archivio file del database
        o = '/* prezzo manuale di un articolo: avviso se il salto è forte'
        assert html.count(o) == 1
        html = html.replace(o, (pathlib.Path(__file__).resolve().parent / 'allegati_computo.js').read_text(encoding='utf-8') + o)
        sost("Di norma è spento, per tenere leggero il listino.</span></label>", "Di norma è spento, per tenere leggero il listino.</span></label>${coAllegatiHtml(c,ro)}")
        fatti.append('allegati del computo')
        # voci senza prezzo né analisi: evidenziate in rosso con la dicitura «Da quotare»
        sost('<div class="covoce" id="cov-${v.id}"><div class="covh">', '<div class="covoce${coVuota(v)?\' covuota\':\'\'}" id="cov-${v.id}"><div class="covh">${coVuota(v)?\'<span class="badge-quota">Da quotare</span>\':\'\'}')
        sost('function coVoceHtml(v,n,ro){', "const coVuota=(v)=>{ try{ return !v.dsc&&!Computi.anOn(v)&&!(Computi.pn(v.prezzo)>0)&&!pzOf(v)&&!String(v.desc||'').trim().startsWith('NOTE'); }catch(_){ return false; } };\nfunction coVoceHtml(v,n,ro){")
        sost('</head>', '<style id="covuota-css">.covoce.covuota{position:relative;box-shadow:inset 4px 0 0 var(--quota,#e5484d);background:color-mix(in srgb,var(--quota,#e5484d) 11%,transparent);border-radius:8px}.badge-quota{position:absolute;top:-9px;left:10px;z-index:1;font-size:11px;font-weight:700;line-height:1;padding:4px 8px;border-radius:999px;border:1px solid var(--quota,#e5484d);color:var(--ink,inherit);background:var(--surface,#1c2420);pointer-events:none}.cocap.covuota{box-shadow:inset 5px 0 0 var(--quota,#e5484d);background-image:linear-gradient(color-mix(in srgb,var(--quota,#e5484d) 7%,transparent),color-mix(in srgb,var(--quota,#e5484d) 7%,transparent))}.badge-quota-n{display:inline-block;font-size:12px;font-weight:700;padding:4px 9px;border-radius:999px;border:1px solid var(--quota,#e5484d);color:var(--ink,inherit);background:color-mix(in srgb,var(--quota,#e5484d) 16%,transparent);white-space:nowrap}</style></head>')
        fatti.append('voci da quotare evidenziate')
        sost('<section class="card sec cocap">', '<section class="card sec cocap${k.voci.some(coVuota)?\' covuota\':\'\'}">')
        sost('<span class="muted" style="white-space:nowrap">${k.voci.length} voci · <b class="con" data-ct="${k.id}"></b></span>', '<span class="muted" style="white-space:nowrap">${k.voci.some(coVuota)?`<b class="badge-quota-n">${k.voci.filter(coVuota).length} da quotare</b> · `:\'\'}${k.voci.length} voci · <b class="con" data-ct="${k.id}"></b></span>')
        o = '/* prezzo manuale di un articolo: avviso se il salto è forte'
        assert html.count(o) == 1
        html = html.replace(o, (pathlib.Path(__file__).resolve().parent / 'colore_quota.js').read_text(encoding='utf-8') + o)
        fatti.append('capitoli da quotare evidenziati, colore complementare al tema')
        # tabella di riepilogo dei raggruppamenti (capitoli) in Excel e PDF, senza toccare il resto della stampa
        sost("let r = 12, n = 0, prevT = 0;", "let r = 12, n = 0, prevT = 0; const capInfo = [];")
        sost("for (const cap of caps || []) { if (!(cap.voci || []).length) continue;", "for (const cap of caps || []) { if (!(cap.voci || []).length) continue; const ci = { t: cap.titolo || '', k: cap.cod || '', m: [], n: 0, v: 0 }; capInfo.push(ci);")
        sost("sum.U += Uv;\n          cpRow(t, P.sa, ws, m + 1);", "sum.U += Uv; ci.m.push(m); ci.n++; ci.v += Uv;\n          cpRow(t, P.sa, ws, m + 1);")
        sost("ws.pageSetup.printTitlesRow = '2:4';\n      return { ws, tr, sum }; };", "ws.pageSetup.printTitlesRow = '2:4';\n      return { ws, tr, sum, capInfo }; };")
        sost("    /* ---------- ordine dei fogli come nel modello ---------- */", r"""    /* ---------- riepilogo dei raggruppamenti (capitoli): foglio in più dopo il computo di vendita ---------- */
    const riepCap = (o, ver) => { try { const ci = o.capInfo || []; if (ci.length < 2) return; const sn = "'" + String(o.ws.name).replace(/'/g, "''") + "'";
      const ws = newSheet(cname(vers.length > 1 ? 'Riepilogo ' + (ver.nome || 'Vendita') : 'Riepilogo capitoli'), tSale || tCost, 5); ws.views = [{ state: 'normal' }]; ws.pageSetup.printArea = null; delete ws.pageSetup.printArea;
      [6, 62, 9, 17, 13].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
      const fnt = (b, col) => ({ name: 'Times New Roman', size: 12, bold: !!b, color: { argb: col || 'FF000000' } }); const bd = { top: { style: 'thin' }, bottom: { style: 'thin' }, left: { style: 'thin' }, right: { style: 'thin' } };
      const dark = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF333333' } };
      ws.mergeCells('A1:E1'); const t1 = ws.getCell('A1'); t1.value = 'RIEPILOGO PER RAGGRUPPAMENTI'; t1.font = fnt(1, 'FFFFFFFF'); t1.fill = dark; t1.alignment = { horizontal: 'center', vertical: 'middle' }; ws.getRow(1).height = 21;
      ['N.', 'RAGGRUPPAMENTO', 'N. VOCI', 'IMPORTO €', 'INCIDENZA'].forEach((x, i) => { const c = ws.getCell(3, i + 1); c.value = x; c.font = fnt(1, 'FFFFFFFF'); c.fill = dark; c.border = bd; c.alignment = { horizontal: 'center', vertical: 'middle' }; }); ws.getRow(3).height = 21;
      const f0 = 4, tr = f0 + ci.length; let tot = 0; ci.forEach((c, i) => { tot += r2(c.v); });
      ci.forEach((c, i) => { const r = f0 + i, imp = r2(c.v); const row = ws.getRow(r); row.height = Math.max(15.75, Math.ceil(c.t.length / 58) * 15.75);
        const put = (col, v, nf, al) => { const x = ws.getCell(r, col); x.value = v; x.font = fnt(0); x.border = bd; x.alignment = { horizontal: al, vertical: 'center', wrapText: col === 2 }; if (nf) x.numFmt = nf; return x; };
        put(1, c.k ? (isNaN(+c.k) ? c.k : +c.k) : i + 1, '0', 'center'); put(2, c.t, null, 'left'); put(3, c.n, '0', 'center');
        const f = c.m.map((x) => sn + '!U' + x).join('+'); if (f.length < 7000) { const x = put(4, null, '#,##0.00', 'right'); fx(ws, 'D' + r, f, imp); } else put(4, imp, '#,##0.00', 'right');
        put(5, null, '0.00%', 'right'); fx(ws, 'E' + r, `IF($D$${tr}=0,0,D${r}/$D$${tr})`, tot ? imp / tot : 0); });
      const tb = (col, v, nf, al) => { const x = ws.getCell(tr, col); if (v != null) x.value = v; x.font = fnt(1); x.border = bd; x.alignment = { horizontal: al, vertical: 'center' }; if (nf) x.numFmt = nf; };
      tb(1, null, null, 'center'); tb(2, 'Totale lavori', null, 'left'); tb(3, null, '0', 'center'); fx(ws, 'C' + tr, `SUM(C${f0}:C${tr - 1})`, ci.reduce((a, c) => a + c.n, 0)); tb(4, null, '#,##0.00', 'right'); fx(ws, 'D' + tr, `SUM(D${f0}:D${tr - 1})`, tot); tb(5, null, '0.00%', 'right'); fx(ws, 'E' + tr, `SUM(E${f0}:E${tr - 1})`, tot ? 1 : 0);
      { /* dal totale lavori all'IVA da calcolare: ribasso, oneri, imponibile, IVA, totale IVA inclusa */
        const RP = co.riep || {}; const pr = pn(RP.rib) || 0, ps = pn(RP.sic) || 0, pi = pn(RP.iva) == null ? 22 : pn(RP.iva); let rr = tr + 1; const dr = [`D${tr}`]; let acc = tot;
        const ln = (lab, f, res, bold) => { for (let c = 1; c <= 5; c++) { const x = ws.getCell(rr, c); x.font = fnt(bold); x.border = bd; x.alignment = { horizontal: c === 4 ? 'right' : 'left', vertical: 'center' }; } ws.getCell(rr, 2).value = lab; ws.getCell(rr, 4).numFmt = '#,##0.00'; if (typeof f === 'string') fx(ws, 'D' + rr, f, res); else ws.getCell(rr, 4).value = f; rr++; return rr - 1; };
        if (pr) { const x = r2(-tot * pr / 100); ln('Ribasso (' + String(pr).replace('.', ',') + '%)', `ROUND(-D${tr}*${pr}/100,2)`, x); dr.push('D' + (rr - 1)); acc += x; }
        if (ps) { ln('Oneri della sicurezza (non ribassabili)', r2(ps), r2(ps)); dr.push('D' + (rr - 1)); acc += r2(ps); }
        acc = r2(acc); const ri = ln(pi ? 'Imponibile' : 'Totale (IVA esclusa, da calcolare)', dr.length > 1 ? dr.join('+') : `D${tr}`, acc, 1); if (pi) { const iv = r2(acc * pi / 100);
        const rv = ln('IVA (' + String(pi).replace('.', ',') + '%)', `ROUND(D${ri}*${pi}/100,2)`, iv); ln('Totale IVA inclusa', `D${ri}+D${rv}`, r2(acc + iv), 1); } }
      ws.pageSetup.printTitlesRow = undefined; delete ws.pageSetup.printTitlesRow; ws.pageSetup.orientation = 'portrait'; ws.pageSetup.paperSize = 9; ws.pageSetup.fitToWidth = 1; ws.pageSetup.fitToHeight = 1; ws.pageSetup.scale = undefined; ws.pageSetup.fitToPage = true; ws.pageSetup.horizontalCentered = true; } catch (e) { console.warn('riepilogo raggruppamenti', e); } };
    /* ---------- ordine dei fogli come nel modello ---------- */""")
        sost("outs.push(buildCME(tSale || tCost, ver.capitoli, true, k2, cname(ver.nome || 'Vendita')));", "{ const oo = buildCME(tSale || tCost, ver.capitoli, true, k2, cname(ver.nome || 'Vendita')); outs.push(oo); riepCap(oo, ver); }")
        sost("if(String(cop.valid||'').trim()) tl('Offerta valida fino al '+cop.valid,0,1); }", r"""if(String(cop.valid||'').trim()) tl('Offerta valida fino al '+cop.valid,0,1);
    /* riepilogo dei raggruppamenti (capitoli), in coda al foglio di vendita: stesse colonne, stessi bordi */
    if(multi){ try{ const caps2=c.capitoli.filter(cp=>(cp.voci||[]).length); const rh2=15.75*SV; let th; const pg2=()=>{ newPg({l:fileName,c:true,r:'IL COMMITTENTE',s:S}); y=TOP; }; const need=(h)=>{ if(y+h>BOT){ pg2(); th(); } }; pg2();
      const dk=(a,b,t)=>{ rect(X[a],y,X[b]-X[a],21*SV,thin,S); fillR(X[a],y,X[b]-X[a],21*SV,'#333333'); rect(X[a],y,X[b]-X[a],21*SV,thin,S); cellT([R(t,{size:FS,b:1,color:'#FFFFFF',serif:1})],X[a],y,X[b]-X[a],21*SV,{al:'center',v:'center',size:FS}); };
      th=()=>{ fillR(X[B],y,X[U+1]-X[B],21*SV,'#333333'); dk(B,C,'N.'); dk(C,E,'RAGGRUPPAMENTO'); dk(E,T,'N. voci'); dk(T,U,'Incidenza'); dk(U,U+1,'Importo €'); y+=21*SV; };
      cellT([R('RIEPILOGO PER RAGGRUPPAMENTI',{size:FS*1.15,b:1,serif:1})],X[B],y,X[U+1]-X[B],24*SV,{al:'center',v:'center',size:FS*1.15}); y+=34*SV; th();
      const cell=(a,b,t,al,bold,h)=>{ rect(X[a],y,X[b]-X[a],h,thin,S); if(t!=='') cellT([R(t,{size:FS,b:bold,serif:1})],X[a],y,X[b]-X[a],h,{al,v:'center',size:FS,nowrap:a!==C}); };
      let tot=0, nv=0; const rows2=caps2.map((cp,i)=>{ let s2=0; for(const v of cp.voci){ const r=k.voci[v.id]; s2+=r&&r.imp?r.imp:0; } tot+=s2; nv+=cp.voci.length; return {i:cp.cod||(i+1),t:cp.titolo||'',n:cp.voci.length,imp:s2}; });
      const pc=(x)=>(tot&&x)?fmt2(x/tot*100)+'%':'';
      const line2=(lab,n,inc,imp,bold,i)=>{ const lines=H([R(lab,{size:12,serif:1})],xl(wch[C])+xl(wch[D])-3.2,12)/(12*1.28); const h=Math.max(15.75,Math.ceil(lines-0.01)*15.75)*SV; need(h);
        cell(B,C,i==null?'':String(i),'center',bold,h); cell(C,E,lab,'left',bold,h); cell(E,T,n==null?'':String(n),'center',bold,h); cell(T,U,inc,'right',bold,h); cell(U,U+1,fmt2(imp),'right',bold,h); y+=h; };
      { const pv0=Computi.pn(c.riep.iva)==null?22:Computi.pn(c.riep.iva); const nTr=2+(k.rib?1:0)+(k.sic?1:0)+(pv0?3:1); rows2.forEach((x,i)=>{ if(i===Math.max(0,rows2.length-3)) need(rh2*(Math.min(3,rows2.length)+nTr)); line2(x.t,x.n,pc(x.imp),x.imp,0,x.i); }); } line2('Totale lavori',nv,tot?'100,00%':'',tot,1,null);
      /* dal totale lavori all'IVA da calcolare */
      if(k.rib) line2('Ribasso'+(Computi.pn(c.riep.rib)?' ('+fmt2(Computi.pn(c.riep.rib))+'%)':''),null,'',k.rib,0,null);
      if(k.sic) line2('Oneri della sicurezza (non ribassabili)',null,'',k.sic,0,null);
      { const pv=Computi.pn(c.riep.iva)==null?22:Computi.pn(c.riep.iva); if(!pv) line2('Totale (IVA esclusa, da calcolare)',null,'',k.imp,1,null); else { line2('Imponibile',null,'',k.imp,1,null); line2('IVA ('+fmt2(pv)+'%)',null,'',k.iva,0,null); line2('Totale IVA inclusa',null,'',k.tot,1,null); } }
    }catch(e){ console.warn('riepilogo raggruppamenti PDF',e); } } }""")
        # voci descrittive (senza prezzo): non vanno quotate, non sono evidenziate e non stampano quantità
        sost("${hasM?`<div class=\"comisw\">", "${(!ro&&(coVuota(v)||v.dsc))?`<label class=\"chk\" style=\"margin:2px 0 4px 36px;font-size:12px\"><input type=\"checkbox\" data-codsc=\"${v.id}\" ${v.dsc?'checked':''}><span>Voce descrittiva: senza prezzo, non va quotata</span></label>`:''}\n    ${hasM?`<div class=\"comisw\">")
        sost("else if(t.dataset&&t.dataset.cofeed!==undefined){", "else if(t.dataset&&t.dataset.codsc!==undefined){ const f=coFind(t.dataset.codsc); if(f){ coPush(); if(t.checked) f.v.dsc=1; else delete f.v.dsc; coMark(); rerenderEditor(); } }\n    else if(t.dataset&&t.dataset.cofeed!==undefined){")
        sost("const p = v.pb && pn(v.prezzo) != null ? pn(v.prezzo)", "const p = v.dsc ? 0 : v.pb && pn(v.prezzo) != null ? pn(v.prezzo)")
        sost("row(rh,{[D]:{t:'MISURA',v:'top'},", "row(rh,v.dsc?{}:{[D]:{t:'MISURA',v:'top'},")
        fatti.append('voci descrittive senza prezzo')
        # standard generale di costi e ricarichi per i nuovi computi (come le condizioni standard)
        sost("const coCosti=(x)=>{ if(x&&x.costi) return {...Computi.COSTI0(),...coClone(x.costi)}; return Computi.COSTI0(); };", "const coCostiStd=()=>{ const st=S.settings&&S.settings.costiStd; return st?{...Computi.COSTI0(),...JSON.parse(JSON.stringify(st))}:Computi.COSTI0(); };\nconst coCosti=(x)=>{ if(x&&x.costi) return {...Computi.COSTI0(),...coClone(x.costi)}; return coCostiStd(); };")
        sost("   <div class=\"grid\" style=\"margin-top:6px\"><div class=\"fld s4\"><label>Totale preventivo (oneri compresi)", "   ${(ro||!isAdmin())?'':`<div class=\"comisl\"><button class=\"btn sm\" data-coa=\"costistd:save\" title=\"Usa questi costi e ricarichi (manodopera, spese generali, utile, trasferte, ricarico materiali e manodopera) per tutti i nuovi computi\">Salva costi e ricarichi come standard</button> <button class=\"btn sm ghost\" data-coa=\"costistd:reset\" title=\"Torna ai valori originali del programma per i nuovi computi\">Ripristina standard originale</button></div>`}\n   <div class=\"grid\" style=\"margin-top:6px\"><div class=\"fld s4\"><label>Totale preventivo (oneri compresi)")
        sost("  else if(k==='applyric'){", "  else if(k==='costistd'){ if(!isAdmin()){ toast('Solo un amministratore può cambiare lo standard'); return; } if(p1==='save'){ const o=JSON.parse(JSON.stringify(c.costi)); o.prev=''; await saveSettings({...S.settings,costiStd:o}); toast('Costi e ricarichi salvati come standard per i nuovi computi',3500); } else if(p1==='reset'){ if(await confirmAsk('Ripristinare costi e ricarichi originali del programma per i nuovi computi?','Ripristina')){ const st={...S.settings}; delete st.costiStd; await saveSettings(st); toast('Standard originale ripristinato',3000); } } }\n  else if(k==='applyric'){")
        fatti.append('standard generale di costi e ricarichi')
        fatti.append('riepilogo dei raggruppamenti in Excel e PDF')
        # DiCo: niente "via Via ..." se l'indirizzo contiene già il tipo di strada
        sost("    const V = (key) => String(v[key] ?? '');", "    const V = (key) => String(v[key] ?? '');\n    const VIA = (key) => { const s = String(v[key] ?? '').trim(); return /^(via|viale|v\\.le|vicolo|piazza|p\\.zza|piazzale|corso|c\\.so|strada|str\\.|largo|contrada|c\\.da|localit|loc\\.|borgo|lungo|salita|riviera|rione|frazione|fraz\\.)(\\s|\\.|$)/i.test(s) ? s : 'via ' + s; };")
        sost("con sede in via ${V('imp_via')}", "con sede in ${VIA('imp_via')}")
        sost("(prov. ${V('loc_prov')}), via ${V('loc_via')} n.", "(prov. ${V('loc_prov')}), ${VIA('loc_via')} n.")
        # voci con lo stesso codice di elenco prezzi: se ne modifichi l'analisi, si aggiornano tutte
        sost("const coMark=()=>{ const c=CO(); c.dirty=true; const n=$('#codirty'); if(n) n.textContent='Modifiche non salvate'; };", "const coMark=()=>{ const c=CO(); c.dirty=true; const n=$('#codirty'); if(n) n.textContent='Modifiche non salvate'; coSyncAn(c); };\nlet _syncAn=false;\nfunction coSyncAn(c){ if(_syncAn||!c||!c.anModal) return; const f=coFind(c.anModal); const v=f&&f.v; const cod=v&&v.ir&&String(v.ir.cod||'').trim(); if(!cod||!v.an||!v.an.on) return; _syncAn=true; try{ const src=JSON.stringify(v.an); let n=0; (c.capitoli||[]).forEach(k=>(k.voci||[]).forEach(w=>{ if(w===v||!w.ir||String(w.ir.cod||'').trim()!==cod||w.dsc) return; const a=JSON.parse(src); (a.comp||[]).forEach(x=>{ x.id=Computi.nid(); }); w.an=a; n++; })); c.anSyncN=n; }finally{ _syncAn=false; } }")
        fatti.append('modifica analisi estesa a tutte le voci con lo stesso codice')
        # preziario: le analisi interne usate si modificano da qui e valgono per tutte le voci con quel codice
        sost("const e=usate.get(kk)||{cod:v.ir.cod,d:v.ir.d||'',n:0}; e.n++; usate.set(kk,e); }", "const e=usate.get(kk)||{cod:v.ir.cod,d:v.ir.d||'',n:0,first:v.id}; e.n++; usate.set(kk,e); }")
        sost("<td style=\"text-align:right\" class=\"mono\">${e.n}</td></tr>`; }).join('');", "<td style=\"text-align:right\" class=\"mono\">${e.n}</td><td style=\"text-align:right\" class=\"mono\">${KK.voci[e.first]?h(String(KK.voci[e.first].p.toFixed(2)).replace('.',',')):'—'}</td><td style=\"text-align:center\">${ro?'':`<button type=\"button\" class=\"btn sm\" data-coa=\"an:${e.first}\">Modifica analisi</button>`}</td></tr>`; }).join('');")
        sost("    const righe=[...usate.values()].map(e=>{ const x=coOperaDaCod(e.cod);", "    const KK=Computi.calc(c); const righe=[...usate.values()].map(e=>{ const x=coOperaDaCod(e.cod);")
        sost("<th>Voci con questa analisi</th></tr></thead>", "<th>Voci con questa analisi</th><th>Prezzo nel computo €</th><th></th></tr></thead>")
        sost("Voci con «Nostra voce dal listino»: il prezzo lo calcola", "Con «Modifica analisi» cambi componenti, quantità e costi: la modifica vale per tutte le voci del computo con lo stesso codice. Voci con «Nostra voce dal listino»: il prezzo lo calcola")
        # preziario: costo reale (materiali + posa) e ricarico effettivo di ogni analisi, accanto al costo del listino
        sost("<td style=\"text-align:right\" class=\"mono\">${KK.voci[e.first]?h(String(KK.voci[e.first].p.toFixed(2)).replace('.',',')):'—'}</td>", "<td style=\"text-align:right\" class=\"mono\">${(()=>{ const w=coFind(e.first); const a=w&&w.v.an; if(!a||!a.comp) return '—'; let H=0,mn=0; a.comp.forEach(z=>{ const q=Computi.pn(z.q)||0; H+=q*(Computi.pn(z.c)||0); mn+=q*(Computi.pn(z.min)||0); }); e.base=H+mn/60*(Computi.pn(c.costi.M)||0); return h(e.base.toFixed(2).replace('.',',')); })()}</td><td style=\"text-align:right\" class=\"mono\">${KK.voci[e.first]?h(String(KK.voci[e.first].p.toFixed(2)).replace('.',',')):'—'}</td><td style=\"text-align:right\" class=\"mono\">${(e.base&&KK.voci[e.first])?Math.round((KK.voci[e.first].p/e.base-1)*100)+'%':'—'}</td>")
        sost("<th>Prezzo nel computo €</th>", "<th>Costo reale (materiali + posa) €</th><th>Prezzo nel computo €</th><th>Ricarico effettivo</th>")
        sost("<th>Costo listino €</th>", "<th>Costo listino € (indicativo)</th>")
        # analisi a righe separate: nei materiali la descrizione cerca anche nel catalogo Metel (al posto della tendina del listino)
        sost("${k==='d'&&sec!=='mo'?'list=\"dl-listino\" autocomplete=\"off\"':''}", "${k==='d'&&sec==='nol'?'list=\"dl-listino\" autocomplete=\"off\"':(k==='d'&&sec!=='mo'?'autocomplete=\"off\"':'')}")
        # intestazione "Costo mat." prima del prezzo (la cella è in voce_listino.js)
        sost('<span class="p">Prezzo €</span>', '<span class="m" title="Costo del materiale per unità, senza ricarichi">Costo mat.</span><span class="mo" title="Costo della manodopera per unità, senza ricarichi">Costo manod.</span><span class="p">Prezzo €</span>')
        fatti.append('costo del materiale prima del prezzo')
        # Controllo interfacce del 22/12/2026: contrasti, avvisi compatti, spiegazioni sotto la (i), finestra Analisi
        sost('.chip .lt{font-family:var(--f-mono);font-size:11px;opacity:.7;', '.chip .lt{font-family:var(--f-mono);font-size:11.5px;opacity:.95;')
        sost('.pill.ex{background:var(--accent-soft);color:var(--accent)}', '.pill.ex{background:var(--accent-soft);color:color-mix(in srgb,var(--accent) 80%,var(--ink))}')
        sost('.skcode{background:var(--accent-soft);color:var(--accent);', '.skcode{background:var(--accent-soft);color:color-mix(in srgb,var(--accent) 80%,var(--ink));')
        sost('<span style="font-size:11px;opacity:.75">${nm(t)}</span>', '<span style="font-size:12px">${nm(t)}</span>')
        html = html.replace("'opacity:.6'", "'opacity:.88'")
        sost('<summary class="btn">Esporta ▾</summary>', '<summary class="btn">Esporta</summary>')
        sost("return `<div class=\"banner\"><span><b>App aggiornata</b> – ${h(c.t)}: ${h(c.items[0])}</span><span class=\"row\"><button class=\"btn sm\" data-act=\"newsread\">Leggi le novità</button>",
             "return `<div class=\"banner riga\"><span class=\"bt\" title=\"${h(c.t)}\"><b>App aggiornata</b> – ${h(c.t)}</span><span class=\"row\"><button class=\"btn sm\" data-act=\"newsread\">Novità</button>")
        sost("return `<div class=\"banner\"><span><b>Copia di sicurezza sul PC</b> – ${last?'l’ultima è del '+fmtWhen(last):'non ne hai ancora scaricata una'}. Salvala in una cartella sincronizzata (OneDrive, Google Drive) per averla anche fuori dall’app.</span>",
             "return `<div class=\"banner riga\"><span class=\"bt\" title=\"Salvala in una cartella sincronizzata (OneDrive, Google Drive) per averla anche fuori dall’app\"><b>Copia sul PC</b> – ${last?'ultima '+fmtWhen(last):'mai scaricata'}</span>")
        sost('data-act="bkpc">Scarica ora</button>', 'data-act="bkpc">Scarica</button>')
        i = html.index('<details class="cohow" ${S.coHowOpen'); j = html.index('</details>', i) + len('</details>')
        come = re.search(r'<ol>.*</ol><p.*</p>', html[i:j], re.S).group(0)
        html = html[:i] + html[j:]
        sost("coedit:['Computo','Il computo è fatto di capitoli e voci. Clic destro per le azioni rapide; «Annulla» riporta indietro l’ultima modifica.']",
             "coedit:['Computo','Il computo è fatto di capitoli e voci. Clic destro per le azioni rapide; «Annulla» riporta indietro l’ultima modifica.','<div class=\"gd-x\">" + come.replace("'", "\\'") + "<p>Misure: parti uguali × lunghezza × larghezza × altezza; i valori negativi sono detrazioni. Numeri con la virgola.</p><p>Le varianti sono copie del computo: le modifichi senza toccare l’offerta base.</p></div>']")
        sost("p.innerHTML=`<b>${h(g[0])}</b>${h(g[1])}`;", "p.innerHTML=`<b>${h(g[0])}</b>${h(g[1])}${g[2]||''}`;")
        sost("p.style.top=(r.bottom+6)+'px'; }", "p.style.top=(r.bottom+6)+'px'; if(g[2]){ p.style.width=Math.min(460,vw-24)+'px'; p.style.left=Math.max(12,Math.min(r.left-8,vw-Math.min(460,vw-24)-12))+'px'; p.style.bottom='auto'; p.style.top=(r.bottom+6)+'px'; p.style.maxHeight=Math.max(160,vh-r.bottom-90)+'px'; p.style.overflow='auto'; } }")
        sost(":'Organizza il computo in capitoli e voci. Per ogni voce scrivi quantità e prezzo oppure usa “Misure” (parti uguali × lunghezza × larghezza × altezza; i valori negativi sono detrazioni). Numeri con la virgola.'}", ":''}")
        sost(":'Le varianti sono copie del computo da modificare senza toccare l’offerta base.'}", ":''}")
        # campi delle righe di analisi con la loro etichetta sopra
        sost("""const I=(i,k,val,ph,w,al)=>`<input type="text" inputmode="${k==='d'||k==='cod'||k==='um'?'text':'text'}" data-an="${v.id}:comp:""", """const I=(i,k,val,ph,w,al)=>`<label class="ani ani-${k}"><span>${ph}</span><input type="text" inputmode="${k==='d'||k==='cod'||k==='um'?'text':'text'}" data-an="${v.id}:comp:""")
        sost("""${al?'text-align:right':''}" >`;
  const rows=(a.comp||[])""", """${al?'text-align:right':''}" ></label>`;
  const rows=(a.comp||[])""")
        fatti.append('contrasti, avvisi compatti, spiegazioni sotto la (i), etichette nelle analisi')
        # Righe collegate a un'analisi interna: la sincronizzazione dell'originale metteva il totale dell'analisi su ogni riga;
        # le righe con nome venivano poi corrette, quelle vuote restavano con il totale (costo contato due volte, 22/12/2026)
        sost("const it=byId('listino',r.lk); if(!it||Computi.pn(it.costo)==null) continue; if(String(r.c||'')!==String(it.costo)){ r.c=it.costo; n++; } } return n; }",
             "const it=byId('listino',r.lk); if(!it||Computi.pn(it.costo)==null) continue; if(lsTipo(it)==='opera'&&Array.isArray(it.comp)&&it.comp.length) continue; if(String(r.c||'')!==String(it.costo)){ r.c=it.costo; n++; } } return n; }")
        sost("comp:[...x.comp.map(r=>({id:Computi.nid(),cod:r.cod||''", "comp:[...x.comp.filter(r=>String(r.cod||'').trim()||String(r.d||'').trim()||String(r.c||'').trim()).map(r=>({id:Computi.nid(),cod:r.cod||''", 2)
        # Duplicati del listino: gestione in strumenti/unisci_listino.js (sostituisce ricerca, riquadro e unione dell'originale)
        i = html.index("const dupPanel=(!ro&&L.dupOn)?`"); j = html.index("  const tools=ro?'':`<div class=\"row\" style=\"gap:6px;flex-wrap:wrap", i)
        html = html[:i] + "const dupPanel=(!ro&&L.dupOn)?lsDupHtml(dupG):'';\n" + html[j:]
        sost("Duplicati${dupG.length?' ('+dupG.length+')':''}</button>", "Duplicati${lsDupVeri(dupG).length?' ('+lsDupVeri(dupG).length+')':''}</button>")
        sost("${ro||L.dupOn||!lsDupDue()||!lsDupGroups(S.data.listino).length?''", "${ro||L.dupOn||!lsDupDue()||!lsDupVeri(lsDupGroups(S.data.listino)).length?''")
        sost("nel listino ci sono ${lsDupGroups(S.data.listino).length} gruppi di articoli doppi o con lo stesso codice.", "nel listino ci sono ${lsDupVeri(lsDupGroups(S.data.listino)).length} articoli presenti più volte.")
        i = html.index("  if(d.lsmerge){ const {byF}=lsScope();"); j = html.index("\n", i)
        html = html[:i] + "  if(d.lsmerge){ lsDupUnisci(d.lsmerge); return; }" + html[j:]
        o = "function lsDupGroups(items){ items=items.filter(lsCtl);"
        if html.count(o) != 1: sys.exit('commesse: lsDupGroups non trovata')
        i = html.index(o); j = html.index("  return out; }", i) + len("  return out; }")
        html = html[:i] + (pathlib.Path(__file__).resolve().parent / 'unisci_listino.js').read_text(encoding='utf-8') + html[j:]
        fatti.append('unione dei duplicati del listino più sicura, righe vuote delle analisi')
        # Dichiarazioni già emesse: importazione dal modello Word (codice in strumenti/importa_dico.js)
        o = '/* ================= salvataggio DiCo ================= */'
        if html.count(o) != 1: sys.exit('commesse: salvataggio DiCo non trovato')
        html = html.replace(o, (pathlib.Path(__file__).resolve().parent / 'importa_dico.js').read_text(encoding='utf-8') + o)
        sost("<div class=\"row\"><button class=\"btn primary\" data-act=\"newdico\">+ Nuova dichiarazione</button></div></div>",
             "<div class=\"row\"><label class=\"btn dropbtn\" title=\"Scegli una o più DiCo in Word (.docx), oppure trascinale sul pulsante\">${svgI('FileDown',14)} Importa da Word… <input type=\"file\" id=\"dicofile\" accept=\".docx,.doc\" multiple hidden></label><button class=\"btn primary\" data-act=\"newdico\">+ Nuova dichiarazione</button></div></div>")
        sost("<button class=\"btn sm\" data-exportpdf=\"${d.id}\">PDF</button>", "<button class=\"btn sm\" data-exportpdf=\"${d.id}\">PDF</button>${d.orig?`<button class=\"btn sm\" data-dworig=\"${d.id}\" title=\"Scarica il file Word importato, così com’era\">Originale</button>`:''}")
        sost("<button class=\"btn primary\" data-exportpdf=\"${d.id}\">PDF</button>", "<button class=\"btn primary\" data-exportpdf=\"${d.id}\">PDF</button>${d.orig?`<button class=\"btn\" data-dworig=\"${d.id}\">Originale</button>`:''}")
        sost("<button class=\"btn\" data-act=\"toggleopts\" aria-expanded=\"${!!S.optsOpen}\">${ICON.gear} Opzioni</button></div></div>\n  ${S.optsOpen?`<div class=\"card optpanel\"><div class=\"optgrid\">\n    ${SW('opt','autoNorme'",
             "${d.orig&&d.id?`<button class=\"btn\" data-dworig=\"${d.id}\" title=\"${h(d.orig.nome)}\">Word originale</button>`:''}<button class=\"btn\" data-act=\"toggleopts\" aria-expanded=\"${!!S.optsOpen}\">${ICON.gear} Opzioni</button></div></div>\n  ${S.optsOpen?`<div class=\"card optpanel\"><div class=\"optgrid\">\n    ${SW('opt','autoNorme'")
        sost("d.id=null; delete d.hist; delete d.createdBy; d.author=S.me?.id||''; d.stato='bozza'; const n=today(); Object.assign(d.values,{dico_data:n",
             "d.id=null; delete d.hist; delete d.createdBy; delete d.orig; delete d.importata; d.author=S.me?.id||''; d.stato='bozza'; const n=today(); Object.assign(d.values,{dico_data:n")
        sost(".dicocards{display:none}", """.dicocards{display:none}
body.viewer [data-dworig]{display:none!important}
.dwi{border:1px solid var(--line);border-radius:10px;padding:12px 14px;margin:0 0 10px;overflow-wrap:anywhere}
.dwi.off>*:not(.dwt){opacity:.72}
.dwi .dwt{display:flex;gap:10px;align-items:flex-start;flex-wrap:nowrap}
.dwi .dwt input{margin-top:3px;flex:none}
.dwi>.pill{margin-top:6px}
.dwa{margin:8px 0 0;padding:8px 12px 8px 28px;border-radius:8px;border:1px solid var(--line);font-size:13px}
.dwi select,.dwi input[type=text]{width:100%;min-width:0}
.dwl{display:grid;grid-template-columns:150px minmax(0,1fr);gap:6px 14px;margin:8px 0 0;font-size:13px}
.dwl dt{font-weight:600}.dwl dd{margin:0;white-space:pre-line}
#dw-stato{min-height:40px;padding:6px 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:inherit;font:inherit}
@media (max-width:900px){.dwi .grid>.fld{grid-column:1/-1}}
@media (max-width:640px){.dwl{grid-template-columns:minmax(0,1fr);gap:2px}.dwl dd{margin-bottom:8px}}""")
        fatti.append('importazione delle DiCo già emesse da Word')
        # Marchio IMQ: dichiarato solo se risulta (codice ed elenco verificato in strumenti/controllo_imq.js)
        o = '/* ================= salvataggio DiCo ================= */'
        html = html.replace(o, (pathlib.Path(__file__).resolve().parent / 'controllo_imq.js').read_text(encoding='utf-8') + o)
        sost("   <div class=\"subh\">Dichiarazioni della relazione</div>", "   <div id=\"imqbox\">${imqHtml(d)}</div>\n   <div class=\"subh\">Dichiarazioni della relazione</div>")
        sost("d.materials[+i][k]=t.type==='checkbox'?t.checked:t.value; if(['den','mod','cost'].includes(k)) delete d.materials[+i].dupOk; markDirty();",
             "d.materials[+i][k]=t.type==='checkbox'?t.checked:t.value; if(['den','mod','cost'].includes(k)) delete d.materials[+i].dupOk; if(k!=='doc'&&k!=='ce') delete d.materials[+i].imqV; markDirty(); imqAggiorna();")
        sost("  if(c.d_contr&&!(d.verifiche||[]).some((r)=>r.es||r.ok||has(r.val))) add(", "  { const q=imqDubbi(d).length; if(q) add(`Marchio IMQ da controllare su ${q} ${q===1?'materiale':'materiali'}`,'s-mat'); }\n  if(c.d_contr&&!(d.verifiche||[]).some((r)=>r.es||r.ok||has(r.val))) add(")
        sost("if(N.includes('[?]')) avvisi.push(", "{ const q=mat.filter(m=>['togli','verifica'].includes(imqCheck(m).st)); if(q.length) avvisi.push('marchio IMQ da controllare: '+q.map(m=>[m.den,m.mod].filter(Boolean).join(' ')).join(', ')); }\n    if(N.includes('[?]')) avvisi.push(")
        sost("body.viewer [data-dworig]{display:none!important}", """body.viewer [data-dworig]{display:none!important}
.imqb{border:1px solid var(--line);border-radius:10px;padding:12px 14px;margin:12px 0 0;font-size:13.5px}
.imqb ul{list-style:none;margin:6px 0 0;padding:0}.imqb ul+b{display:block;margin-top:12px}
.imqb li{display:flex;gap:8px 14px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:8px 0;border-top:1px solid var(--line)}
.imqb li>span:first-child{flex:1 1 260px;min-width:0;overflow-wrap:anywhere}
.imqb .btn{min-height:40px}""")
        fatti.append('controllo del marchio IMQ nella relazione materiali')
        # Archivio materiali: spunte CE e IMQ dall'elenco con Salva (codice in strumenti/spunte_materiali.js)
        o = '/* ================= salvataggio DiCo ================= */'
        html = html.replace(o, (pathlib.Path(__file__).resolve().parent / 'spunte_materiali.js').read_text(encoding='utf-8') + o)
        sost(":'<th>Componente</th><th>Modello · costruttore</th><th>Marchi</th>'}<th></th></tr>", ":`<th>Componente</th><th>Modello · costruttore</th><th class=\"mqc\"><label class=\"mqck\" title=\"Spunta o togli il CE a tutti i materiali mostrati\"><input type=\"checkbox\" id=\"mqtutti\" ${list.length&&list.every(o=>mqVal(o,'ce'))?'checked':''} ${isViewer()?'disabled':''} aria-label=\"CE a tutti i materiali mostrati\"><span>CE</span></label></th><th class=\"mqc\">IMQ</th>`}<th></th></tr>")
        sost('<div class="card tablewrap"><table class="list"><thead><tr>${col===\'clienti\'', '<div class="card tablewrap"><table class="list${isM?\' mqt\':\'\'}"><thead><tr>${col===\'clienti\'')
        sost('return `<tr class="click" data-edit="${col}:${o.id}"><td>${h(s[0])}', 'return `<tr class="click" data-edit="${col}:${o.id}"${isM?` data-mqr="${o.id}"`:\'\'}><td>${h(s[0])}')
        sost("""e altri ${g.length-3}</span>`:''}</div>`:''}</td><td>${h(s[1])}</td><td class="${col==='clienti'?'mono':''}">${h(s[2])}</td>""", """e altri ${g.length-3}</span>`:''}</div>`:''}${isM?`<div class="mqnb">${mqNota(o)}</div>`:''}</td><td>${h(s[1])}</td>${isM?mqCella(o,'ce')+mqCella(o,'imq'):`<td class="${col==='clienti'?'mono':''}">${h(s[2])}</td>`}""")
        sost("""${!list.length?`<tr><td colspan="4" class="muted">Nessun risultato.</td></tr>`:''}
    </tbody></table></div>`""", """${!list.length?`<tr><td colspan="${isM?5:4}" class="muted">Nessun risultato.</td></tr>`:''}
    </tbody></table></div>${isM?mqBarra():''}`""")
        sost("window.addEventListener('beforeunload',e=>{ if(S.dirty){", "window.addEventListener('beforeunload',e=>{ if(S.dirty||mqNum()){")
        sost("function go(v){ S.view=v; render();", "function go(v){ const mq=S.view==='materiali'&&v!=='materiali'?mqNum():0; S.view=v; render(); if(mq) toast(`Hai ${mq===1?'1 spunta non salvata':mq+' spunte non salvate'} nell’archivio materiali: torna lì per salvarle`,5000);")
        sost("body.viewer [data-dworig]{display:none!important}", """body.viewer [data-dworig]{display:none!important}
.mqck{display:inline-flex;align-items:center;gap:8px;min-height:40px;min-width:44px;padding:0 8px;border-radius:8px;border:1px solid transparent;cursor:pointer;text-transform:none;letter-spacing:0}
.mqck input{width:20px;height:20px;margin:0;flex:none}.mqck.mod{border-color:var(--warn)}
td.mqc,table.list th.mqc{text-align:center;width:76px;padding-left:4px;padding-right:4px}td .mqck span{display:none}
table.list.mqt td{vertical-align:middle}
.mqn{font-size:12.5px;margin-top:4px;color:var(--muted)}.mqn.warnline{color:var(--warn)}
.mqbar[hidden]{display:none!important}.view:has(#mqbar:not([hidden])){padding-bottom:90px}
.mqbar .btn{min-height:40px}
.actionbar.mqbar{display:flex;flex-wrap:nowrap}.actionbar.mqbar .grow{flex:1 1 auto;text-align:left}
@media (max-width:760px){.mqt thead tr{display:flex;align-items:center;gap:6px;padding:4px 12px}.mqt thead th{border:0!important;padding:0!important;width:auto!important}.mqt thead th:not(:nth-child(3)){display:none}.mqt thead .mqck span::after{content:" a tutti i materiali mostrati"}
.mqt,.mqt tbody{display:block}.mqt tbody tr{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;padding:12px;border-bottom:1px solid var(--line)}
.mqt tbody td{border:0!important;padding:0!important;overflow-wrap:anywhere}.mqt tbody td:nth-child(1),.mqt tbody td:nth-child(2),.mqt tbody td[colspan]{flex:1 0 100%}
.mqt tbody td.mqc{width:auto}.mqt td .mqck{padding-left:0}.mqt td .mqck span{display:inline}.mqt tbody td:last-child:not([colspan]){margin-left:auto}}""")
        fatti.append('spunte CE e IMQ dall’elenco dei materiali')
        # --- esportazione Excel: ricarichi R/S e costo orario M collegati a R9/S9/M9 anche nelle analisi classiche ---
        o = "  function toXlsxOrig(EJ, co, opts) {"
        sost(o, (pathlib.Path(__file__).resolve().parent / 'excel_ricarichi.js').read_text(encoding='utf-8') + o)
        LK = "const lk = cl ? legaRS(cl, v, cs, M, Mv, Kc, gR, gS, m, a) : null, vM = an && v.an && pn(v.an.M) != null && String(v.an.M).trim() !== '' ? pn(v.an.M) : null; "
        sost("if (Mv != null) P('M', m, Mv, { z: '#,##0.000000' }); else F('M', m, '$M$9', M);", LK + "if (vM != null) P('M', m, vM); else if (Mv != null && !lk.M) P('M', m, Mv, { z: '#,##0.000000' }); else F('M', m, '$M$9', M);")
        sost("if (Mv != null) { val(ws, 'M' + m, Mv);", LK + "if (vM != null) val(ws, 'M' + m, vM); else if (Mv != null && !lk.M) { val(ws, 'M' + m, Mv);")
        sost("if (cl) { P('R', m, cR, { z: '0.00####%' });", "if (lk && lk.R) { F('R', m, lk.R, lk.vR, lk.zR); F('S', m, lk.S, lk.vS, lk.zS); } else if (cl) { P('R', m, cR, { z: '0.00####%' });")
        sost("if (cl) { val(ws, 'R' + m, cR);", "if (lk && lk.R) { fx(ws, 'R' + m, lk.R, lk.vR); fx(ws, 'S' + m, lk.S, lk.vS); if (lk.zR) ws.getCell('R' + m).numFmt = lk.zR.z; if (lk.zS) ws.getCell('S' + m).numFmt = lk.zS.z; } else if (cl) { val(ws, 'R' + m, cR);")
        # pranzo: la formula sulle giornate solo se nel portale la riga è attiva, altrimenti Excel ricalcola R9/S9 diversi
        sost("isP ? `${colq}6*${RC.sq}` : isA", "isP && rw.q ? `${colq}6*${RC.sq}` : isP ? 0 : isA", 2)
        # riepilogo raggruppamenti: titoli maiuscoli lunghi interi, incidenza totale 100% (le righe sono arrotondate)
        sost("[6, 62, 9, 17, 13].forEach((w, i) =>", "[6, 82, 10, 17, 14].forEach((w, i) =>")
        sost("Math.ceil(c.t.length / 58) * 15.75)", "Math.ceil(c.t.length / 56) * 15.75)")
        sost("fx(ws, 'E' + tr, `SUM(E${f0}:E${tr - 1})`, tot ? 1 : 0);", "fx(ws, 'E' + tr, `IF(D${tr}=0,0,D${tr}/D${tr})`, tot ? 1 : 0);")
        # tariffa oraria unica 28 €/h nei valori di partenza (anche dopo "Ripristina standard originale")
        sost("c: '38' }, { id: 'm2', q: 'Operaio qualificato', c: '34' }, { id: 'm3', q: 'Operaio comune', c: '30' }", "c: '28' }, { id: 'm2', q: 'Operaio qualificato', c: '28' }, { id: 'm3', q: 'Operaio comune', c: '28' }")
        sost("rm: '20', ro: '20', prev: ''", "rm: '20', ro: '25', prev: ''")
        sost("ovLine('Ore viaggio', 'ore', '', '20', '20')", "ovLine('Ore viaggio', 'ore', '', '28', '20')")
        sost("ovLine('Ore viaggio', 'ore', '', '25', '20')", "ovLine('Ore viaggio', 'ore', '', '28', '20')")
        fatti.append('colonne M, R e S dell’Excel collegate a M9, R9 e S9')
        return html, fatti
    fatti = []
    for o, n in zip(PAL_OLD, PAL_NEW):
        k = html.count(o)
        if k: html = html.replace(o, n); fatti.append(f'palette Ottanio e Sabbia ({k})')
    if not fatti: sys.exit(f'{codice}: elenco palette non trovato, ritocco non applicato')
    if codice == 'pulsantiere':
        # Errore dell'originale: la finestra Backup usava "cavi" e "matrici" (copiati da Gestione cavi),
        # che qui non esistono, e la pagina diventava bianca. Ora mostra il numero di comandi in archivio.
        o = 'l\'archivio cavi (",cavi.length,") e le matrici (",matrici.length,")'
        n = 'l\'archivio comandi (",(cat&&cat.length)||0,")'
        if o not in html: sys.exit('pulsantiere: testo della finestra Backup non trovato')
        html = html.replace(o, n); fatti.append('correzione finestra Backup (pagina bianca)')
        # Errore dell'originale: il logo caricato nelle Impostazioni veniva salvato senza l'immagine
        # (campo "url" vuoto) e quindi non compariva nei PDF. Ora l'immagine viene salvata.
        o = 'up("pdf",v?{logo:{url:v.url,'
        if html.count(o) != 1: sys.exit('pulsantiere: salvataggio del logo non trovato')
        html = html.replace(o, 'up("pdf",v?{logo:{data:v.data||v.url,url:v.url||v.data,'); fatti.append('correzione salvataggio del logo')
    if codice in ('cavi', 'pulsantiere', 'luci'):
        # Saluto con il nome della persona (non con il nome utente: l'amministratore vedeva "Buongiorno, Admin")
        o1 = 'name=me!=null&&me.id?String(me.id)'
        o2 = 'const name = me && me.id ? String(me.id)'
        if html.count(o1) == 1: html = html.replace(o1, 'name=me!=null&&(me.nome||me.name)?String(me.nome||me.name).split(" ")[0]:me!=null&&me.id?String(me.id)')
        elif html.count(o2) == 1: html = html.replace(o2, 'const name = me && (me.nome || me.name) ? String(me.nome || me.name).split(" ")[0] : me && me.id ? String(me.id)')
        else: sys.exit(f'{codice}: saluto della Home non trovato')
        fatti.append('saluto con il nome')
    if codice in ('cavi', 'pulsantiere'):
        # Il logo ora è uno solo per tutte le app (archivio comune): aggiorno la nota sotto il logo
        o = 'Resta salvato in questo browser con le altre impostazioni.'
        if html.count(o) != 1: sys.exit(f'{codice}: nota del logo non trovata')
        html = html.replace(o, "È il logo dell'impresa, lo stesso in tutte le app."); fatti.append('nota del logo comune')
        # Errore dell'originale: nella Home "allP" (useState) era dichiarato dopo il "return" anticipato della
        # scelta del progetto: con più progetti, aprire una sezione "per progetto" rendeva la pagina bianca
        # (React: "Rendered fewer hooks than expected"). Lo stato ora è dichiarato prima del return.
        m = re.search(r',\[allP,setAllP\]=useState\((!1|false)\),PMAX=6', html)
        k = html.find('if(pick)return', html.find('function HomeView('))
        if not m or k < 0 or m.start() < k: sys.exit(f'{codice}: Home (allP) non trovata')
        html = html[:m.start()] + ',PMAX=6' + html[m.end():]
        html = html[:k] + 'const[allP,setAllP]=useState(' + m.group(1) + ');' + html[k:]
        fatti.append('correzione Home con più progetti (pagina bianca)')
    if codice in ('cavi', 'pulsantiere'):
        # Errore dell'originale: scegliendo "Elenco tasti", "Foglio di cantiere" o "Materiali" con una casa in archivio
        # si apriva la casa ma non la scheda scelta (il comando della tessera non veniva eseguito)
        for o, n, q in (('?openOrder(orders[0].id,t.mode):t.go()', '?(t.go(),openOrder(orders[0].id,t.mode)):t.go()', 1),
                        ('openOrder(ol[0].id,pick.mode)', '(pick.go&&pick.go(),openOrder(ol[0].id,pick.mode))', 1),
                        ('onClick:()=>openOrder(o.id,pick.mode)', 'onClick:()=>{pick.go&&pick.go();openOrder(o.id,pick.mode)}', 1)):
            if html.count(o) != q: sys.exit(f'{codice}: apertura della scheda scelta non trovata: ' + o)
            html = html.replace(o, n)
        fatti.append('apertura diretta della scheda scelta')
    if codice == 'luci':
        for o, n in (('Nessuna ${singular}`', '${singular === "punto luce" ? "Nessun" : "Nessuna"} ${singular}`'),
                     ('Aggiungi la prima ${singular}', 'Aggiungi ${singular === "punto luce" ? "il primo" : "la prima"} ${singular}'),
                     ('Nessuna ${singular} corrisponde', '${singular === "punto luce" ? "Nessun" : "Nessuna"} ${singular} corrisponde')):
            if html.count(o) != 1: sys.exit('luci: testo non trovato: ' + o)
            html = html.replace(o, n)
        fatti.append('testi dei punti luce')
    return html, fatti

INIZIO, FINE = '<!-- FUSARO-PONTE (inizio) -->', '<!-- FUSARO-PONTE (fine) -->'

TW_CDN = re.compile(r'<script src="https://cdn\.tailwindcss\.com/(3\.[0-9.]+)"></script>')

def tailwind_statico(codice, html, dest, root):
    """Tailwind "Play CDN" compila la grafica nel browser a ogni apertura e osserva la pagina di continuo.
    Qui la compilo una volta (stessa versione, configurazione di base) in app/<codice>/tw.css.
    Oltre alle classi scritte nel codice, includo quelle viste davvero durante l'uso (strumenti/classi_<codice>.json),
    così anche le classi composte dal programma restano."""
    m = TW_CDN.search(html)
    if not m: return html, ''
    versione = m.group(1)
    import json, subprocess, tempfile
    classi = root / 'strumenti' / f'classi_{codice}.json'
    sicure = json.loads(classi.read_text(encoding='utf-8')) if classi.exists() else []
    with tempfile.TemporaryDirectory() as d:
        d = pathlib.Path(d)
        (d / 'pagina.html').write_text(html, encoding='utf-8')
        (d / 'in.css').write_text('@tailwind base;@tailwind components;@tailwind utilities;', encoding='utf-8')
        (d / 'tailwind.config.js').write_text('module.exports=' + json.dumps({'content': [str(d / 'pagina.html')], 'safelist': sicure}) + ';', encoding='utf-8')
        r = subprocess.run(['npx', '--yes', f'tailwindcss@{versione}', '-c', str(d / 'tailwind.config.js'), '-i', str(d / 'in.css'), '-o', str(dest / 'tw.css'), '--minify'],
                           capture_output=True, text=True)
        if r.returncode != 0 or not (dest / 'tw.css').exists(): sys.exit(f'{codice}: Tailwind non compilato: {r.stderr[-400:]}')
    # Play CDN aggiunge il suo stile in fondo a <head>: metto il foglio nello stesso punto, così l'ordine delle regole non cambia
    html = html[:m.start()] + html[m.end():]
    k = html.lower().find('</head>')
    if k < 0: sys.exit(f'{codice}: </head> non trovato')
    html = html[:k] + '<link rel="stylesheet" href="tw.css">\n' + html[k:]
    return html, f'grafica Tailwind precompilata (versione {versione}, invece della compilazione nel browser)'

def importa(codice, sorgente):
    root = pathlib.Path(__file__).resolve().parent.parent
    html = pathlib.Path(sorgente).read_bytes().decode('utf-8')  # byte per byte, senza toccare gli a capo
    html = re.sub(re.escape(INIZIO) + r'.*?' + re.escape(FINE) + r'\n?', '', html, flags=re.S)  # se già importato
    sha = hashlib.sha256(html.encode('utf-8')).hexdigest()
    c = APP[codice]
    ponte = (f"{INIZIO}\n<script>window.FZ_PONTE={{app:'{codice}',utenti:'{c['utenti']}',sessione:'{c['sessione']}'}};</script>\n"
             f"<script src=\"../../shared/config.js\"></script>\n<script src=\"../../shared/ponte.js\"></script>\n{FINE}\n")
    m = re.search(r'<head[^>]*>', html, re.I)
    if not m: sys.exit('Nessun <head> nel file')
    html2, fatti = ritocchi(codice, html)
    m = re.search(r'<head[^>]*>', html2, re.I)
    out = html2[:m.end()] + '\n' + ponte + html2[m.end():]
    dest = root / 'app' / codice
    dest.mkdir(parents=True, exist_ok=True)
    out, tw = tailwind_statico(codice, out, dest, root)
    if tw: fatti.append(tw)
    (dest / 'index.html').write_bytes(out.encode('utf-8'))
    (dest / 'ORIGINE.txt').write_text(
        f"Copia identica dell'artefatto originale, importata il {datetime.date.today():%d/%m/%Y}.\n"
        f"SHA-256 del codice originale (senza le righe del ponte): {sha}\n"
        f"Dimensione originale: {len(html.encode('utf-8'))} byte\n"
        f"Ritocchi all'interfaccia (nessuno a formule e calcoli): {', '.join(fatti) or 'nessuno'}\n", encoding='utf-8')
    print(f'{codice}: importato ({len(html)//1024} KB), sha256 {sha[:16]}…')

if __name__ == '__main__':
    importa(sys.argv[1], sys.argv[2])
