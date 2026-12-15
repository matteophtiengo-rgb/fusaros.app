/* Materiali Metel da Excel nel computo.
   Tracciato: una riga per articolo con Sigla (marca Metel), Codice articolo, Quantità, U.M., Descrizione;
   facoltativi Capitolo, Quadro, Note. Ogni foglio con queste colonne è un elenco (es. un quadro).
   - Dal computo («Materiali Metel da Excel…»): crea voci con l'analisi a componenti (una per foglio,
     una per capitolo del foglio o una per articolo).
   - Dall'analisi di una voce («Importa Excel Metel»): aggiunge gli articoli ai componenti della voce.
   Prezzo = netto Metel: prima il listino Metel dell'app, poi il catalogo Metel (codice con la sigla indicata,
   poi lo stesso codice articolo in qualsiasi marca: la sigla nel file può differire, es. SCH invece di SNR). */
const MX_NORM=s=>String(s==null?'':s).toUpperCase().replace(/[^A-Z0-9]/g,'');
const MX_NUM=v=>{ if(typeof v==='number') return v; const n=Computi.pn(String(v||'').trim()); return n==null?null:n; };
function mxColonne(r){ const k={}; r.forEach((c,i)=>{ const s=String(c||'').trim().toLowerCase(); if(!s) return;
  if(k.cod==null&&/codice|articolo|^cod\.?$/.test(s)&&!/sigla/.test(s)) k.cod=i;
  else if(k.sig==null&&/sigla|marca|produttore|metel/.test(s)) k.sig=i;
  else if(k.q==null&&/^q|quantit|qt[aà]/.test(s)&&!/quadro/.test(s)) k.q=i;
  else if(k.um==null&&/^u\.?\s?m\.?$|unit/.test(s)) k.um=i;
  else if(k.d==null&&/descriz|denominaz/.test(s)) k.d=i;
  else if(k.cap==null&&/capitolo|gruppo|sezione/.test(s)) k.cap=i;
  else if(k.qd==null&&/quadro/.test(s)) k.qd=i;
  else if(k.nt==null&&/note/.test(s)) k.nt=i; });
  return k.cod!=null&&k.q!=null?k:null; }
async function mxLeggi(file){ const X=await loadXlsxLib(); const wb=X.read(new Uint8Array(await file.arrayBuffer()),{type:'array'}); const fogli=[];
  for(const nome of wb.SheetNames){ const rows=X.utils.sheet_to_json(wb.Sheets[nome],{header:1,defval:'',raw:true}); let hi=-1,k=null;
    for(let i=0;i<Math.min(rows.length,15)&&!k;i++){ k=mxColonne(rows[i]); if(k) hi=i; } if(!k) continue;
    const art=[]; for(const r of rows.slice(hi+1)){ const cod=String(r[k.cod]||'').trim(), q=MX_NUM(r[k.q]); if(!cod||!(q>0)) continue;
      const g=x=>x==null?'':String(r[x]==null?'':r[x]).replace(/\s+/g,' ').trim();
      art.push({sig:g(k.sig).toUpperCase(),cod,q,um:(g(k.um)||'pz').toLowerCase(),d:g(k.d),cap:g(k.cap),qd:g(k.qd),nt:g(k.nt)}); }
    if(art.length) fogli.push({nome,titolo:(/^(sheet|foglio)\s*\d*$/i.test(nome)?file.name.replace(/\.[^.]+$/,''):nome).replace(/_/g,' ').replace(/\s+/g,' ').trim(),art,cap:k.cap!=null}); }
  return fogli; }
