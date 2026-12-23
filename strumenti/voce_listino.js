/* Voci del computo e preziario dal listino.
   1) Un codice di analisi interna (o di un'altra opera compiuta del listino) scritto direttamente nella voce:
      la voce si compila come con «Dal listino» (solo i campi vuoti) e il prezzo entra nel preziario del computo, collegato.
   2) «Aggiorna dai listini» nel preziario: aggiunge al preziario le voci con codice del listino non ancora collegate
      e riallinea i prezzi a quelli attuali del listino (es. dopo «Ricalcola da Metel» delle analisi interne). */
function coOperaDaCod(cod){ const k=Core.clean(String(cod||'').trim()); if(!k) return null;
  const tutti=S.data.listino.filter(x=>lsTipo(x)==='opera'&&Core.clean(String(x.cod||'').trim())===k&&String(x.costo||'').trim());
  return tutti.find(x=>lsReg(x)===LS_INT)||tutti.find(x=>lsAllowed(x))||null; }
function coPzRiga(c,x){ c.pz=c.pz||[]; let p=c.pz.find(q=>pzKey(q.cod)===pzKey(x.cod));
  if(!p){ p={id:Computi.nid(),cod:x.cod||'',desc:String(x.desc||'').trim(),um:x.um||'cad',prezzo:String(x.costo||''),lk:x.id}; c.pz.push(p); } else if(!p.lk) p.lk=x.id; return p; }
function coVoceDaOpera(c,v,x){ const vuota=!String(v.desc||'').trim()||Core.clean(v.desc)===Core.clean(v.cod);
  if(vuota) v.desc=x.desc||v.desc; if(x.um&&(vuota||!String(v.um||'').trim())) v.um=x.um;
  if(x.mo!=null&&!String(v.mo||'').trim()) v.mo=String(x.mo).replace('.',','); if(x.ore!=null&&!String(v.ore||'').trim()) v.ore=String(x.ore).replace('.',','); if(x.mat!=null&&!String(v.mat||'').trim()) v.mat=String(x.mat).replace('.',',');
  if(!v.fonte) v.fonte=lsReg(x); if(Computi.anOn(v)) return false;
  const p=coPzRiga(c,x); v.pz=p.id; v.prezzo=p.prezzo||''; v.fix=1; return true; }
document.addEventListener('change',e=>{ const t=e.target; if(!t||!t.dataset||t.dataset.voce===undefined||t.dataset.k!=='cod') return; if(S.view!=='coedit'||isViewer()) return;
  const c=CO(); if(!c) return; const f=coFind(t.dataset.voce); if(!f) return; const x=coOperaDaCod(t.value); if(!x) return;
  if(f.v.pz&&pzOf(f.v)&&pzKey(pzOf(f.v).cod)===pzKey(x.cod)) return;
  let ok=false; coStruct(()=>{ const g=coFind(t.dataset.voce); if(g){ g.v.cod=String(t.value).trim(); ok=coVoceDaOpera(c,g.v,x); } });
  toast(ok?'Voce compilata da «'+(x.cod||'')+'» ('+lsReg(x)+') e collegata al preziario del computo':'Voce compilata da «'+(x.cod||'')+'»: ha un’analisi propria, il prezzo resta quello calcolato',4500); });
document.addEventListener('click',e=>{ const b=e.target.closest('[data-pzagg]'); if(!b||S.view!=='coedit'||isViewer()) return; const c=CO(); if(!c) return;
  let nuove=0, prezzi=0, collegate=0;
  coStruct(()=>{ for(const caps of pzCaps(c)) for(const k of caps) for(const v of k.voci){ if(v.pz||Computi.anOn(v)) continue; const x=coOperaDaCod(v.cod); if(!x) continue; const prima=(c.pz||[]).length; coVoceDaOpera(c,v,x); collegate++; if((c.pz||[]).length>prima) nuove++; }
    for(const p of (c.pz||[])){ const x=coOperaDaCod(p.cod); if(!x) continue; if(Computi.pn(p.prezzo)!==Computi.pn(x.costo)){ p.prezzo=String(x.costo); prezzi++; } }
    pzApply(c); });
  toast((prezzi||collegate)?[prezzi?prezzi+' prezzi aggiornati dal listino':'',collegate?collegate+' voci collegate al preziario'+(nuove?' ('+nuove+' righe nuove)':''):''].filter(Boolean).join(' · '):'Il preziario è già allineato al listino',5000); });

