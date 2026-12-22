/* Marchio IMQ nella relazione dei materiali: controlla che sia dichiarato solo se risulta davvero.
   La marcatura CE la mette il costruttore, l'IMQ è volontario e vale per costruttore e modello precisi.
   Elenco verificato sulle pagine dei costruttori il 22/12/2026: es = si | no | parte (solo alcuni articoli). */
const IMQ_NOTI=[
  {c:/vimar/i,m:/03310|qdsa|distribuzione (dati|segnali)/i,es:'no',t:'la scheda Vimar del quadro segnali riporta solo il CE',u:'https://www.vimar.com/it/it/catalog/product/index/code/03310.1'},
  {c:/vimar/i,m:/centralin|\bv53/i,es:'si',t:'centralini da incasso V53: marchio IMQ nella scheda Vimar',u:'https://faidate.vimar.com/it/it/catalog/product/index/code/0TV53124.B'},
  {c:/vimar/i,m:/view|wireless|domotic|conness|smart/i,es:'parte',t:'il deviatore connesso 30802 ha l’IMQ, il comando tapparelle 30804 nella scheda Vimar riporta il CE: va visto codice per codice',u:'https://www.vimar.com/it/it/catalog/product/index/code/30804'},
  {c:/vimar/i,m:/\b(14203|20203|30203|14209|17039)\b/i,es:'si',t:'marchio IMQ nella scheda Vimar',u:'https://www.vimar.com/it/it/catalog/product/index/code/14203'},
  {c:/vimar/i,m:/linea|plana|eikon|ark|civile/i,es:'parte',t:'le prese della serie hanno l’IMQ, ma non ogni articolo: indica i codici oppure guarda la scheda',u:'https://www.vimar.com/it/it/catalog/product/index/code/30203.B'},
  {c:/bocchiotti|hager|inset/i,m:/\bfmp\w*/i,es:'si',t:'certificato IMQ pubblicato nella scheda Hager Bocchiotti',u:'https://hager.com/it/catalogo/prodotti/b10300-fmp20-tubo-corr-pieg-autoest-nero-3321'},
  {c:/berica/i,m:/h1z2z2/i,es:'si',t:'versione “IMQ” a catalogo Berica: controlla di avere quella',u:'https://bericacavi.com/cavi/solar-cable-h1z2z2-k-cei-en-50618-imq/'},
  {c:/berica/i,m:/fror|b8\d{6}/i,es:'no',t:'la scheda Berica del FROR blu per esterno non riporta l’IMQ',u:'https://bericacavi.com/images/pdf/st_fror_blu.pdf'},
  {c:/qubix/i,m:/./,es:'no',t:'la scheda Qubix riporta l’approvazione Force Technology, non l’IMQ',u:'https://www.qubix.it/wp-content/qb-docs/Documentazione_it/Schede_tecniche/M0502701-dts-ita-04.pdf'},
  {c:/baldassari/i,m:/fg16o?r16|fs17/i,es:'si',t:'certificato IMQ-EFP nel catalogo Baldassari',u:'https://www.baldassaricavi.it/wp-content/themes/baldassaricavi/images/catalog_it.pdf'},
  {c:/triveneta/i,m:/fg16o?r16/i,es:'si',t:'certificato IMQ-EFP CA01.00728',u:'https://www.latrivenetacavi.com/en/filehandler.axd?id=4705'},
  {c:/general ?cavi/i,m:/fg16o?r16|fs17|fs18or18/i,es:'si',t:'IMQ EFP nell’elenco prodotti General Cavi',u:'https://www.generalcavi.com/index.php?action=prodotti'},
  {c:/\bicc\b|italian cable/i,m:/fg16o?r16/i,es:'si',t:'certificato IMQ-EFP CA01.00742',u:'https://icc.it/wp-content/uploads/2021/06/IMQ-EFP_CA01_00742_FG16R16_FG16OH2R16.pdf'},
  {c:/artibeni/i,m:/dispers|dc5/i,es:'no',t:'il catalogo L’Artibeni non riporta l’IMQ per il dispersore',u:'https://www.artibeni.it/wp-content/uploads/2024/11/CatMatElettrico13Edizione.pdf'},
];
const imqGenerico=(c)=>/^\W*$|\bvar[ie]\w*\b|^divers/i.test(String(c||'').trim());
const imqNoto=(m)=>IMQ_NOTI.find(r=>r.c.test(m.cost||'')&&r.m.test(`${m.den||''} ${m.mod||''}`));
// st: ok = va bene; togli = dichiarato ma non risulta; verifica = dichiarato senza prova; metti = risulta ma non è spuntato
function imqCheck(m){ if(!m||!String(m.den||m.mod||'').trim()) return {st:'ok'};
  const ar=m.refId&&byId('materiali',m.refId); const visto=m.imqV||(ar&&ar.imqV&&matExact(m,ar)?ar.imqV:''); const r=imqNoto(m);
  if(!m.imq) return r&&r.es==='si'?{st:'metti',t:r.t,u:r.u}:{st:'ok'};
  if(visto) return {st:'ok'};
  if(imqGenerico(m.cost)) return {st:'verifica',gen:true,t:/cav|cordin|\bf[sg]1[678]/i.test(`${m.den} ${m.mod}`)?'costruttore non indicato: l’IMQ dipende dalla marca. Cerca “IEMMEQU” stampato sulla guaina e scrivi il costruttore':'costruttore non indicato: l’IMQ dipende dalla marca. Scrivi il costruttore'};
  if(!r&&Core.normName(m.cost)===Core.normName(IMP().rag)) return {st:'togli',t:'è un quadro costruito da voi: ha la vostra dichiarazione CE, non il marchio IMQ'};
  if(!r) return {st:'verifica',t:'marchio non ancora verificato: guarda la scheda del costruttore o il prodotto'};
  return r.es==='si'?{st:'ok'}:{st:r.es==='no'?'togli':'verifica',t:r.t,u:r.u}; }
