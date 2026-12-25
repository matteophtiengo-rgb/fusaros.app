"""Correzioni del controllo del 25/12/2026, riapplicate a ogni importazione (chiamate da importa_app.py).
Ogni punto è legato all'ID del rapporto. Se un testo non si trova più, l'importazione si ferma.
C05 (formule di corto circuito di Quadri BT) e C15 (arrotondamento del costo materiali) NON sono toccati."""
import re, sys

LIBRERIE = {   # C28: copie locali, stessa versione usata dagli artefatti (shared/vendor/VERSIONI.md)
    r'https://cdnjs\.cloudflare\.com/ajax/libs/exceljs/4\.4\.0/exceljs\.min\.js': 'exceljs.min.js',
    r'https://cdnjs\.cloudflare\.com/ajax/libs/jspdf-autotable/3\.8\.2/jspdf\.plugin\.autotable\.min\.js': 'jspdf.plugin.autotable.min.js',
    r'https://cdnjs\.cloudflare\.com/ajax/libs/jspdf/2\.5\.1/jspdf\.umd\.min\.js': 'jspdf.umd.min.js',
    r'https://cdnjs\.cloudflare\.com/ajax/libs/jszip/3\.10\.1/jszip\.min\.js': 'jszip.min.js',
    r'https://(?:cdnjs\.cloudflare\.com/ajax/libs/pdf-lib/1\.17\.1|unpkg\.com/pdf-lib@1\.17\.1/dist)/pdf-lib\.min\.js': 'pdf-lib.min.js',
    r'https://cdnjs\.cloudflare\.com/ajax/libs/pdf\.js/(?:3\.11\.174|\$\{PDFJS_V\})/pdf\.min\.js': 'pdf.min.js',
    r'https://cdnjs\.cloudflare\.com/ajax/libs/pdf\.js/(?:3\.11\.174|\$\{PDFJS_V\})/pdf\.worker\.min\.js': 'pdf.worker.min.js',
    r'https://cdnjs\.cloudflare\.com/ajax/libs/react-dom/18\.3\.1/umd/react-dom\.production\.min\.js': 'react-dom.production.min.js',
    r'https://cdnjs\.cloudflare\.com/ajax/libs/react/18\.3\.1/umd/react\.production\.min\.js': 'react.production.min.js',
    r'https://cdnjs\.cloudflare\.com/ajax/libs/three\.js/r128/three\.min\.js': 'three.min.js',
    r'https://cdn\.jsdelivr\.net/npm/three@0\.128\.0/examples/js/controls/OrbitControls\.js': 'OrbitControls.js',
    r'https://cdnjs\.cloudflare\.com/ajax/libs/xlsx/0\.18\.5/xlsx\.full\.min\.js': 'xlsx.full.min.js',
    r'https://unpkg\.com/lucide-react@0\.383\.0/dist/umd/lucide-react\.min\.js': 'lucide-react.min.js',
}

