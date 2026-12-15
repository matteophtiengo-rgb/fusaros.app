/* Voci del computo e preziario dal listino.
   1) Un codice di analisi interna (o di un'altra opera compiuta del listino) scritto direttamente nella voce:
      la voce si compila come con «Dal listino» (solo i campi vuoti) e il prezzo entra nel preziario del computo, collegato.
   2) «Aggiorna dai listini» nel preziario: aggiunge al preziario le voci con codice del listino non ancora collegate
      e riallinea i prezzi a quelli attuali del listino (es. dopo «Ricalcola da Metel» delle analisi interne). */
function coOperaDaCod(cod){ const k=Core.clean(String(cod||'').trim()); if(!k) return null;
  const tutti=S.data.listino.filter(x=>lsTipo(x)==='opera'&&Core.clean(String(x.cod||'').trim())===k&&String(x.costo||'').trim());
  return tutti.find(x=>lsReg(x)===LS_INT)||tutti.find(x=>lsAllowed(x))||null; }
function coPzRiga(c,x){ c.pz=c.pz||[]; let p=c.pz.find(q=>pzKey(q.cod)===pzKey(x.cod));
  if(!p){ p={id:Computi.nid(),cod:x.cod||'',desc:String(x.desc||'').trim(),um:x.um||'cad',prezzo:String(x.costo||'')}; c.pz.push(p); } return p; }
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