/* prezzi netti: Map(chiave sig|cod -> {cod,c,sig,dubbio}) */
async function mxPrezzi(art,prog){ const out=new Map(), key=a=>a.sig+'|'+MX_NORM(a.cod), resta=()=>art.filter(a=>!out.has(key(a)));
  const met=S.data.listino.filter(y=>lsReg(y)===LS_MET&&Computi.pn(y.costo)>0);
  for(const a of art){ const n=MX_NORM(a.cod); if(!n) continue; const c=met.filter(y=>{ const z=MX_NORM(y.cod); return z===MX_NORM(a.sig)+n||(z.length===n.length+3&&z.endsWith(n)); });
    const y=c.find(y=>MX_NORM(y.cod)===MX_NORM(a.sig)+n)||c[0]; if(y) out.set(key(a),{cod:y.cod,c:Computi.pn(y.costo),fonte:'listino Metel',dubbio:c.length>1&&MX_NORM(y.cod)!==MX_NORM(a.sig)+n}); }
  if(!window.fzMetel) return out;
  try{ const vuoti=[...new Set(resta().map(a=>a.sig+String(a.cod).trim().toUpperCase()))]; if(vuoti.length){ prog&&prog('Cerco i codici nel catalogo Metel…');
      (await window.fzMetel.perCodici(vuoti)).forEach(l=>{ const r=catRec(l); resta().forEach(a=>{ if(MX_NORM(a.sig+a.cod)===MX_NORM(r.cod)&&Computi.pn(r.costo)>0) out.set(key(a),{cod:r.cod,c:Computi.pn(r.costo),fonte:'catalogo Metel'}); }); }); } }catch(e){}
  /* stesso codice articolo con un'altra sigla: una sola richiesta indicizzata (niente ricerca testuale, che sui codici assenti è lenta) */
  const pref=a=>{ const n=MX_NORM(a.cod); return !a.sig&&/^[A-Z]{3}/.test(n)&&n.length>6?n.slice(0,3):MX_NORM(a.sig); };
  const artDi=a=>{ const n=MX_NORM(a.cod); return !a.sig&&/^[A-Z]{3}/.test(n)&&n.length>6?[n,n.slice(3)]:[n]; };
  const mancano=resta(); if(mancano.length&&window.fzMetel.perArticoli){ prog&&prog('Cerco gli articoli in tutte le marche…');
    let righe=[]; try{ righe=(await window.fzMetel.perArticoli([...new Set(mancano.flatMap(artDi))])).map(catRec).filter(r=>Computi.pn(r.costo)>0); }catch(e){}
    mancano.forEach(a=>{ const cand=artDi(a), ok=righe.filter(r=>cand.includes(MX_NORM(r.cod).slice(3))); if(!ok.length) return; const s=pref(a), r=ok.find(r=>MX_NORM(r.cod).slice(0,3)===s)||ok[0];
      out.set(key(a),{cod:r.cod,c:Computi.pn(r.costo),fonte:'catalogo Metel',sig:r.sig,dubbio:MX_NORM(r.cod).slice(0,3)!==s}); }); }
  return out; }