/* 3) Sincronizzazione automatica dei prezzi del computo con le analisi interne del listino, come già avviene
      per i materiali collegati delle analisi: righe del preziario e voci prese dalle analisi interne seguono il
      prezzo attuale del listino (aperto il computo, o quando il listino cambia mentre è aperto). */
const pzOf2=(c,v)=>(c.pz||[]).find(p=>p.id===v.pz)||null;
function coSyncListino(c){ let n=0; const fmt=(v)=>String(v).replace('.',',');
  // voci prese dalle analisi interne (Dal listino, codice scritto, computi vecchi) non ancora nel preziario: le aggiungo e le collego
  for(const caps of pzCaps(c)) for(const k of caps||[]) for(const v of k.voci||[]){ if(v.pz||v.pb||Computi.anOn(v)) continue;
    if(v.fonte!==LS_INT&&String(v.prezzo||'').trim()) continue;
    const x=coOperaDaCod(v.cod); if(!x||lsReg(x)!==LS_INT) continue; coVoceDaOpera(c,v,x); n++; }
  for(const p of (c.pz||[])){ let x=p.lk?byId('listino',p.lk):null;
    if(!x){ const y=coOperaDaCod(p.cod); if(y&&lsReg(y)===LS_INT){ x=y; p.lk=y.id; } }
    if(!x||Computi.pn(x.costo)==null) continue; if(Computi.pn(p.prezzo)!==Computi.pn(x.costo)){ p.prezzo=String(x.costo); n++; } }
  if(n) pzApply(c);
  for(const caps of pzCaps(c)) for(const k of caps||[]) for(const v of k.voci||[]){ if(Computi.anOn(v)||v.fonte!==LS_INT) continue;
    const p=v.pz?pzOf2(c,v):null; const x=p?(p.lk?byId('listino',p.lk):null):coOperaDaCod(v.cod); if(!x||lsReg(x)!==LS_INT||Computi.pn(x.costo)==null) continue;
    let ch=false; const metti=(k,val)=>{ if(val!=null&&Computi.pn(v[k])!==Computi.pn(val)){ v[k]=fmt(val); ch=true; } };
    if(!p&&!v.pb&&Computi.pn(v.prezzo)!==Computi.pn(x.costo)){ v.prezzo=String(x.costo); ch=true; }
    metti('mat',x.mat); metti('mo',x.mo); metti('ore',x.ore); if(ch) n++; }
  return n; }
/* 4) Correzione: i materiali delle voci prese con «Nostra voce dal listino» erano collegati all'intera analisi
      interna, e la sincronizzazione dava a ogni materiale il prezzo totale dell'analisi (prezzi «sfalsati»).
      Ora ogni materiale prende il prezzo del materiale con lo stesso codice dentro l'analisi interna. */
function coSyncAnalisiVoci(c){ let n=0;
  for(const caps of pzCaps(c)) for(const k of caps||[]) for(const v of k.voci||[]) for(const r of (v.an&&v.an.comp)||[]){
    if(!r.lk) continue; const it=byId('listino',r.lk); if(!it||lsTipo(it)!=='opera'||!Array.isArray(it.comp)) continue;
    const kc=Core.clean(String(r.cod||'').trim()), kd=Core.clean(String(r.d||'').trim());
    const q=it.comp.find(x=>kc&&Core.clean(String(x.cod||'').trim())===kc)||it.comp.find(x=>kd&&Core.clean(String(x.d||'').trim())===kd);
    if(!q){ delete r.lk; n++; continue; }
    if(String(r.c||'')!==String(q.c||'')){ r.c=String(q.c||''); n++; } }
  return n; }
{ const coSyncOrig=coSyncCosts; coSyncCosts=function(c){ let n=coSyncOrig(c); try{ if(c&&c.capitoli){ n+=coSyncAnalisiVoci(c); n+=coSyncListino(c); } }catch(e){ console.error(e); } return n; }; }

