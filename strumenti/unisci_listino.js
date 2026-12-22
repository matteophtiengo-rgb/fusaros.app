/* Duplicati del listino (22/12/2026). Tre casi:
   - doppio: stesso codice, stessa U.M. e stesso costo (anche in fonti diverse), oppure stessa descrizione e stesso costo
     quando almeno uno non ha codice → si può unire, anche tutti insieme;
   - scelta: stesso codice ma costo diverso, oppure stessa descrizione e costo con codici diversi → si unisce uno per volta;
   - diverso: stessa descrizione ma codici e costi diversi (es. stesso punto in serie Linea, Plana, Arké) → non si unisce.
   In ogni caso si vede cosa resta, si può cambiare, e dopo l'unione c'è «Annulla». */
const lsDupReg=(x)=>lsCtl(x)||/^Metel/.test(lsReg(x));
function lsDupGroups(items){ items=items.filter(lsDupReg); const ign=lsIgn(), out=[], visti=new Set(); const T=(s)=>String(s||'').replace(/\s+/g,' ').trim().toLowerCase();
  const kc=(x)=>T(x.cod), kd=(x)=>T(x.desc), pr=(x)=>Computi.pn(x.costo), um=(x)=>T(x.um); const diversi=(a,f)=>new Set(a.map(f)).size>1;
  const raccogli=(f)=>{ const m=new Map(); for(const x of items){ const k=f(x); if(!k) continue; const kk=lsTipo(x)+'|'+k; (m.get(kk)||m.set(kk,[]).get(kk)).push(x); } return [...m.values()].filter(a=>a.length>1); };
  const metti=(a,g)=>{ const id=a.map(x=>x.id).sort().join(','); if(visti.has(id)||ign.has(id)) return; visti.add(id); a.gid=id; a.grado=g; out.push(a); };
  for(const a of raccogli(kc)) metti(a,diversi(a,pr)||diversi(a,um)?'scelta':'doppio');
  for(const a of raccogli(kd)){ if(!diversi(a,kc)&&kc(a[0])) continue; const senza=a.some(x=>!kc(x)), codici=new Set(a.map(kc).filter(Boolean)).size;
    metti(a,diversi(a,um)||diversi(a,pr)?(senza&&codici<2&&!diversi(a,um)?'scelta':'diverso'):codici<2?'doppio':'scelta'); }
  const o={doppio:0,scelta:1,diverso:2}; return out.sort((a,b)=>o[a.grado]-o[b.grado]); }
