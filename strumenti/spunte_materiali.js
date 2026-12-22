/* Archivio materiali: CE e IMQ si spuntano dall'elenco. Le modifiche restano in sospeso (S.matEd) fino a "Salva". */
S.matEd=S.matEd||{};
function mqVal(o,k){ const p=S.matEd[o.id]; return p&&p[k]!==undefined?p[k]:!!o[k]; }
function mqLista(){ const out=[]; for(const id of Object.keys(S.matEd)){ const o=byId('materiali',id); const p=S.matEd[id]; if(o) for(const k of ['ce','imq']) if(p[k]!==undefined&&p[k]===!!o[k]) delete p[k]; if(!o||!Object.keys(p).length){ delete S.matEd[id]; continue; } out.push([o,p]); } return out; }
const mqNum=()=>mqLista().reduce((n,[,p])=>n+Object.keys(p).length,0);
function mqNota(o){ const k=imqCheck({...o,refId:o.id,imq:mqVal(o,'imq'),imqV:mqVal(o,'imq')?o.imqV:''}); if(k.st==='ok') return ''; return `<div class="mqn${k.st==='metti'?'':' warnline'}">${k.st==='metti'?'IMQ risulta':k.st==='togli'?'IMQ non risulta':'IMQ da controllare'}: ${h(k.t)}${k.u?` (<a href="${h(k.u)}" target="_blank" rel="noopener">fonte</a>)`:''}</div>`; }
function mqCella(o,k){ const l=k==='ce'?'CE':'IMQ'; const v=mqVal(o,k); return `<td class="mqc"><label class="mqck${v!==!!o[k]?' mod':''}"><input type="checkbox" data-mq="${k}:${o.id}" ${v?'checked':''} ${isViewer()?'disabled':''} aria-label="${l} – ${h(o.den)}"><span>${l}</span></label></td>`; }
function mqBarra(){ const n=mqNum(); return `<div class="actionbar mqbar" id="mqbar" ${n?'':'hidden'}><span class="grow">${n===1?'1 spunta da salvare':`${n} spunte da salvare`}</span><button type="button" class="btn" data-mqa="annulla">Annulla</button><button type="button" class="btn primary" data-mqa="salva">Salva</button></div>`; }
function mqAggiorna(){ const b=document.getElementById('mqbar'); if(b) b.outerHTML=mqBarra(); const t=document.getElementById('mqtutti'); if(t) mqTutti(t); }
function mqTutti(t){ const L=S.matExportList||[]; const n=L.filter(o=>mqVal(o,'ce')).length; t.checked=!!L.length&&n===L.length; t.indeterminate=n>0&&n<L.length; }
function mqRiga(id){ const o=byId('materiali',id); const tr=document.querySelector(`[data-mqr="${CSS.escape(id)}"]`); if(!o||!tr) return; ['ce','imq'].forEach(k=>{ const i=tr.querySelector(`[data-mq^="${k}:"]`); i.checked=mqVal(o,k); i.closest('.mqck').classList.toggle('mod',i.checked!==!!o[k]); }); tr.querySelector('.mqnb').innerHTML=mqNota(o); }
// il clic sulla casella (o sulla fonte) non deve aprire la scheda del materiale
document.addEventListener('click',e=>{ if(e.target.closest?.('.mqck,.mqc,.mqn a')) e.stopPropagation(); },true);
document.addEventListener('change',e=>{ const t=e.target; if(isViewer()) return;
  if(t.id==='mqtutti'){ (S.matExportList||[]).forEach(o=>{ (S.matEd[o.id]=S.matEd[o.id]||{}).ce=t.checked; }); mqLista(); (S.matExportList||[]).forEach(o=>mqRiga(o.id)); mqAggiorna(); return; }
  if(!t.dataset?.mq) return; const [k,id]=t.dataset.mq.split(':'); (S.matEd[id]=S.matEd[id]||{})[k]=t.checked; mqLista(); mqRiga(id); mqAggiorna(); });
document.addEventListener('click',async e=>{ const b=e.target.closest?.('[data-mqa]'); if(!b||isViewer()) return;
  if(b.dataset.mqa==='annulla'){ S.matEd={}; render(); return; }
  const L=mqLista(), n=mqNum(); if(!n) return; b.disabled=true; b.textContent='Salvo…'; const prima=[]; let err=null;
  for(const [o,p] of L){ const d={...o,...p}; if(!d.imq) delete d.imqV; try{ await putDoc('materiali',d); prima.push([o,Object.keys(p)]); delete S.matEd[o.id]; }catch(x){ err=x; break; } }
  render(); if(err){ toast(`Salvataggio interrotto: ${err.message||err}. Le spunte non salvate sono ancora in sospeso.`,6000); return; }
  toastUndo(n===1?'1 spunta salvata':`${n} spunte salvate`,async()=>{ for(const [o,ks] of prima){ const a=byId('materiali',o.id); if(!a) continue; const d={...a}; ks.forEach(k=>d[k]=!!o[k]); if(o.imqV&&d.imq) d.imqV=o.imqV; await putDoc('materiali',d); } render(); toast('Spunte ripristinate'); },10000); });