/* 5) Nel preziario del computo compaiono anche le analisi interne usate come «Nostra voce» nelle voci con analisi:
      codice, descrizione, quante voci, costo attuale nel listino. Il prezzo di quelle voci viene dall'analisi
      (materiali sincronizzati con l'analisi interna, manodopera e ricarichi del computo). */
{ const coPzOrig=coPzHtml; coPzHtml=function(c,ro){ let html=coPzOrig(c,ro); try{
    const usate=new Map();
    for(const caps of pzCaps(c)) for(const k of caps||[]) for(const v of k.voci||[]){ if(!v.ir||!v.ir.cod) continue; const kk=Core.clean(String(v.ir.cod).trim()); const e=usate.get(kk)||{cod:v.ir.cod,d:v.ir.d||'',n:0}; e.n++; usate.set(kk,e); }
    if(!usate.size) return html;
    const righe=[...usate.values()].map(e=>{ const x=coOperaDaCod(e.cod); return `<tr><td class="mono">${h(e.cod)}</td><td>${h((x&&x.desc)||e.d)}</td><td style="text-align:center">${h((x&&x.um)||'')}</td><td style="text-align:right" class="mono">${x&&x.costo?h(x.costo):'—'}</td><td style="text-align:right" class="mono">${e.n}</td></tr>`; }).join('');
    const sez=`<div class="tablewrap" style="margin-top:12px"><table class="cosum" style="width:100%"><thead><tr><th style="text-align:left">Analisi interna</th><th style="text-align:left">Descrizione</th><th>U.M.</th><th>Costo listino €</th><th>Voci con questa analisi</th></tr></thead><tbody>${righe}</tbody></table>
      <p class="hint" style="margin:6px 0 0">Voci con «Nostra voce dal listino»: il prezzo lo calcola l’analisi della voce, con i materiali allineati all’analisi interna (e quindi ai prezzi Metel dopo «Ricalcola da Metel») e la manodopera e i ricarichi di questo computo.</p></div>`;
    const i=html.lastIndexOf('</section>'); return i>=0?html.slice(0,i)+sez+html.slice(i):html+sez;
  }catch(e){ console.error(e); return html; } }; }

/* 6) «Nostra voce corrispondente»: scrivendo nel codice (o nella descrizione) si cerca direttamente nel nostro listino
      (prima le analisi interne, poi le altre opere compiute). Scelta una voce, si collega come con «Dal listino». */
function coIrOpere(){ const L=S.data.listino.filter(x=>lsTipo(x)==='opera'&&lsAllowed(x)&&(String(x.cod||'').trim()||String(x.desc||'').trim()));
  return L.sort((a,b)=>((lsReg(b)===LS_INT)-(lsReg(a)===LS_INT))||String(a.cod||'').localeCompare(String(b.cod||''),'it',{numeric:true})); }
function coIrLista(campo){ const id='fz-dl-ir-'+campo; let dl=document.getElementById(id); if(!dl){ dl=document.createElement('datalist'); dl.id=id; document.body.appendChild(dl); }
  const fmtC=(x)=>x.costo?' · '+x.costo+' €':'';
  dl.innerHTML=coIrOpere().slice(0,3000).map(x=>campo==='cod'
    ? `<option value="${h(x.cod||'')}" label="${h(String(x.desc||'').slice(0,90)+fmtC(x)+' · '+lsReg(x))}"></option>`
    : `<option value="${h(String(x.desc||'').replace(/\s+/g,' ').trim().slice(0,160))}" label="${h((x.cod||'')+fmtC(x)+' · '+lsReg(x))}"></option>`).join('');
  return id; }