const mxEur=n=>n==null?'—':n.toLocaleString('it-IT',{minimumFractionDigits:2,maximumFractionDigits:2})+' €';
function mxComp(a,p,qq){ return {id:Computi.nid(),cod:p?p.cod:(a.sig+a.cod),d:a.d||a.cod,um:a.um||'pz',q:String(qq==null?a.q:qq).replace('.',','),c:p?String(p.c).replace('.',','):'',min:''}; }
async function mxApri(file,vid){ const layer=document.getElementById('layer'); if(!layer) return; const c=CO(); if(!c) return;
  let fogli; try{ fogli=await mxLeggi(file); }catch(e){ toast('Non riesco a leggere il file (serve un .xlsx con le colonne Sigla, Codice e Quantità)',5000); return; }
  if(!fogli.length){ toast('Non trovo fogli con le colonne Codice e Quantità',5000); return; }
  const chiudi=()=>{ layer.innerHTML=''; if(vid) coAnModal(); };
  const conCap=fogli.some(f=>f.cap); const def=new Set(fogli.filter(f=>!conCap||f.cap).map(f=>f.nome));
  const base=file.name.replace(/\.[^.]+$/,'').replace(/[_]+/g,' ').trim();
  const modi=vid?'':`<fieldset class="mxmodi"><legend>Come creare le voci</legend>
    <label><input type="radio" name="mxm" value="foglio" checked> Una voce per foglio (es. un quadro), con tutti gli articoli nell’analisi</label>
    ${conCap?'<label><input type="radio" name="mxm" value="cap"> Un capitolo per foglio e una voce per ogni suo capitolo</label>':''}
    <label><input type="radio" name="mxm" value="art"> Un capitolo per foglio e una voce per ogni articolo</label></fieldset>`;
  layer.innerHTML=`<div class="scrim" role="dialog" aria-modal="true" aria-label="Materiali Metel da Excel"><div class="modal mxmodal"><header><h2 style="margin:0">Materiali Metel da Excel</h2><button class="btn ghost" data-mx="no">Annulla</button></header>
    <div class="mxcorpo"><p class="muted" style="margin:0 0 10px">${h(file.name)} · ${vid?'gli articoli si aggiungono ai componenti dell’analisi di questa voce':'le voci si aggiungono in fondo al computo'}. Prezzo: netto Metel.</p>
    <fieldset class="mxfogli"><legend>Fogli da importare</legend>${fogli.map(f=>`<label><input type="checkbox" data-mxf="${h(f.nome)}" ${def.has(f.nome)?'checked':''}> ${h(f.titolo)} <span class="muted">· ${f.art.length} articoli</span></label>`).join('')}
    ${fogli.length>1&&conCap?'<p class="hint" style="margin:6px 0 0">I fogli senza capitoli (es. «Unico») di solito ripetono gli altri: non sono selezionati per non contare due volte.</p>':''}</fieldset>${modi}
    <div id="mxesito"></div></div>
    <div class="actionbar"><span class="grow" id="mxstato"></span><button class="btn primary" data-mx="cerca">Cerca i prezzi</button></div></div></div>`;
  let prezzi=null, scelti=[];
  const sel=()=>fogli.filter(f=>layer.querySelector(`[data-mxf="${CSS.escape(f.nome)}"]`)?.checked);
  layer.onclick=async e=>{ const b=e.target.closest('[data-mx]'); if(!b){ if(e.target.classList.contains('scrim')) chiudi(); return; } const a=b.dataset.mx;
    if(a==='no'){ chiudi(); return; }
    if(a==='cerca'){ scelti=sel(); if(!scelti.length){ toast('Scegli almeno un foglio'); return; } b.disabled=true; const st=document.getElementById('mxstato');
      prezzi=await mxPrezzi(scelti.flatMap(f=>f.art),t=>{ st.textContent=t; }); st.textContent='';
      const tutti=scelti.flatMap(f=>f.art), key=x=>x.sig+'|'+MX_NORM(x.cod); const no=tutti.filter(x=>!prezzi.has(key(x))), dub=tutti.filter(x=>prezzi.get(key(x))?.dubbio);
      const tot=tutti.reduce((s,x)=>{ const p=prezzi.get(key(x)); return s+(p?p.c*x.q:0); },0);
      document.getElementById('mxesito').innerHTML=`<div class="mxriep"><b>${tutti.length-no.length} articoli su ${tutti.length}</b> con prezzo · materiali ${mxEur(Math.round(tot*100)/100)} (netto, prima dei ricarichi)</div>
        ${no.length?`<details open class="mxno"><summary>${no.length} senza prezzo: entrano con il prezzo vuoto, da completare</summary><ul>${[...new Map(no.map(x=>[key(x),x])).values()].map(x=>`<li><b>${h(x.sig)} ${h(x.cod)}</b> <span class="muted">${h(x.d)}</span></li>`).join('')}</ul></details>`:''}
        ${dub.length?`<details class="mxno"><summary>${dub.length} trovati con un’altra sigla: controlla</summary><ul>${dub.map(x=>{ const p=prezzi.get(key(x)); return `<li><b>${h(x.sig)} ${h(x.cod)}</b> → ${h(p.cod)} · ${mxEur(p.c)}</li>`; }).join('')}</ul></details>`:''}`;
      b.textContent='Importa'; b.dataset.mx='ok'; b.disabled=false; return; }
    if(a==='ok'){ const key=x=>x.sig+'|'+MX_NORM(x.cod), P=x=>prezzi.get(key(x)); let n=0;
      if(vid){ coStruct(()=>{ const f=coFind(vid); if(!f) return; const v=f.v; if(!v.an||v.an.mode!=='comp'){ v.an={on:true,mode:'comp',mo:[],mat:[],nol:[],comp:[...((v.an&&v.an.comp)||[])]}; v.fix=0; delete v.pz; } v.an.on=true;
          scelti.forEach(fg=>fg.art.forEach(x=>{ v.an.comp.push(mxComp(x,P(x))); n++; })); });
        layer.innerHTML=''; coAnModal(); toast(n+' articoli aggiunti all’analisi',4000); return; }
      const modo=(layer.querySelector('[name="mxm"]:checked')||{}).value||'foglio';
      const voceAn=(desc,arts,q,um,cod)=>({...Computi.blankVoce(),cod:cod||'',desc,um:um||'cad',q:String(q==null?1:q).replace('.',','),an:{on:true,mode:'comp',mo:[],mat:[],nol:[],comp:arts}});
      coStruct(()=>{ if(modo==='foglio'){ c.capitoli.push({id:Computi.nid(),titolo:base||'Materiali',voci:scelti.map(fg=>{ n+=fg.art.length; return voceAn(fg.titolo,fg.art.map(x=>mxComp(x,P(x)))); })}); }
        else scelti.forEach(fg=>{ let voci;
          if(modo==='cap'){ const g=new Map(); fg.art.forEach(x=>{ const k=x.cap||'Altri materiali'; (g.get(k)||g.set(k,[]).get(k)).push(x); }); voci=[...g].map(([k,xs])=>{ n+=xs.length; return voceAn(k.replace(/^\d+\s*[.)-]\s*/,''),xs.map(x=>mxComp(x,P(x)))); }); }
          else voci=fg.art.map(x=>{ n++; const p=P(x); return voceAn(x.d||x.cod,[mxComp(x,p,1)],x.q,x.um,p?p.cod:x.sig+x.cod); });
          c.capitoli.push({id:Computi.nid(),titolo:fg.titolo,voci}); }); });
      layer.innerHTML=''; toast(n+' articoli importati nel computo: controlla i tempi di posa nelle analisi',5000); return; } };
}
document.addEventListener('change',e=>{ const t=e.target; if(!t||!(t.id==='cometx'||(t.dataset&&t.dataset.cometv))) return; const f=t.files&&t.files[0], vid=t.dataset.cometv||null; t.value=''; if(f&&S.view==='coedit'&&!isViewer()) mxApri(f,vid); });
(()=>{ const st=document.createElement('style'); st.textContent=`.mxmodal{max-width:760px;width:100%;display:flex;flex-direction:column;max-height:calc(100dvh - 32px)}.mxmodal>header{display:flex;justify-content:space-between;align-items:center;gap:12px}.mxcorpo{overflow:auto;padding:4px 20px 0;min-height:0}.mxmodal>header{padding-left:20px;padding-right:20px}.mxmodal fieldset{border:1px solid var(--line,rgba(127,127,127,.35));border-radius:12px;padding:10px 14px;margin:0 0 12px}.mxmodal legend{font-weight:600;padding:0 6px}.mxmodal fieldset label{display:flex;gap:8px;align-items:flex-start;padding:6px 0;line-height:1.35;overflow-wrap:anywhere}.mxmodal fieldset input{margin-top:3px;flex:none;width:18px;height:18px}.mxriep{padding:10px 14px;border-radius:12px;background:rgba(127,127,127,.12);margin-bottom:10px}.mxno{margin-bottom:10px}.mxno summary{cursor:pointer;font-weight:600;padding:4px 0}.mxno ul{margin:6px 0 0;padding-left:20px;max-height:240px;overflow:auto}.mxno li{padding:2px 0;overflow-wrap:anywhere}.mxmodal .actionbar{position:static;margin-top:8px}.anmodal>header .mxan{margin-left:auto;white-space:nowrap}@media (max-width:560px){.anmodal>header{flex-wrap:wrap;row-gap:8px}.anmodal>header>div:first-child{flex:1 1 0}.anmodal>header::after{content:"";flex-basis:100%;order:2}.anmodal>header .mxan{order:3;margin-left:0}}`; document.head.appendChild(st); })();