def correggi(codice, html):
    fatti = []
    def s(o, n, quante=1, cosa=''):
        nonlocal html
        if html.count(o) != quante: sys.exit(f'{codice}: correzione non applicabile ({html.count(o)} volte invece di {quante}): {o[:90]}')
        html = html.replace(o, n)
        if cosa: fatti.append(cosa)

    for url, f in LIBRERIE.items():
        html = re.sub(url, '../../shared/vendor/' + f, html)
    resta = [u for u in re.findall(r'https://(?:cdnjs|cdn|unpkg)[^"\'`\s)]+\.js', html) if 'tailwindcss' not in u]
    if resta: sys.exit(f'{codice}: librerie ancora esterne: {resta}')
    fatti.append('librerie copiate nel sito (C28)')

    if codice == 'commesse':
        # ---- C01 salvataggio con controllo di versione (la fa il ponte: qui passo la versione di partenza)
        s("async function putDoc(col,obj){\n", """/* dopo un salvataggio la scheda aperta riparte dalla versione salvata; se il ponte ha unito le modifiche di un altro, si ricarica */
function fzRiprendi(ed,out){ if(!ed||!out) return; if(S.fzUniti&&S.fzUniti.has(out.id)){ S.fzUniti.delete(out.id); const v=JSON.parse(JSON.stringify(out)); Object.keys(ed).forEach(k=>delete ed[k]); Object.assign(ed,v); S.dirty=false; render(); } else ed.updatedAt=out.updatedAt; }
async function putDoc(col,obj,opz){
""")
        s("if(S.mode==='db'){ await BASE.collection(col).doc(id).set(JSON.parse(JSON.stringify(o))); }\n  const i=S.data[col]",
          """if(S.mode==='db'){ const base=obj.updatedAt; const rz=await BASE.collection(col).doc(id).set(JSON.parse(JSON.stringify(o)),{...(opz||{}),base});
    if(rz&&rz.unito){ Object.keys(o).forEach(k=>delete o[k]); Object.assign(o,rz.unito); delete o.id; (S.fzUniti=S.fzUniti||new Set()).add(id);
      if(col==='computi'&&o.capitoli){ try{ const t=Computi.calc(o); if(t.tot!==o.tot){ o.tot=t.tot; o.nvoci=t.nvoci; await BASE.collection(col).doc(id).set(JSON.parse(JSON.stringify(o)),{base:o.updatedAt}); } }catch(e){ console.error(e); } } } }
  const i=S.data[col]""")
        s("const out=await putDoc('cabine',c); S.cbedit.id=out.id;", "const out=await putDoc('cabine',c); S.cbedit.id=out.id; fzRiprendi(S.cbedit,out);")
        s("const out=await putDoc('manuali',m); S.muedit.id=out.id;", "const out=await putDoc('manuali',m); S.muedit.id=out.id; fzRiprendi(S.muedit,out);")
        s("const out=await putDoc('quadri',q); S.qedit.id=out.id;", "const out=await putDoc('quadri',q); S.qedit.id=out.id; fzRiprendi(S.qedit,out);")
        s("if(!p){ S.editing.id=out.id; S.dirty=false;", "if(!p){ S.editing.id=out.id; fzRiprendi(S.editing,out); S.dirty=false;")
        s("S.coedit={...d,id:x.id,", "S.coedit={...d,id:x.id,_ver:x.updatedAt,")
        s("try{ const rec=coRecord();", "try{ const rec=coRecord(); if(c.id&&c._ver) rec.updatedAt=c._ver;")
        s("const out=await putDoc('computi',rec); c.id=out.id; c.imp=null;", "const out=await putDoc('computi',rec); c.id=out.id; c.imp=null; c._ver=out.updatedAt; const unito=!!(S.fzUniti&&S.fzUniti.delete(out.id));")
        s("(p.vars.length===1?' variante':' varianti'):''));\n", "(p.vars.length===1?' variante':' varianti'):''));\n    if(unito&&S.view==='coedit'&&CO()===c){ const ap=c.open; const av=c.av; openCoEditor(byId('computi',out.id)||out); CO().open=ap||{}; rerenderEditor(); if(av) toast('Computo aggiornato con le modifiche dell’altro utente: riapri la variante',5000); }\n")
        fatti.append('salvataggi contemporanei senza perdite (C01)')

        # ---- C06 numero della DiCo assegnato dal database
        s("function nextNum(st=SET()){\n  const y=String(new Date().getFullYear()); let max=0;\n  S.data.dico.forEach(d=>{ const t=String(d.values?.dico_num||'');",
          "function nextNum(st=SET(),usati){\n  const y=String(new Date().getFullYear()); let max=0;\n  [...S.data.dico,...(usati||[]).map(x=>({values:{dico_num:x}}))].forEach(d=>{ const t=String(d.values?.dico_num||'');")
        s("  const out=await putDoc('dico',d); S.editing.id=out.id; S.editing._at=Date.now(); S.dirty=false;",
          """  // numero progressivo: lo conferma il database, così due persone non prendono lo stesso
  const auto=!d.id&&!d.numManual&&!(SET().numFmt==='job'&&String(d.values.job||'').trim()); let out;
  for(let i=0;;i++){ try{ out=await putDoc('dico',d,auto?{unico:'values.dico_num'}:null); break; }
    catch(e){ if(e.code!=='numero'||i>9){ toast('Non salvata: '+(e.message||e),7000); return null; } const n0=d.values.dico_num; d.values._prog=nextNum(SET(),e.usati); updateNum(d); toast(`Il numero ${n0} è stato appena usato da un altro utente: assegnato ${d.values.dico_num}`,6000); } }
  S.editing.id=out.id; fzRiprendi(S.editing,out); S.editing._at=Date.now(); S.dirty=false;""", cosa='numero della DiCo unico (C06)')
        # l'unione ora la fa il ponte: niente più domanda "salvando sostituisci le sue modifiche"
        i = html.index("  if(d.id){ const cur=byId('dico',d.id); if(cur&&d._at&&(cur.updatedAt||0)>d._at+1000"); j = html.index("return null; } }\n", i) + len("return null; } }\n")
        html = html[:i] + html[j:]

        # ---- C07 niente limite interno di sessioni: gli accessi li gestisce il portale
        s("const sessMax=(role)=>role==='admin'?3:2;", "const sessMax=()=>Infinity;")
        s("async function sessEnsure(){ if(S.mode!=='db'||!S.me||!SESSC) return; const r=await sessRegister(S.me,S.sid||sessLocalSid()); if(!r.ok){",
          "async function sessEnsure(){ if(S.mode!=='db'||!S.me||!SESSC) return; let r; try{ r=await sessRegister(S.me,S.sid||sessLocalSid()); }catch(e){ return; } if(!r.ok){")
        i = html.index("  if(gap>SESS_TTL){ await sessEnsure(); return; }\n"); j = html.index("}catch(e){} }\nsetInterval(sessBeat", i)
        html = html[:i] + "  await sessEnsure(); " + html[j:]
        s("<span class=\"muted\">massimo ${sessMax('admin')} per l’amministratore, ${sessMax('editor')} per gli altri · si liberano da sole dopo 3 minuti di inattività</span>", "<span class=\"muted\">chi ha Commesse aperto adesso · per togliere un accesso: pagina iniziale › Utenti e permessi</span>")
        s("${x.id===S.sid?'':`<button class=\"btn sm danger\" data-act=\"sessend\" data-sid=\"${h(x.id)}\">Disconnetti</button>`}", "", cosa='nessun limite interno di sessioni (C07)')

        # ---- C12 nuovo lavoro con numero proposto
        s("<h1>Lavori</h1><p>Tutti i documenti raggruppati per numero di lavoro: dichiarazioni, quadri CE, piani di manutenzione, manuali d’uso, cabine e computi.</p></div></div>",
          "<h1>Lavori</h1><p>Tutti i documenti raggruppati per numero di lavoro: dichiarazioni, quadri CE, piani di manutenzione, manuali d’uso, cabine e computi.</p></div>${isViewer()?'':'<button class=\"btn primary\" data-lnuovo=\"1\">+ Nuovo lavoro</button>'}</div>")
        s("function askJobName(key){", """/* prossimo numero: stesso stile dell'ultimo lavoro dell'anno (es. C26181 -> C26182 oppure 26166 -> 26167); se non ce ne sono: C + anno + 000 */
function prossimoLavoro(anche){ const yy=String(new Date().getFullYear()).slice(2); const V=[...jobFolders().map(f=>f.key),...(S.data.lavori||[]).map(l=>jobKey(l.job)),...(anche||[])].map(k=>/^(C?)(\\d{2})(\\d{3,4})$/.exec(k||'')).filter(m=>m&&m[2]===yy);
  if(!V.length) return 'C'+yy+'000'; const u=V.sort((a,b)=>(+b[3])-(+a[3]))[0]; return u[1]+yy+String(+u[3]+1).padStart(u[3].length,'0'); }
function nuovoLavoro(){ const layer=$('#layer'); const clienti=[...S.data.clienti].sort((a,b)=>String(a.nome||'').localeCompare(String(b.nome||''),'it'));
  layer.innerHTML=`<div class="scrim" role="dialog" aria-modal="true" aria-labelledby="nl-t"><form class="modal" id="nlform" style="width:min(520px,100%)"><header><h2 id="nl-t">Nuovo lavoro</h2><button type="button" class="btn ghost" data-close aria-label="Chiudi">✕</button></header>
   <div class="mbody"><div class="grid"><div class="fld s4"><label for="nl-n">N. lavoro</label><input type="text" id="nl-n" value="${h(prossimoLavoro())}" autocomplete="off" required></div><div class="fld s8"><label for="nl-c">Cliente</label><select id="nl-c"><option value="">—</option>${clienti.map(c=>`<option value="${h(c.id)}">${h(c.nome||'')}</option>`).join('')}</select></div>
   <div class="fld s12"><label for="nl-d">Descrizione</label><input type="text" id="nl-d" autocomplete="off" placeholder="es. Impianto elettrico villa Rossi"></div></div><p class="hint">Il numero è proposto in automatico, si può cambiare. Se un altro utente lo usa nello stesso momento, viene proposto il successivo.</p></div>
   <footer><button type="button" class="btn" data-close>Annulla</button><button class="btn primary" type="submit">Crea lavoro</button></footer></form></div>`;
  layer.onclick=e=>{ if(e.target.closest('[data-close]')||e.target.classList.contains('scrim')) layer.innerHTML=''; };
  $('#nlform',layer).onsubmit=async e=>{ e.preventDefault(); const key=jobKey($('#nl-n',layer).value); if(!key) return;
    const usato=()=>{ toast(`Il lavoro ${key} esiste già: ti propongo il numero successivo`,5000); $('#nl-n',layer).value=prossimoLavoro([key]); };
    if(jobFolders().some(f=>f.key===key)||S.data.lavori.some(l=>jobKey(l.job)===key)) return usato();
    try{ await putDoc('lavori',{id:jobId(key),job:key,descr:$('#nl-d',layer).value.trim(),clienteId:$('#nl-c',layer).value||''},{nuovo:true}); }catch(x){ if(x.code==='numero') return usato(); toast('Non creato: '+(x.message||x),6000); return; }
    layer.innerHTML=''; S.lopen=S.lopen||{}; S.lopen[key]=true; toast('Lavoro '+key+' creato'); render(); };
  setTimeout(()=>$('#nl-d',layer)?.focus(),30); }
document.addEventListener('click',e=>{ if(e.target.closest('[data-lnuovo]')&&!isViewer()) nuovoLavoro(); });
function askJobName(key){""", cosa='nuovo lavoro con numero proposto (C12)')

        # ---- C16 il prezzo con più di 2 decimali si stampa intero
        s("[T]:{t:fmt2(r.p),al:'right'},[U]:{t:fmt2(r.imp),al:'right'}});\n        row(rh,{}); row(rh,{}); } }", "[T]:{t:Math.abs(r.p*100-Math.round(r.p*100))>1e-6?Number(r.p).toLocaleString('it-IT',{minimumFractionDigits:2,maximumFractionDigits:5}):fmt2(r.p),al:'right'},[U]:{t:fmt2(r.imp),al:'right'}});\n        row(rh,{}); row(rh,{}); } }", cosa='prezzo del PDF con tutti i decimali (C16)')
        # ---- C17 limiti del riepilogo
        s("if(t.dataset.riep){ c.riep[t.dataset.riep]=t.value;", "if(t.dataset.riep){ const n=Computi.pn(t.value), k0=t.dataset.riep; if(n!=null&&(n<0||(k0!=='sic'&&n>100))){ t.value=c.riep[k0]||''; toast(k0==='sic'?'Gli oneri della sicurezza non possono essere negativi':`${k0==='iva'?'L’IVA':'Il ribasso'} va da 0 a 100 %`,4000); } if(/^\\s*[-−]/.test(t.value)){ t.value=t.value.replace(/^\\s*[-−]\\s*/,''); toast('Scrivi il valore senza il segno meno',3500); } c.riep[k0]=t.value;", cosa='ribasso e IVA da 0 a 100 % (C17)')
        # ---- C21 spunte della DiCo da mettere a mano
        s("d_norme:true, d_comp:true, d_contr:true, ao_rel:true, ao_schema:true, ao_cert:true, af_istr:true };", "d_norme:true, d_comp:true, ao_rel:true, af_istr:true };")
        s("  if(c.d_contr&&!(d.verifiche", "  if(!c.d_contr) add('Controllo dell’impianto con esito positivo: da spuntare dopo le verifiche','s-dich');\n  if(!c.ao_schema) add('Schema dell’impianto: da spuntare quando è allegato','s-all');\n  if(!c.ao_cert) add('Certificato dei requisiti dell’impresa: da spuntare quando è allegato','s-all');\n  if(c.d_contr&&!(d.verifiche", cosa='spunte di controllo e allegati da mettere a mano (C21)')
        # ---- C22 IMQ solo dove è stato verificato
        s("['Tubo corrugato flessibile','CTA','Inset',1,1],['Cavo unipolare','FS17','Vari',1,0],['Cavo multipolare','FG16OR16','Vari',1,1],['Apparecchi di comando serie civile','Plana','Vimar',1,1],['Interruttore magnetotermico differenziale','DS201','ABB',1,1],['Lampada di emergenza','Exiway LED','Schneider Electric',1,1]",
          "['Tubo corrugato flessibile','CTA','Inset',1,0],['Cavo unipolare','FS17','Vari',1,0],['Cavo multipolare','FG16OR16','Vari',1,0],['Apparecchi di comando serie civile','Plana','Vimar',1,0],['Interruttore magnetotermico differenziale','DS201','ABB',1,0],['Lampada di emergenza','Exiway LED','Schneider Electric',1,0]", cosa='IMQ non spuntato nei materiali di esempio (C22)')
        # ---- C26 "La mia impresa" la modifica solo l'amministratore
        s("const permFor=(u,sec)=>{ if(!u) return 'edit'; const r=roleOf(u); if(r==='admin') return 'edit';", "const permFor=(u,sec)=>{ if(!u) return 'edit'; const r=roleOf(u); if(r==='admin') return 'edit'; if(sec==='impresa') return r==='external'?'none':'view';")
        s("async function saveImpresa(o){\n", "async function saveImpresa(o){\n  if(S.mode==='db'&&!isAdmin()){ toast('I dati dell’impresa li modifica solo un amministratore'); return; }\n")
        s("function viewImpresa(){\n", "function viewImpresa(){ const H=viewImpresa0(); if(S.mode!=='db'||isAdmin()) return H; return H.replace(/<(input|select|textarea|button)\\b/g,'<$1 disabled').replace('Questi dati compaiono in ogni nuova dichiarazione. Puoi sempre modificarli nella singola DiCo.','Sola consultazione: questi dati li modifica un amministratore. Nella singola DiCo si possono comunque cambiare.'); }\nfunction viewImpresa0(){\n", cosa='La mia impresa modificabile solo dall’amministratore (C26)')
        # ---- C32 testo del backup
        s("viene fatta dall’attività pianificata e, se questa non è riuscita, dal primo utente che apre l’app dopo quell’ora", "nel portale la fa il primo utente (non in sola lettura) che apre Commesse dopo quell’ora; se nessuno apre l’app, quel giorno la copia non c’è", cosa='testo del backup vero nel portale (C32)')
        # ---- Backup unico: niente copie e promemoria della singola app (l'automatico qui non partiva mai: usava un blocco
        # dell'artefatto, "acquire", che nel portale non esiste). Fuori dal portale resta tutto com'era
        s("function bkMaybe(){ if(bkTimer||bkBusy) return;", "function bkMaybe(){ if(window.fzBackupUnico||bkTimer||bkBusy) return;")
        s("function bkBanner(){ if(!pcDue()||S.bkSnooze) return '';", "function bkBanner(){ if(window.fzBackupUnico||!pcDue()||S.bkSnooze) return '';")
        s("function newsBanner(){ if(!S.me||", "function newsBanner(){ if(window.fzBackupUnico||!S.me||", cosa='backup unico dalla pagina iniziale, senza avvisi della singola app')
        # ---- C27 errori leggibili
        html = html.replace("toast('Salvataggio non riuscito: '+(e&&e.message||e),7000)", "toast('Non salvato. '+(e&&e.message||e),8000)")

    if codice == 'fv':
        # ---- C23 chiusura entro 0,7 s: avviso e salvataggio immediato
        s("  timers[id]=setTimeout(()=>flush(col,id),700);\n}", "  inSospeso[id]=col;timers[id]=setTimeout(()=>flush(col,id),700);\n}\nconst inSospeso={};\nfunction salvaSubito(){Object.entries(inSospeso).forEach(([id,col])=>{if(S.dirty[id]&&!writing[id]){clearTimeout(timers[id]);flush(col,id)}})}\nwindow.fzOccupata=()=>Object.values(S.dirty).some(Boolean)||Object.values(writing).some(Boolean);window.fzSalvaSubito=salvaSubito;\ndocument.addEventListener('visibilitychange',()=>{if(document.hidden)salvaSubito()});\nwindow.addEventListener('pagehide',salvaSubito);", cosa='salvataggio immediato alla chiusura (C23)')
        # ---- C03 senza permesso la sezione Credenziali non si apre nemmeno dall'indirizzo
        s('Il backup contiene impianti, cantieri, clienti, catalogo, credenziali e impostazioni', 'Il backup contiene impianti, cantieri, clienti, catalogo, ${canMod("credenziali")?"credenziali ":""}e impostazioni')

    if codice == 'cavi':
        s('PDF_MAP={"\\u2212":"-"', 'PDF_MAP={"\\u0394":"delta ","\\u2212":"-"')
        s('pdfSafe=s=>Array.from(String(s!=null?s:""))', 'pdfSafe=s=>Array.from(String(s!=null?s:"").replace(/\\u0394u/g,"c.d.t."))', cosa='caduta di tensione leggibile nel PDF (C18)')
        s('rx:c.d/4', 'rx:(+c.d||+c.r*2||0)/4', cosa='disegno delle canaline senza errori (C34)')
        # ---- C20 nuova linea dichiarata come esempio
        s('mode!=="copy"&&normEdit(e,"Q31","Nuova linea")', 'mode!=="copy"&&normEdit(e,"Q31","ESEMPIO - cambia potenza, lunghezza e cavo")', cosa='nuova linea di Quadri BT marcata come esempio (C20)')
        s('{t:"kv",items:[["Sistema",q.sist==="1F"?"Monofase 230 V (1F+N)"', '{t:"kv",items:[...(window.fzAzienda&&window.fzAzienda()?[["Azienda",window.fzAzienda()]]:[]),["Sistema",q.sist==="1F"?"Monofase 230 V (1F+N)"', cosa='azienda nella relazione dello Schema quadro (C19)')
    if codice in ('cavi', 'pulsantiere'):
        html, n = re.subn(r'(h2?)<6\?"Buonanotte":', r'\1<5?"Buonasera":', html)
        if n != 1: sys.exit(f'{codice}: saluto non trovato')
        fatti.append('stesso saluto in tutte le app (C36)')
    if codice == 'luci':
        # ---- C37 dove finisce l'indirizzo
        s('h("span", { className: "text-[12px] mute" }, "CAP e comune")', 'h("span", { className: "text-[12px] mute" }, "CAP e comune (la ricerca lo invia a OpenStreetMap)")', cosa='nota sulla ricerca della località (C37)')
        s('hr < 5 ? "Buonanotte"', 'hr < 5 ? "Buonasera"', cosa='stesso saluto in tutte le app (C36)')
    return html, fatti