document.addEventListener('focusin',e=>{ const t=e.target; if(!t||!t.dataset||!t.dataset.ir||S.view!=='coedit') return; const campo=t.dataset.ir.split(':')[1]; if(campo!=='cod'&&campo!=='d') return;
  t.setAttribute('list',coIrLista(campo)); t.setAttribute('autocomplete','off'); if(campo==='cod'&&!t.placeholder.includes('cerca')) t.placeholder='Codice (cerca nel listino)'; });
document.addEventListener('change',e=>{ const t=e.target; if(!t||!t.dataset||!t.dataset.ir||S.view!=='coedit'||isViewer()) return; const [vid,campo]=t.dataset.ir.split(':'); const val=Core.clean(String(t.value||'').replace(/\s+/g,' ').trim()); if(!val) return;
  const L=coIrOpere(); const x=campo==='cod'?L.find(y=>Core.clean(String(y.cod||'').trim())===val):L.find(y=>Core.clean(String(y.desc||'').replace(/\s+/g,' ').trim().slice(0,160))===val); if(!x) return;
  setTimeout(()=>{ coStruct(()=>{ const f=coFind(vid); if(!f) return; f.v.ir={cod:x.cod||'',d:String(x.desc||'').replace(/\s+/g,' ').trim().slice(0,160)};
    if(x.comp&&x.comp.length&&!Computi.anOn(f.v)){ const mm=x.ore?Math.round(x.ore*60*100)/100:0;
      f.v.an={on:true,mode:'comp',mo:[],mat:[],nol:[],comp:[...x.comp.map(r=>({id:Computi.nid(),cod:r.cod||'',d:r.d||'',um:r.um||'',q:r.q||'1',c:r.c||'',min:'',lk:x.id})),...(mm?[{id:Computi.nid(),cod:'',d:'Manodopera di posa',um:'',q:'1',c:'',min:String(mm).replace('.',',')}]:[])]}; } });
  try{ coAnModal(); }catch(_){}
  toast('Collegata la nostra voce «'+(x.cod||x.desc)+'» ('+lsReg(x)+')'+(x.comp&&x.comp.length?': analisi con '+x.comp.length+' materiali':''),4000); },0); });   // dopo l'evento: il campo sta perdendo il fuoco

/* Prezzo della voce sempre modificabile e bloccabile.
   - Si può scrivere il prezzo anche se viene dall'analisi o dal preziario: scrivendolo, la voce si blocca.
   - Lucchetto chiuso (v.pb): vale il prezzo scritto; analisi, preziario e listino non lo cambiano più
     (l'analisi resta per costi, ore e margini). Lucchetto aperto: il prezzo torna a seguire analisi/preziario. */
const coPbFmt=n=>n==null?'':(Math.round(n*100)/100).toFixed(2).replace('.',',');
function coPbAuto(v){ return Computi.anOn(v)||!!pzOf(v); }
function coPrezzoHtml(v,ro){ const auto=coPbAuto(v), pb=!!v.pb, src=Computi.anOn(v)?'dall’analisi':pzOf(v)?'dal preziario':'';
  const tit=pb?'Prezzo bloccato: non cambia con analisi, preziario o listino. Tocca il lucchetto per sbloccarlo'
    :auto?'Prezzo calcolato '+src+': scrivine uno per bloccarlo':'Prezzo scritto a mano: tocca il lucchetto per bloccarlo (il listino non lo aggiorna più)';
  return `<b class="con comat" data-vm="${v.id}" data-lbl="Mat." title="Costo del materiale per unità (dall’analisi, senza ricarichi)"></b>`+`<b class="con comat" data-vo="${v.id}" data-lbl="Manod." title="Costo della manodopera per unità (dall’analisi, senza ricarichi)"></b>`+`<span class="copz${pb?' bloccato':''}${auto&&!pb?' calcolato':''}"><input type="text" inputmode="decimal" data-voce="${v.id}" data-k="prezzo" data-pbv="${v.id}" value="${h(auto&&!pb?'':(v.prezzo||''))}" placeholder="${auto&&!pb?'':'Prezzo €'}" ${ro?'disabled':''} title="${h(tit)}" aria-label="Prezzo unitario">`
   +`<button type="button" class="copb" data-copb="${v.id}" ${ro?'disabled':''} aria-pressed="${pb}" title="${pb?'Sblocca il prezzo':'Blocca il prezzo'}" aria-label="${pb?'Sblocca il prezzo':'Blocca il prezzo'}">${pb?'<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>':'<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/></svg>'}</button></span>`; }