const lsDupVeri=(G)=>G.filter(a=>a.grado!=='diverso');
/* quante analisi interne usano questo codice */
const lsUsi=(cod)=>{ const k=Core.clean(String(cod||'').trim()); return k?S.data.listino.filter(y=>(y.comp||[]).some(r=>Core.clean(String(r.cod||'').trim())===k)).length:0; };
/* proposta: l'articolo del Listino Metel (si aggiorna da solo), poi il più usato nelle analisi, poi il più aggiornato */
function lsDupTieni(a){ const S2=S.dupTieni||(S.dupTieni={}); if(S2[a.gid]&&a.some(x=>x.id===S2[a.gid])) return S2[a.gid];
  const g=(d)=>{ const m=/(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(d||''); return m?m[3]+m[2].padStart(2,'0')+m[1].padStart(2,'0'):''; };
  return a.slice().sort((x,y)=>(lsReg(y)===LS_MET)-(lsReg(x)===LS_MET)||(!!String(y.cod||'').trim())-(!!String(x.cod||'').trim())||lsUsi(y.cod)-lsUsi(x.cod)||/\(copia\)/i.test(x.desc||'')-/\(copia\)/i.test(y.desc||'')||g(lsLast(y)).localeCompare(g(lsLast(x))))[0].id; }
function lsDupHtml(G){ const V={doppio:G.filter(a=>a.grado==='doppio'),scelta:G.filter(a=>a.grado==='scelta'),diverso:G.filter(a=>a.grado==='diverso')};
  const riga=(a,x,t)=>`<label class="dupr"><input type="radio" name="dup-${a.gid}" data-duptieni="${a.gid}" value="${x.id}" ${x.id===t?'checked':''}><span class="mono">${h(x.cod||'senza codice')}</span><b class="mono">${h(x.costo||'—')} €</b><span class="muted">${h(lsReg(x))} · ${h(lsLast(x)||'senza data')}${lsUsi(x.cod)?' · in '+lsUsi(x.cod)+' analisi':''}</span></label>`;
  const card=(a)=>{ const t=lsDupTieni(a); return `<div class="dupg"><b>${h(String(a[0].desc||a[0].cod||'').slice(0,140))}</b>${a.map(x=>riga(a,x,t)).join('')}<div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn sm primary" data-lsmerge="${a.gid}">Tieni quello scelto</button><button class="btn sm ghost" data-lsign="${a.gid}" title="Non lo segnala più">Non è un doppione</button></div></div>`; };
  const sez=(k,t,s)=>V[k].length?`<h3 class="duph">${t} (${V[k].length})</h3><p class="hint" style="margin:0 0 4px">${s}</p>${V[k].slice(0,40).map(card).join('')}${V[k].length>40?`<p class="hint">Altri ${V[k].length-40} dopo aver sistemato questi.</p>`:''}`:'';
  return `<style>.dupg{border-top:1px solid var(--line);padding:10px 0;display:flex;flex-direction:column;gap:6px}.dupr{display:flex;gap:4px 10px;align-items:center;flex-wrap:wrap;padding:4px 0;cursor:pointer;font-size:14px;min-height:32px}.dupr input{flex:none;width:20px;height:20px}.duph{margin:14px 0 2px;font-size:15px}@media (pointer:coarse){.dupr{min-height:40px}}</style>
  <div class="card" style="padding:14px;margin-top:8px"><div class="row" style="justify-content:space-between;gap:8px;flex-wrap:wrap"><b>Articoli doppi in questa vista</b><span class="row" style="gap:6px;flex-wrap:wrap">${lsIgn().size?`<button class="btn sm ghost" data-lsign="*">Mostra di nuovo gli esclusi (${lsIgn().size})</button>`:''}${V.doppio.length>1?`<button class="btn sm primary" data-lsmerge="*">Unisci i doppioni certi (${V.doppio.length})</button>`:''}</span></div>
  ${sez('doppio','Doppioni certi','Stesso articolo e stesso costo. Resta quello selezionato, con lo storico di tutti.')}${sez('scelta','Da scegliere','Codice o costo diverso: scegli tu quale tenere, uno per volta.')}
  ${V.diverso.length?`<details style="margin-top:12px"><summary><b>Stessa descrizione, articoli diversi (${V.diverso.length})</b></summary><p class="hint" style="margin:4px 0">Codici e prezzi diversi (es. serie Linea, Plana, Arké): non si uniscono. Per distinguerli aggiungi la serie alla descrizione.</p>${V.diverso.slice(0,60).map(a=>`<div class="dupg"><b>${h(String(a[0].desc||'').slice(0,140))}</b><span class="muted">${a.map(x=>h((x.cod||'senza codice')+' '+(x.costo||'—')+' €')).join(' · ')}</span></div>`).join('')}</details>`:''}
  ${G.length?'':'<p class="hint" style="margin:6px 0 0">Nessun articolo doppio.</p>'}</div>`; }
document.addEventListener('change',e=>{ const t=e.target; if(t&&t.dataset&&t.dataset.duptieni!==undefined){ (S.dupTieni||(S.dupTieni={}))[t.dataset.duptieni]=t.value; } });
/* unisce i gruppi scelti; restituisce quello che serve per annullare */
async function lsUnisciGruppo(ids,tieni){ const xs=ids.map(id=>byId('listino',id)).filter(Boolean); const keep=xs.find(x=>x.id===tieni); if(xs.length<2||!keep) return null; const J=(o)=>JSON.parse(JSON.stringify(o));
  const prima=xs.map(J), toccate=[]; const dm=(d)=>{ const m=/(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(d||''); return m?m[3]+m[2].padStart(2,'0')+m[1].padStart(2,'0'):String(d||''); };
  const o=J(keep); for(const x of xs){ if(x===keep) continue; for(const k of ['cod','um','costo','grp','mo','ore','mat','listino','sconto','ean','forn']) if((o[k]==null||o[k]==='')&&x[k]!=null&&x[k]!=='') o[k]=x[k]; if(!(o.comp||[]).length&&(x.comp||[]).length) o.comp=J(x.comp); }
  const seen=new Set(); o.storico=xs.flatMap(x=>x.storico||[]).filter(t=>{ const k=t.d+'|'+t.c+'|'+(t.fonte||''); if(seen.has(k)) return false; seen.add(k); return true; }).sort((a,b)=>dm(a.d).localeCompare(dm(b.d)));
  { const u=(keep.storico||[]).slice(-1)[0]; if(u){ o.storico=o.storico.filter(t=>!(t.d===u.d&&t.c===u.c&&(t.fonte||'')===(u.fonte||''))); o.storico.push(u); } } /* in fondo resta il prezzo in vigore */
  await putDoc('listino',o);
  /* le analisi interne che usavano un codice tolto passano al codice tenuto (il costo della riga non cambia) */
  const K=(s)=>Core.clean(String(s||'').trim()), tolti=new Set(xs.filter(x=>x!==keep).map(x=>K(x.cod)).filter(k=>k&&k!==K(o.cod)));
  if(tolti.size&&o.cod) for(const y of S.data.listino.slice()){ if(!(y.comp||[]).some(r=>tolti.has(K(r.cod)))) continue; toccate.push(J(y)); await putDoc('listino',{...y,comp:y.comp.map(r=>tolti.has(K(r.cod))?{...r,cod:o.cod}:r)}); }
  for(const x of xs) if(x.id!==tieni) await delDoc('listino',x.id);
  return {prima,toccate,n:xs.length-1}; }
function lsDupUnisci(q){ const {byF}=lsScope(); const G=lsDupGroups(byF), gr=q==='*'?G.filter(a=>a.grado==='doppio'):G.filter(a=>a.gid===q&&a.grado!=='diverso'); if(!gr.length) return;
  const P=gr.map(a=>({ids:a.map(x=>x.id),tieni:lsDupTieni(a),a})); const uno=P.length===1, k=uno&&byId('listino',P[0].tieni), via=P.reduce((s,p)=>s+p.ids.length-1,0);
  const msg=uno?`Resta ${k.cod||k.desc} a ${k.costo||'—'} € (${lsReg(k)}). ${via===1?'Viene tolto':'Vengono tolti'}: ${P[0].a.filter(x=>x.id!==P[0].tieni).map(x=>(x.cod||'senza codice')+' a '+(x.costo||'—')+' € ('+lsReg(x)+')').join(', ')}.`:`Unisco ${P.length} gruppi e tolgo ${via} copie. In ogni gruppo resta l’articolo selezionato.`;
  confirmBox(msg,'Unisci',async()=>{ const R=[]; try{ await lsBatch(P.map(p=>async()=>{ const r=await lsUnisciGruppo(p.ids,p.tieni); if(r) R.push(r); }),'Uniti'); }catch(e){ console.error(e); toast('Unione interrotta: '+(e.message||'errore')); }
    render(); const n=R.reduce((s,r)=>s+r.n,0), m=R.reduce((s,r)=>s+r.toccate.length,0); if(!n) return;
    toastUndo(n+(n===1?' copia tolta':' copie tolte')+(m?' · codice aggiornato in '+m+' analisi':''),async()=>{ for(const r of R.reverse()) for(const x of [...r.toccate,...r.prima]) await putDoc('listino',x); render(); toast('Unione annullata'); },15000); }); }
