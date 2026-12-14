/* Ricalcola le analisi interne dai prezzi Metel: per ogni materiale con codice cerca il prezzo netto
   nel catalogo Metel completo (portale) o, se manca, nel «Listino Metel materie prime»; manodopera invariata.
   Prima mostra cosa cambia, poi applica con lo storico del prezzo. */
try{ if(typeof ICONS!=='undefined'&&!ICONS.RefreshCw) ICONS.RefreshCw='M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8 M21 3v5h-5 M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16 M8 16H3v5'; }catch(e){}
async function lsRicalcolaInt(){ const L=LSS(); const tutti=!L.grp||L.grp==='*';
  const scope=S.data.listino.filter(x=>lsTipo(x)==='opera'&&lsReg(x)===LS_INT&&x.comp&&x.comp.length&&(tutti||lsInGrp(x,L.grp)));
  if(!scope.length){ toast('Nessuna analisi interna con materiali da ricalcolare'+(tutti?'':' in '+L.grp)); return; }
  const cods=[...new Set(scope.flatMap(x=>x.comp.map(r=>String(r.cod||'').trim()).filter(Boolean)))];
  toast('Cerco i prezzi di '+cods.length+' codici…',3000);
  const prezzi=new Map(); let fonte='Listino Metel materie prime';
  if(window.fzMetel){ try{ const m=await catManifest(); if(m){ (await window.fzMetel.perCodici(cods)).forEach(ln=>{ const r=catRec(ln); if(r&&Computi.pn(r.costo)>0) prezzi.set(Core.clean(String(r.cod).trim()),String(r.costo)); }); fonte='catalogo Metel'+(m.aggiornato?' del '+m.aggiornato:''); } }catch(e){ toast('Catalogo Metel non raggiungibile: uso il listino Metel',5000); } }
  let dalListino=0; cods.forEach(c=>{ const k=Core.clean(c); if(prezzi.has(k)) return; const y=lsMetFind(c); if(y&&Computi.pn(y.costo)>0){ prezzi.set(k,String(y.costo)); dalListino++; } });
  const mod=[], manca=new Set(); let nc=0;
  for(const x of scope){ let cambia=false; const comp=x.comp.map(r=>{ const k=Core.clean(String(r.cod||'').trim()); if(!k) return r; const p=prezzi.get(k); if(p==null){ manca.add(String(r.cod).trim()); return r; }
      if(Math.abs((Computi.pn(p)||0)-(Computi.pn(r.c)||0))<0.0005) return r; cambia=true; nc++; return {...r,c:p}; });
    if(!cambia) continue; const mat=Math.round(lsCompTot(comp)*100)/100, cs=lsFmt(mat+(x.mo||0)); mod.push({x,comp,mat,cs,a:Computi.pn(x.costo)||0,b:Computi.pn(cs)||0}); }
  const pc=(m)=>m.a>0?(m.b-m.a)/m.a*100:0, f2=(n)=>(Math.round(n*100)/100).toFixed(2).replace('.',','), salti=mod.filter(m=>Math.abs(pc(m))>=LS_JUMP).length;
  const layer=$('#layer'); layer.innerHTML=`<div class="scrim" role="dialog" aria-modal="true" aria-labelledby="lsrict"><div class="modal" style="width:min(720px,100%)"><header style="padding:16px 20px 0"><h2 id="lsrict" style="margin:0">Ricalcola analisi interne da Metel</h2></header><div style="padding:12px 20px;max-height:62vh;overflow:auto">
    <p class="hint" style="margin:0 0 8px"><b>${scope.length}</b> analisi${tutti?'':' in «'+h(L.grp)+'»'} con <b>${cods.length}</b> codici di materiale: prezzi dal <b>${h(fonte)}</b>${dalListino?' (+ '+dalListino+' dal listino Metel)':''}. La manodopera non cambia.</p>
    ${mod.length?`<p style="margin:0 0 8px"><b>${mod.length}</b> analisi cambiano prezzo (${nc} materiali aggiornati)${salti?` · <b style="color:var(--danger,#b42318)">${salti} con variazione oltre il ${LS_JUMP}%</b>: controllale`:''}.</p>
    <table class="tbl" style="width:100%;font-size:13px"><thead><tr><th style="text-align:left">Codice</th><th style="text-align:left">Descrizione</th><th style="text-align:right">Prima €</th><th style="text-align:right">Dopo €</th><th style="text-align:right">%</th></tr></thead><tbody>${mod.slice().sort((p,q)=>Math.abs(pc(q))-Math.abs(pc(p))).slice(0,60).map(m=>`<tr><td>${h(m.x.cod||'')}</td><td>${h(m.x.desc||'')}</td><td style="text-align:right">${f2(m.a)}</td><td style="text-align:right">${f2(m.b)}</td><td style="text-align:right;${Math.abs(pc(m))>=LS_JUMP?'color:var(--danger,#b42318);font-weight:600':''}">${pc(m)>0?'+':''}${String(Math.round(pc(m)*10)/10).replace('.',',')}</td></tr>`).join('')}</tbody></table>${mod.length>60?`<p class="hint">…e altre ${mod.length-60}.</p>`:''}`
    :'<p style="margin:0 0 8px">Tutti i prezzi sono già allineati: niente da aggiornare.</p>'}
    ${manca.size?`<p class="hint" style="margin:8px 0 0">${manca.size} codici non trovati (prezzo lasciato com’è): ${h([...manca].slice(0,12).join(', '))}${manca.size>12?'…':''}</p>`:''}
  </div><footer class="row" style="justify-content:flex-end;gap:8px;padding:0 20px 16px"><button class="btn" data-close>${mod.length?'Annulla':'Chiudi'}</button>${mod.length&&!isViewer()?`<button class="btn primary" id="lsricok">Aggiorna ${mod.length} analisi</button>`:''}</footer></div></div>`;
  layer.onclick=async e=>{ if(e.target.closest('[data-close]')||e.target.classList.contains('scrim')){ layer.innerHTML=''; return; } if(e.target.id!=='lsricok') return; layer.innerHTML='';
    await lsBatch(mod.map(m=>()=>putDoc('listino',{...m.x,comp:m.comp,mat:m.mat,costo:m.cs,storico:[...(m.x.storico||[]),{d:today(),c:m.cs,fonte:'Ricalcolo da '+fonte}]})),'Ricalcolate');
    toast(mod.length+' analisi interne ricalcolate dai prezzi Metel'+(salti?' · '+salti+' con variazione oltre il '+LS_JUMP+'%':''),7000); render(); }; }
document.addEventListener('click',e=>{ if(e.target.closest('[data-lsric]')) lsRicalcolaInt(); });