/* costo del materiale per unità, prima del prezzo: dall'analisi (materiali, senza ricarichi) oppure dai materiali €/u della voce */
function coMoVal(c,v){ try{ if(Computi.anOn(v)){ const a=Computi.anCalc(c,v); return a?a.cmo:null; } const m=Computi.pn(v.mo); return m==null?null:m; }catch(e){ return null; } }
function coMatVal(c,v){ try{ if(Computi.anOn(v)){ const a=Computi.anCalc(c,v); return a?a.cm:null; } const m=Computi.pn(v.mat); return m==null?null:m; }catch(e){ return null; } }
const _coRefreshMat=coRefresh;
coRefresh=function(){ const r=_coRefreshMat.apply(this,arguments); try{ const c=CO(); if(!c) return r;
  document.querySelectorAll('#coform [data-vo]').forEach(el=>{ const f=coFind(el.dataset.vo); if(!f) return; const x=coMoVal(c,f.v); const t=x==null?'—':coPbFmt(x)+' €'; if(el.textContent!==t) el.textContent=t; });
  document.querySelectorAll('#coform [data-vm]').forEach(el=>{ const f=coFind(el.dataset.vm); if(!f) return; const x=coMatVal(c,f.v); const t=x==null?'—':coPbFmt(x)+' €'; if(el.textContent!==t) el.textContent=t; }); }catch(e){} return r; };
/* prezzo calcolato mostrato nel campo (come segnaposto, così si vede ma si scrive sopra) */
const _coRefreshPb=coRefresh;
coRefresh=function(){ const r=_coRefreshPb.apply(this,arguments); try{ const c=CO(); if(!c) return r; let K=null;
  document.querySelectorAll('#coform input[data-pbv]').forEach(el=>{ const f=coFind(el.dataset.pbv); if(!f||f.v.pb||!coPbAuto(f.v)) return; K=K||Computi.calc(c); const x=K.voci[f.v.id]; const s=x?coPbFmt(x.p):''; if(el.placeholder!==s) el.placeholder=s; }); }catch(e){} return r; };
/* scrivere sopra un prezzo calcolato lo blocca (prima del gestore dell'app, che poi salva il valore) */
document.addEventListener('input',e=>{ const el=e.target; if(!el||!el.dataset||!el.dataset.pbv||isViewer()) return; const f=coFind(el.dataset.pbv); if(!f||f.v.pb) return;
  if(coPbAuto(f.v)){ f.v.pb=1; const w=el.closest('.copz'); if(w){ w.classList.add('bloccato'); w.classList.remove('calcolato'); const b=w.querySelector('.copb'); if(b){ b.setAttribute('aria-pressed','true'); b.title='Sblocca il prezzo'; b.setAttribute('aria-label','Sblocca il prezzo'); } } } },true);
document.addEventListener('click',e=>{ const b=e.target.closest&&e.target.closest('[data-copb]'); if(!b||isViewer()) return; e.preventDefault(); const c=CO(); const f=c&&coFind(b.dataset.copb); if(!f) return;
  coStruct(()=>{ const v=f.v; if(v.pb){ delete v.pb; if(v.pz) pzApply(c); toast(coPbAuto(v)?'Prezzo sbloccato: torna a seguire '+(Computi.anOn(v)?'l’analisi':'il preziario'):'Prezzo sbloccato'); }
    else { if(String(v.prezzo==null?'':v.prezzo).trim()===''||coPbAuto(v)){ const x=Computi.calc(c).voci[v.id]; if(x) v.prezzo=coPbFmt(x.p); } v.pb=1; toast('Prezzo bloccato a '+(v.prezzo||'0')+' €'); } }); });