const imqDubbi=(d)=>d.values?.mat_mode==='semplificata'?[]:(d.materials||[]).filter(m=>['togli','verifica'].includes(imqCheck(m).st));
function imqHtml(d){ if(d.values?.mat_mode==='semplificata') return ''; const L=(d.materials||[]).map((m,i)=>({m,i,k:imqCheck(m)})).filter(x=>x.k.st!=='ok'); if(!L.length) return '';
  const riga=({m,i,k})=>`<li><span><b>${h([m.den,m.mod].filter(Boolean).join(' · '))}</b> – ${h(k.t)}${k.u?` (<a href="${h(k.u)}" target="_blank" rel="noopener">fonte</a>)`:''}</span>${isViewer()?'':`<span class="row">${k.st==='metti'?`<button type="button" class="btn sm" data-imqa="metti:${i}">Spunta IMQ</button>`:`<button type="button" class="btn sm" data-imqa="togli:${i}">Togli IMQ</button>${k.st==='verifica'&&!k.gen?`<button type="button" class="btn sm ghost" data-imqa="visto:${i}">Ho visto il marchio</button>`:''}`}</span>`}</li>`;
  const A=L.filter(x=>x.k.st!=='metti'), B=L.filter(x=>x.k.st==='metti');
  return `<div class="imqb" role="status">${A.length?`<b class="warnline">Marchio IMQ da controllare (${A.length})</b><ul>${A.map(riga).join('')}</ul>`:''}${B.length?`<b>IMQ risulta ma non è spuntato (${B.length})</b><ul>${B.map(riga).join('')}</ul>`:''}</div>`; }
function imqAggiorna(){ const b=document.getElementById('imqbox'); if(b&&E()) b.innerHTML=imqHtml(E()); }
document.addEventListener('click',async e=>{ const b=e.target.closest?.('[data-imqa]'); if(!b||S.view!=='edit'||isViewer()) return; const [a,i]=b.dataset.imqa.split(':'); const m=E()?.materials[+i]; if(!m) return;
  if(a==='togli'){ m.imq=false; delete m.imqV; } else if(a==='metti') m.imq=true;
  else { m.imqV=today(); const o=m.refId&&byId('materiali',m.refId); if(o&&matExact(m,o)) await putDoc('materiali',{...o,imq:true,imqV:m.imqV}); }
  markDirty(); rerenderEditor(); });