(()=>{ const st=document.createElement('style'); st.textContent=`.copz{display:inline-flex;align-items:center;gap:4px;flex:none}.copz input{width:92px;text-align:right}.copz.calcolato input::placeholder{color:var(--ink);opacity:.9}.copz.calcolato input{border-style:dashed!important}.copz.bloccato input{border-color:var(--accent)!important;font-weight:600}.copb{display:inline-grid;place-items:center;width:32px;height:36px;border-radius:8px;border:1px solid var(--fieldline,rgba(127,127,127,.4));background:var(--surface);color:var(--muted);cursor:pointer;padding:0;flex:none}.copb[aria-pressed="true"]{background:var(--accent);border-color:var(--accent);color:#fff}.copb:disabled{opacity:.5;cursor:default}@media (pointer:coarse){.copb{width:40px;height:40px}}.comat{width:78px;box-sizing:border-box;text-align:right;align-self:flex-start;padding:9px 2px;font-size:12.5px;color:var(--muted);flex:none;white-space:nowrap}.covhead .m,.covhead .mo{width:78px;text-align:right;white-space:nowrap;letter-spacing:0}.covh .codesc{min-width:180px}@media (min-width:1270px){.covh{flex-wrap:nowrap!important}.covh .codesc,.covhead .ds{flex:1 1 160px!important;min-width:120px!important}.covh .coum input,.covhead .um{width:70px!important;box-sizing:border-box}}@media (min-width:1270px) and (max-width:1499px){.covh,.covhead{gap:6px!important}.covh .cocod,.covhead .cd{width:130px!important}.covh input[data-k="q"],.covh [data-vq]{width:72px!important;min-width:72px!important;box-sizing:border-box}.covhead .q{width:72px}.comat,.covhead .m,.covhead .mo{width:74px}.covhead .m,.covhead .mo{font-size:10.5px}.covh .coacts,.covhead .a{width:288px!important}.covh .coacts .btn.sm{padding-left:6px;padding-right:6px}}@media (max-width:1269px){.covhead{display:none!important}.covh .coacts{width:auto!important}.comat::before{content:attr(data-lbl) ' ';font-size:11.5px;font-weight:700;letter-spacing:.04em;text-transform:uppercase}.comat{width:auto;min-width:92px;padding:9px 4px}.covh .codesc{min-width:240px}}.covhead .p{width:128px!important;padding-right:36px;box-sizing:border-box}@media (pointer:coarse){.covhead .p{width:136px!important;padding-right:44px}}`; document.head.appendChild(st); })();

/* Controllo interfacce del 22/12/2026 */
(()=>{ const st=document.createElement('style'); st.textContent=`
.banner.riga{flex-wrap:nowrap;padding:6px 8px 6px 14px}.banner.riga .bt{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.banner.riga .row{flex:none;flex-wrap:nowrap;gap:4px}
.gd-x b{display:inline!important}.anmodal>header>:not(:first-child){flex:none}.anmodal>header>:first-child{flex:1 1 0}.gd-x ol{margin:8px 0 0;padding-left:18px}.gd-x li{margin:4px 0}.gd-x p{margin:8px 0 0}.gd-x .cokey{margin-right:10px;white-space:nowrap}
.view select{max-width:100%}
.anmodal input:not([type=checkbox]):not([type=radio]):not([type=file]),.anmodal select,.anmodal textarea{border:1px solid var(--fieldline);border-radius:8px;background:var(--surface);color:var(--ink);padding:7px 9px;min-height:36px;box-sizing:border-box;font:inherit}
.anmodal input:focus,.anmodal select:focus{outline:none;border-color:var(--accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 28%,transparent)}
.anmodal ::placeholder{color:color-mix(in srgb,var(--ink) 58%,var(--surface));opacity:1}
.anmodal .coan{align-items:stretch;box-shadow:none}.anmodal .coan>.btn{align-self:flex-start}
.ani{display:flex;flex-direction:column;gap:2px;flex:none;min-width:0}.ani>span{font-size:12px;color:var(--muted);white-space:nowrap}.ani input{max-width:100%;flex:none!important}.modal.anmodal{width:min(1000px,100%)}
.anmodal .comis{align-items:flex-end}.anmodal .comis>b.con{align-self:flex-end;padding:8px 0}
@media (min-width:760px){.anmodal .comis{flex-wrap:nowrap!important}.anmodal .ani-d{flex:1 1 140px}.anmodal .ani-d input{width:100%!important}.anmodal .comis>input[data-an$=":d"]{flex:1 1 140px;min-width:100px}}
@media (max-width:759px){.anmodal .ani{flex:1 1 84px}.anmodal .ani-cod,.anmodal .ani-d{flex-basis:100%}.anmodal .ani input{width:100%!important}.anmodal .comis>b.con{margin-left:auto}}
.fld:has(>label.chk){justify-content:flex-end}.fld:has(>label.chk)>label:not(.chk){display:none}.chk.dis{opacity:.85}.fld>label.chk{align-items:center;min-height:38px;font-size:14px;color:var(--ink)}
.chipx{color:var(--bad)}
@media (pointer:coarse){.anmodal input:not([type=checkbox]):not([type=radio]),.anmodal select{min-height:40px}}
`; document.head.appendChild(st); })();

/* Analisi indipendenti: la modifica fatta in una voce resta in quella voce. Se serve la stessa analisi anche nelle altre
   voci con la stessa «Nostra voce», la si copia con questo pulsante (con conferma e possibilità di annullare). */
function coAnUguali(c,v){ const cod=v&&v.ir&&String(v.ir.cod||'').trim(); if(!cod) return []; return (c.capitoli||[]).flatMap(k=>k.voci||[]).filter(w=>w!==v&&!w.dsc&&w.ir&&String(w.ir.cod||'').trim()===cod); }
{ const coAnHtmlOrig=coAnHtml; coAnHtml=function(v,ro){ const html=coAnHtmlOrig(v,ro); const n=ro||!Computi.anOn(v)?0:coAnUguali(CO(),v).length; if(!n) return html;
    return html+`<div class="ancopia"><span class="hint" style="margin:0">Le modifiche valgono solo per questa voce. Nel computo ${n===1?'c’è un’altra voce':'ci sono altre '+n+' voci'} con «${h(v.ir.cod)}».</span><button type="button" class="btn sm" data-ancopia="${h(v.id)}">Copia questa analisi ${n===1?'sull’altra voce':'sulle altre '+n}</button></div>`; }; }
document.addEventListener('click',e=>{ const b=e.target.closest&&e.target.closest('[data-ancopia]'); if(!b||S.view!=='coedit'||isViewer()) return; const c=CO(), f=c&&coFind(b.dataset.ancopia); if(!f) return; const L=coAnUguali(c,f.v); if(!L.length) return;
  if(b.dataset.ok!=='1'){ b.dataset.ok='1'; b.classList.add('danger'); b.textContent='Conferma: sostituisci '+(L.length===1?'l’altra analisi':'le altre '+L.length+' analisi'); return; }
  coStruct(()=>{ const src=JSON.stringify(f.v.an); coAnUguali(c,f.v).forEach(w=>{ const a=JSON.parse(src); for(const k of ['comp','mat','nol','mo']) (a[k]||[]).forEach(x=>{ x.id=Computi.nid(); }); w.an=a; }); });
  toast('Analisi copiata su '+(L.length===1?'1 voce':L.length+' voci')+': «Annulla» per tornare indietro',4500); });
(()=>{ const st=document.createElement('style'); st.textContent='.ancopia{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;justify-content:space-between;margin-top:14px;padding:12px;border:1px solid var(--line);border-radius:10px}.ancopia .hint{flex:1 1 220px}.ancopia .btn{min-height:40px;white-space:normal}'; document.head.appendChild(st); })();
