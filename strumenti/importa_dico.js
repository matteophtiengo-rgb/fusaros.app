/* Importazione delle dichiarazioni di conformità già emesse, dal modello Word usato finora (Allegato I + allegati).
   Legge i dati dal file, li mostra prima di salvare e crea dichiarazione, cliente, indirizzo e materiali senza doppioni;
   il Word originale resta allegato alla dichiarazione. */
const DicoWord=(()=>{
  const W='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const piatto=(s)=>s.replace(/[\u2018\u2019\u02BC`´]/g,"'").replace(/[\u00A0\u2007\u202F]/g,' ');   // stessa lunghezza del testo di partenza
  const pul=(s)=>String(s||'').replace(/[ \t\u00A0]+/g,' ').replace(/ ?\n ?/g,'\n').trim();
  const senzaPunti=(s)=>/^[\s._…-]*$/.test(String(s||''))?'':pul(s);
  // caselle: nel modello sono piccole immagini. Quella spuntata è la più scura; se non si distingue decide la densità al centro
  async function scuro(bytes){ try{ const bm=await createImageBitmap(new Blob([bytes])); const c=document.createElement('canvas'); c.width=bm.width; c.height=bm.height; const x=c.getContext('2d',{willReadFrequently:true}); x.fillStyle='#fff'; x.fillRect(0,0,c.width,c.height); x.drawImage(bm,0,0); const p=x.getImageData(0,0,c.width,c.height).data; let n=0; for(let i=0;i<p.length;i+=4) n+=255-(p[i]+p[i+1]+p[i+2])/3; return n/(p.length/4)/255; }catch(e){ return null; } }
  async function leggi(file){
    if(/\.doc$/i.test(file.name)) throw new Error('formato .doc vecchio: aprilo in Word e salvalo come .docx');
    if(!/\.docx$/i.test(file.name)) throw new Error('non è un file Word .docx');
    if(typeof JSZip==='undefined') throw new Error('componente per leggere Word non caricato: ricarica la pagina');
    let zip; try{ zip=await JSZip.loadAsync(await file.arrayBuffer()); }catch(e){ throw new Error('file danneggiato o non leggibile'); }
    const doc=zip.file('word/document.xml'); if(!doc) throw new Error('file Word non leggibile');
    const xml=await doc.async('string'); const rels={}; const rf=zip.file('word/_rels/document.xml.rels');
    if(rf) for(const r of new DOMParser().parseFromString(await rf.async('string'),'application/xml').getElementsByTagName('Relationship')) if(/image/.test(r.getAttribute('Type')||'')) rels[r.getAttribute('Id')]=r.getAttribute('Target');
    const dom=new DOMParser().parseFromString(xml,'application/xml');
    const righe=[], usate=[];
    const corri=(n,o)=>{ for(const k of n.childNodes){ const t=k.localName;
      if(t==='t') o.s+=k.textContent; else if(t==='tab') o.s+=' '; else if(t==='br'||t==='cr') o.s+='\n';
      else if(t==='sym'){ const c=(k.getAttributeNS(W,'char')||'').toUpperCase(); if(/^F0(FD|FE|52|54)$/.test(c)) o.s+='[X]'; else if(/^F0(A8|6F|A3|2A)$/.test(c)) o.s+='[ ]'; }
      else if(t==='imagedata'||t==='blip'){ const a=[...k.attributes].find(x=>x.localName==='id'||x.localName==='embed'); if(a&&rels[a.value]){ usate.push(rels[a.value]); o.s+=`\uE000${rels[a.value]}\uE001`; } }
      else if(t==='pPr'||t==='rPr'||t==='del'||t==='instrText'||t==='Fallback') continue; else if(k.childNodes.length) corri(k,o); } };
    for(const p of dom.getElementsByTagNameNS(W,'p')){ const o={s:''}; corri(p,o); righe.push(o.s); }
    // quali immagini sono caselle spuntate
    const nomi=[...new Set(usate)], buio={}; for(const n of nomi){ const f=zip.file('word/'+n.replace(/^\/?(word\/)?/,'')); buio[n]=f?await scuro(await f.async('uint8array')):null; }
    const val=nomi.filter(n=>buio[n]!=null).map(n=>buio[n]); const mn=Math.min(...val), mx=Math.max(...val); let soglia=mx-mn>0.03?(mx+mn)/2:0.26;
    let T=righe.join('\n').replace(/\uE000(.*?)\uE001/g,(m,n)=>buio[n]==null?'[?]':buio[n]>soglia?'[X]':'[ ]').replace(/☒|☑/g,'[X]').replace(/☐/g,'[ ]');
    let pie=''; for(const n of Object.keys(zip.files).filter(x=>/^word\/(footer|header)\d*\.xml$/.test(x)).sort()){ const d=new DOMParser().parseFromString(await zip.file(n).async('string'),'application/xml'); pie+=[...d.getElementsByTagNameNS(W,'p')].map(p=>{ const o={s:''}; corri(p,o); return o.s; }).join('\n')+'\n'; }
    return estrai(T,pie,file.name,MatImport.fromDocxXml(xml));
  }
  // «NOME, VIA, CIVICO, COMUNE, PROV» (anche con CAP, P.IVA, C.F. o provincia tra parentesi)
  function soggetto(t){ const o={nome:'',via:'',civ:'',cap:'',comune:'',prov:'',piva:'',cf:''}; let s=pul(t).replace(/\n/g,' ');
    s=s.replace(/,?\s*(?:p(?:art)?\.? ?iva|partita iva)[\s:.]*(?:IT)?\s*(\d{11})/i,(m,x)=>{ o.piva=x; return ''; }).replace(/,?\s*(?:c\.? ?f\.?|cod(?:ice|\.)? ?fisc(?:ale|\.)?)[\s:.]*([A-Z0-9]{11,16})/i,(m,x)=>{ o.cf=x.toUpperCase(); return ''; });
    const P=s.split(',').map(x=>x.trim()).filter(Boolean); if(!P.length) return o;
    if(P.length>2&&/^\(?[A-Z]{2}\)?$/i.test(P[P.length-1])) o.prov=P.pop().replace(/[()]/g,'').toUpperCase();
    if(P.length>1){ let c=P[P.length-1]; const m=/^(.*?)\s*\(([A-Z]{2})\)$/i.exec(c); if(m){ c=m[1]; o.prov=m[2].toUpperCase(); }
      const k=/^(\d{5})\s+(.*)$/.exec(c); if(k){ o.cap=k[1]; c=k[2]; } P.pop(); o.comune=c; if(P.length>1&&/^\d{5}$/.test(P[P.length-1])) o.cap=P.pop(); }
    if(P.length>1&&/^(n\.? ?)?(\d+[\w\s\/.-]{0,8}|s\.?n\.?c?\.?)$/i.test(P[P.length-1])) o.civ=P.pop().replace(/^n\.? ?/i,'');
    if(P.length>1){ o.via=P.pop(); if(!o.civ){ const m=/^(.*\D)\s+(?:n\.? ?)?(\d+\s?(?:[\/-]?\s?\w{1,3})?)$/.exec(o.via); if(m){ o.via=m[1].trim(); o.civ=m[2]; } } }
    o.nome=P.join(', '); return o; }
  function norme(t){ return pul(t).split(/;|\n/).map(x=>x.trim().replace(/^norm[ae]\s+/i,'').replace(/^D\.?M\.?\s*(?=\d)/i,'D.M. ').replace(/^D\.?P\.?R\.?\s*(?=\d)/i,'D.P.R. ').replace(/[.,]+$/,'')).filter(Boolean).filter((x,i,a)=>a.indexOf(x)===i).join('; '); }
  function estrai(T,pie,nome,mat){
    const N=piatto(T); const U=N.replace(/\n/g,' ');
    if(!/dichiarazione di conformit/i.test(N)||!/sottoscritto/i.test(N)) throw new Error('non sembra una dichiarazione di conformità');
    const g=(re,i=1)=>{ const m=re.exec(U); if(!m||m[i]==null) return ''; const a=U.indexOf(m[i],m.index); return pul(T.slice(a,a+m[i].length).replace(/\n/g,' ')); };
    const ck=(lab)=>{ const m=new RegExp('\\[([X ?])\\]\\s*'+lab,'i').exec(U); return m?m[1]==='X':undefined; };
    const v={}, c={}, avvisi=[]; const metti=(k,x)=>{ if(x) v[k]=x; };
    // impresa
    metti('imp_resp',g(/sottoscritto (.+?), titolare/i)); metti('imp_rag',g(/dell'impresa (.+?), operante/i)); metti('imp_settore',g(/operante nel settore (.+?), con sede/i));
    metti('imp_via',g(/con sede in (.+?)\s*,?\s+n\. ?\S+, comune/i)); metti('imp_civ',g(/con sede in .+? n\. ?(\S+), comune/i)); metti('imp_comune',g(/, comune di (.+?) ?\(\w\w\), tel/i)); metti('imp_prov',g(/, comune di .+? ?\((\w\w)\), tel/i));
    metti('imp_tel',g(/tel\.? ?([\d+][\d .\/-]*\d)/i)); metti('imp_piva',g(/part(?:ita|\.)? ?iva:? ?(\d{11})/i));
    metti('imp_cciaa',g(/Camera C\.?I\.?A\.?A\.? di (.+?) n\. ?\S/i)); metti('imp_rea',g(/Camera C\.?I\.?A\.?A\.? di .+? n\. ?([A-Z]{0,2}[ -]?\d+)/i));
    c.imp_rea_chk=ck('iscritta nel registro'); c.imp_art_chk=ck("iscritta all'albo");
    const ap=g(/imprese artigiane \([^)]*\) di\s+(.*?)\s*n\. ?(?:\d|\s)/i), an=g(/imprese artigiane \([^)]*\) di .*?n\. ?(\d\S*)/i); metti('imp_art_prov',an?ap:''); metti('imp_art_num',an);
    // impianto
    metti('imp_descr',g(/\(descrizione schematica\):? *(.+?),? *inteso come/i)); if(!v.imp_descr) avvisi.push('descrizione dell’impianto non trovata');
    [['int_nuovo','nuovo impianto'],['int_trasf','trasformazione'],['int_ampl','ampliamento'],['int_manut','manutenzione straordinaria'],['int_altro','altro(?! ?i)']].forEach(([k,l])=>c[k]=!!ck(l));
    [['uso_ind','industriale'],['uso_civ','civile'],['uso_com','commercio'],['uso_altri','altri usi']].forEach(([k,l])=>c[k]=!!ck(l));
    if(c.int_altro) metti('int_altro_txt',senzaPunti(g(/\] *altro *[:(]? *([^[]*?)\)? *commissionato/i))); if(c.uso_altri) metti('uso_altri_txt',senzaPunti(g(/\] *altri usi *[:(]? *([^[]*?)\)? *(?:L'impianto ha|DICHIARA)/i)));
    metti('el_kw',g(/potenza massima impegnabile di ([\d.,]+) ?kW/i));
    // committente, luogo, proprietario
    const com=soggetto(g(/commissionato da (.+?),? *installat[oi] nei locali/i)); const prop=soggetto(g(/di propriet[àa]'? di (.+?),? *in edificio adibito/i));
    const loc={via:'',civ:'',comune:g(/locali siti nel comune di (.+?) *(?:\(\w\w\)|,)/i),prov:g(/locali siti nel comune di [^,]+?\((\w\w)\)/i).toUpperCase(),scala:'',piano:'',int:''};
    let L=g(/locali siti nel comune di [^,]+?, *(.+?),? *di propriet[àa]/i);
    for(const [k,re] of [['scala',/,? *scala:? *([^,]+)/i],['piano',/,? *piano:? *([^,]+)/i],['int',/,? *(?:interno|int\.):? *([^,]+)/i]]) L=L.replace(re,(m,x)=>{ loc[k]=senzaPunti(x); return ''; });
    const LP=L.split(',').map(x=>x.trim()).filter(Boolean); if(LP.length>1&&/^(n\.? ?)?(\d|s\.?n)/i.test(LP[LP.length-1])) loc.civ=LP.pop().replace(/^n\.? ?/i,''); loc.via=LP.join(', ');
    if(!loc.civ){ const m=/^(.*\D)\s+(?:n\.? ?)?(\d+\s?(?:[\/-]?\s?\w{1,3})?)$/.exec(loc.via); if(m){ loc.via=m[1].trim(); loc.civ=m[2]; } }
    const uguali=!prop.nome||Core.normName(prop.nome)===Core.normName(com.nome); if(uguali) ['via','civ','cap','comune','prov','piva','cf'].forEach(k=>{ if(!com[k]) com[k]=prop[k]; });
    [com,prop].forEach(o=>{ if(o.comune&&!o.prov&&Core.clean(o.comune)===Core.clean(loc.comune)) o.prov=loc.prov; });
    if(!com.nome) avvisi.push('committente non trovato'); if(!loc.comune) avvisi.push('luogo dell’impianto non trovato');
    // dichiara e allegati
    Object.assign(c,{ d_prog:ck('rispettato il progetto'), d_norme:ck('seguito la norm'), d_comp:ck('installato componenti'), d_contr:ck("controllato l'impianto"),
      ao_prog:ck('progetto ai sensi degli art'), ao_rel:ck('relazione con tipologi'), ao_schema:ck('schema di impianto'), ao_rif:ck('riferimento a dichiarazioni'), ao_cert:ck('copia del certificato'), ao_att:ck('attestazione di conformit'),
      af_istr:ck("istruzioni per l'uso"), af_descr:ck("descrizione completa dell'intervento"), af_verif:ck('rapporto (?:delle|di) verific'),
      rel_compat:ck("L'impianto è compatibile"), rel_idonei:ck('I componenti sono idonei'), rel_info:ck('Eventuali informazioni') });
    Object.keys(c).forEach(k=>c[k]=!!c[k]);
    metti('norme_txt',norme(g(/applicabile all'impiego:? *(.+?) *\[[X ?]\]/i))); metti('prog_txt',senzaPunti(g(/redatto ai sensi dell'art\. ?5 *(?:da(?:l|ll')?|:)? *(.*?) *\[[X ?]\]/i)));
    metti('dico_data',g(/\bdata:? *(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4})/i).split(/[\/.-]/).map(x=>x.padStart(2,'0')).join('/')); if(!/^\d\d\/\d\d\/\d{4}$/.test(v.dico_data||'')){ delete v.dico_data; avvisi.push('data non trovata: sarà quella di oggi'); }
    const pn=/DI\.?CO\.?\s*(?:n[.°]*)?\s*[-–:]?\s*(\d[\w\/.-]*)/i.exec(piatto(pie)); const fn=/(\d[\w-]*)\s*(?:\(\d+\))?\.docx$/i.exec(nome); v.dico_num=pn?pn[1]:fn?fn[1]:''; if(!pn) avvisi.push(fn?'numero preso dal nome del file: controllalo':'numero non trovato');
    // pagine degli allegati: da un titolo al titolo successivo
    const righe=N.split('\n'), vere=T.split('\n'); const TIT=[/^istruzioni per l'uso e la manutenzione dell'impianto$/i,/^descrizione completa dell'intervento eseguito$/i,/^relazione con tipologi\w+ de[il] materiali/i,/^allegati alla dichiarazione/i];
    const blocco=(re,salta)=>{ let i=-1; righe.forEach((x,k)=>{ if(re.test(x.trim())) i=k; }); if(i<0) return ''; let j=righe.findIndex((x,k)=>k>i&&TIT.some(t=>t.test(x.trim()))); if(j<0) j=righe.length; const out=[]; for(let k=i+1;k<j;k++) if(!salta.some(s=>s.test(righe[k].trim()))) out.push(vere[k]); return out.join('\n').replace(/[ \t]+/g,' ').replace(/ ?\n ?/g,'\n').replace(/\n{3,}/g,'\n\n').trim(); };
    metti('istr_testo',blocco(TIT[0],[/^in conformità a quanto previsto dal D\.?M\.? ?37/i,/^istruzioni$/i]));
    metti('descr_full',senzaPunti(blocco(TIT[1],[/^nel modulo della presente dichiarazione/i,/^nel seguito si riporta la descrizione/i])));
    metti('rel_info_txt',senzaPunti((/Eventuali informazioni sul numero[^\n]*\n([\s\S]*)$/i.exec(N)||[])[1]));
    if(c.ao_rel&&!mat.length) avvisi.push('tabella dei materiali non trovata'); if(c.ao_rif) avvisi.push('cita dichiarazioni precedenti: aggiungile a mano');
    if(c.int_nuovo&&c.rel_compat) avvisi.push('“compatibile con gli impianti preesistenti” è spuntato su un nuovo impianto: nel modulo del portale non compare');
    if(N.includes('[?]')) avvisi.push('alcune caselle non si leggono: controlla le spunte');
    const tp=Rules.detectTypes(v.imp_descr+' '+(v.descr_full||'')), t1=Rules.detectTypes(v.imp_descr); const A=(t1.length?t1:tp).filter(isA);
    const tipo=A.find(x=>x!=='el')||(A.length?'el':t1.filter(isB)[0]||'el');
    return { v, c, com, prop, uguali, loc, mat, tipo, avvisi };
  }
  return { leggi, soggetto };
})();

async function importaDico(files){
  if(isViewer()){ toast(VIEWER_MSG); return; }
  const layer=$('#layer'); const L=[]; let stato='emessa', lavora='';
  const attesa=(t)=>{ layer.innerHTML=`<div class="scrim" role="dialog" aria-modal="true"><div class="modal"><header><h2>Importa dichiarazioni</h2></header><div class="mbody"><p role="status" style="margin:0 0 14px">${h(t)}</p></div></div></div>`; };
  const cand=(o)=>o.nome?Core.findDups('clienti',o,S.data.clienti,0.7):{exact:[],similar:[]};
  let k=0; for(const f of files){ attesa(`Leggo ${++k} di ${files.length}: ${f.name}`);
    const x={f,on:false,job:''}; L.push(x);
    try{ x.r=await DicoWord.leggi(f); const n=x.r.v.dico_num, d=x.r.v.dico_data; const stesse=S.data.dico.filter(y=>n&&String(y.values?.dico_num||'').trim()===n);
      x.gia=stesse.some(y=>y.values?.dico_data===d); x.num=!x.gia&&stesse.length>0; x.rip=L.some(y=>y!==x&&y.r&&n&&y.r.v.dico_num===n&&y.r.v.dico_data===d); x.on=!x.gia&&!x.rip;
      const q=cand(x.r.com); x.cc=[...q.exact,...q.similar.slice(0,4)]; x.cli=q.exact[0]?.id||''; }
    catch(e){ x.err=e.message||String(e); } }
  const uso=(c)=>({uso_civ:'civile',uso_com:'commercio',uso_ind:'industriale',uso_altri:'altri usi'})[['uso_ind','uso_civ','uso_com','uso_altri'].find(y=>c[y])]||'';
  const ind=(o)=>[[o.via,o.civ].filter(Boolean).join(' '),[o.comune,o.prov&&`(${o.prov})`].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const interv=(c)=>({int_nuovo:'nuovo impianto',int_trasf:'trasformazione',int_ampl:'ampliamento',int_manut:'manutenzione straordinaria',int_altro:'altro'})[RGROUPS.int.find(y=>c[y])]||'non indicato';
  const scheda=(x,i)=>{ if(x.err) return `<div class="dwi"><div class="dwt"><b>${h(x.f.name)}</b><span class="pill warn">non importabile</span></div><p class="muted" style="margin:4px 0 0">${h(x.err)}</p></div>`;
    const {v,c,com,prop,uguali,loc,mat,avvisi}=x.r; const nm=mat.filter(m=>!Core.findDups('materiali',m,S.data.materiali).exact.length).length;
    return `<div class="dwi${x.on?'':' off'}"><label class="chk dwt"><input type="checkbox" data-dwon="${i}" ${x.on?'checked':''}><span><b>DiCo ${h(v.dico_num||'senza numero')}</b> del ${h(v.dico_data||today())} · ${h(com.nome||'committente non trovato')}</span></label>
     ${x.gia?'<span class="pill neutral">già in archivio</span>':x.rip?'<span class="pill neutral">ripetuta tra i file scelti</span>':x.num?'<span class="pill warn">numero già usato da un’altra DiCo</span>':''}
     <p style="margin:6px 0 0">${h(v.imp_descr||'')}</p><p class="muted" style="margin:2px 0 0">${h(ind(loc))} · ${h(interv(c))}${v.el_kw?` · ${h(v.el_kw)} kW`:''} · ${mat.length} materiali${nm?` (${nm} nuovi)`:''}</p>
     ${avvisi.length?`<ul class="dwa">${avvisi.map(a=>`<li>${h(a)}</li>`).join('')}</ul>`:''}
     <div class="grid" style="margin-top:8px"><div class="fld s4"><label for="dw-t${i}">Tipologia</label><select id="dw-t${i}" data-dwt="${i}">${Rules.TYPES.map(t=>`<option value="${t.id}" ${x.r.tipo===t.id?'selected':''}>${h(t.label)}</option>`).join('')}</select></div>
      <div class="fld s5"><label for="dw-c${i}">Committente</label><select id="dw-c${i}" data-dwc="${i}"><option value="">Nuovo cliente: ${h(com.nome)}</option>${x.cc.map(y=>`<option value="${y.id}" ${x.cli===y.id?'selected':''}>In archivio: ${h([y.nome,y.comune].filter(Boolean).join(', '))}</option>`).join('')}</select></div>
      <div class="fld s3"><label for="dw-j${i}">N. lavoro</label><input type="text" id="dw-j${i}" data-dwj="${i}" value="${h(x.job)}" placeholder="facoltativo" autocomplete="off"></div></div>
     <details class="more" data-dwd="${i}" ${x.ap?'open':''}><summary>Vedi tutti i dati letti</summary><dl class="dwl">${[['File',x.f.name],['Committente',[com.nome,ind(com),com.piva&&'P.IVA '+com.piva,com.cf&&'C.F. '+com.cf].filter(Boolean).join(', ')],['Proprietario',uguali?'è il committente':[prop.nome,ind(prop)].filter(Boolean).join(', ')],['Uso',uso(c)+(v.uso_altri_txt?': '+v.uso_altri_txt:'')],['Norme',v.norme_txt],['Dichiara',[c.d_prog&&'progetto rispettato',c.d_norme&&'norme seguite',c.d_comp&&'componenti adatti',c.d_contr&&'controlli positivi'].filter(Boolean).join(', ')],['Allegati',[c.ao_prog&&'progetto',c.ao_rel&&'relazione materiali',c.ao_schema&&'schema',c.ao_rif&&'DiCo precedenti',c.ao_cert&&'certificato requisiti',c.ao_att&&'attestazione materiali',c.af_istr&&'istruzioni',c.af_descr&&'descrizione completa',c.af_verif&&'verifiche'].filter(Boolean).join(', ')],['Descrizione completa',v.descr_full],['Materiali',mat.map(m=>[m.den,m.mod,m.cost,[m.ce&&'CE',m.imq&&'IMQ'].filter(Boolean).join('/')].filter(Boolean).join(' · ')).join('\n')],['Istruzioni',v.istr_testo?`testo del file (${v.istr_testo.length} caratteri)`:'']].map(([a,b])=>`<dt>${a}</dt><dd>${h(b||'—')}</dd>`).join('')}</dl></details></div>`; };
  const draw=()=>{ const n=L.filter(x=>x.on&&!x.err).length; const top=$('.modal',layer)?.scrollTop||0;
    layer.innerHTML=`<div class="scrim" role="dialog" aria-modal="true" aria-label="Importa dichiarazioni"><div class="modal" style="width:min(900px,100%)"><header><h2>Importa ${L.length===1?'dichiarazione':L.length+' dichiarazioni'}</h2><button class="btn ghost" data-close aria-label="Chiudi">✕</button></header>
     <div class="mbody"><div class="row" style="margin-bottom:10px"><label for="dw-stato">Importa come</label><select id="dw-stato"><option value="emessa" ${stato==='emessa'?'selected':''}>Emessa</option><option value="bozza" ${stato==='bozza'?'selected':''}>Bozza</option></select><span class="muted">Il Word originale resta allegato alla dichiarazione.</span></div>${L.map(scheda).join('')}</div>
     <footer><button class="btn" data-close>Annulla</button><button class="btn primary" id="dw-go" ${n?'':'disabled'}>Importa ${n===1?'1 dichiarazione':n+' dichiarazioni'}</button></footer></div></div>`; const m=$('.modal',layer); if(m) m.scrollTop=top; };
  const chiudi=()=>{ layer.innerHTML=''; layer.onclick=layer.onchange=layer.oninput=null; };
  draw();
  layer.oninput=e=>{ const j=e.target.dataset?.dwj; if(j!==undefined) L[+j].job=e.target.value; };
  layer.onchange=e=>{ const t=e.target, s=t.dataset||{}; if(t.id==='dw-stato') stato=t.value; else if(s.dwt!==undefined) L[+s.dwt].r.tipo=t.value; else if(s.dwc!==undefined) L[+s.dwc].cli=t.value; else if(s.dwon!==undefined){ L[+s.dwon].on=t.checked; layer.querySelectorAll('details[data-dwd]').forEach(d=>L[+d.dataset.dwd].ap=d.open); draw(); $(`[data-dwon="${s.dwon}"]`,layer)?.focus(); } };
  layer.onclick=async e=>{ if(lavora) return; if(e.target.closest('[data-close]')){ chiudi(); return; } if(e.target.id!=='dw-go') return;
    lavora='si'; const creati=[], err=[]; let fatte=0, fsenza=0; const scelte=L.filter(x=>x.on&&!x.err); const crea=async(col,o)=>{ const r=await putDoc(col,o); creati.push([col,r.id]); return r; };
    const cliente=async(o,id)=>{ if(id&&byId('clienti',id)) return byId('clienti',id); const ex=Core.findDups('clienti',o,S.data.clienti).exact[0]; return ex||crea('clienti',{nome:o.nome,cf:o.cf,piva:o.piva,via:o.via,civ:o.civ,cap:o.cap,comune:o.comune,prov:o.prov}); };
    for(const x of scelte){ attesa(`Salvo ${fatte+err.length+1} di ${scelte.length}: DiCo ${x.r.v.dico_num||''}`);
      try{ const {v,c,com,prop,uguali,loc,mat,tipo}=x.r; const d=blankDico();
        const cl=com.nome?await cliente(com,x.cli):null, pr=!uguali&&prop.nome?await cliente(prop,''):null;
        d.types=[tipo]; d.stato=stato; d.numManual=true; d.verifiche=[]; d.autoNorme=[]; d.normeOff=[]; d.cover.on=false; delete d.scad;
        Object.assign(d.opts,{autoNorme:false,autoProg:false,scad:false,allegati:true});
        ['imp_art_prov','imp_art_num','el_kw'].forEach(k=>d.values[k]=''); Object.assign(d.values,{norme_txt:'',istr_testo:'',descr_full:''},v,{dico_data:v.dico_data||today(),job:x.job.trim(),rt_nome:v.imp_resp||d.values.rt_nome,dich_nome:v.imp_resp||d.values.dich_nome}); delete d.values._prog;
        d.istrTypes=[tipo]; d.istrGen=''; d.istrCustom=true;
        const lett=Object.fromEntries(Object.entries(d.checks).filter(([k])=>k.startsWith('lett_'))); d.checks={...lett,...c}; Rules.lettere([tipo]).forEach(l=>d.checks['lett_'+l]=true); const LL=Rules.lettere([tipo]); d.checks.ilett_a=LL.includes('a'); d.checks.ilett_b=LL.includes('b');
        const sg=(o)=>fmtCliente(o); d.values.com_txt=sg(com); d.values.prop_txt=uguali?sg(com):sg(prop);
        Object.assign(d.values,{loc_via:loc.via,loc_civ:loc.civ,loc_comune:loc.comune,loc_prov:loc.prov,loc_scala:loc.scala,loc_piano:loc.piano,loc_int:loc.int});
        const qui=(o)=>o&&o.via&&addrKey(o)===addrKey(loc)&&['scala','piano','int'].every(k=>!loc[k]||Core.clean(o[k])===Core.clean(loc[k])); d.refs={}; if(cl) d.refs.committente=cl.id; if(pr) d.refs.proprietario=pr.id;
        d.party={propSame:uguali,locMode:qui(cl||com)?'com':qui(pr)?'prop':'altro'};
        if(d.party.locMode==='altro'&&loc.via){ const a={clienteId:(pr||cl)?.id||'',via:loc.via,civ:loc.civ,comune:loc.comune,prov:loc.prov,scala:loc.scala,piano:loc.piano,int:loc.int,uso:uso(c)}; d.refs.indirizzo=(Core.findDups('indirizzi',a,S.data.indirizzi).exact[0]||await crea('indirizzi',a)).id; }
        d.materials=[]; for(const m of mat){ const r={den:m.den,mod:m.mod,cost:m.cost,ce:!!m.ce,imq:!!m.imq,doc:m.doc||''}; if(SET().matArchive&&m.den) r.refId=(Core.findDups('materiali',r,S.data.materiali).exact[0]||await crea('materiali',{...r})).id; d.materials.push(r); }
        d.createdBy=S.me?.id||''; d.author=S.me?.id||''; d.importata={file:x.f.name,at:Date.now()};
        try{ if(!AS) throw new Error('archivio file non disponibile'); const up=await AS.upload(x.f,{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}); d.orig={id:up.id,nome:x.f.name,size:x.f.size}; }catch(e2){ fsenza++; }
        await crea('dico',d); fatte++; }
      catch(ex){ console.warn(ex); err.push(`${x.r.v.dico_num||x.f.name}: ${ex&&ex.message||ex}`); } }
    chiudi(); render();
    const msg=`${fatte===1?'1 dichiarazione importata':fatte+' dichiarazioni importate'}${fsenza?` · ${fsenza} senza il Word originale (archivio file non raggiungibile)`:''}${err.length?` · non riuscite: ${err.join('; ')}`:''}`;
    if(creati.length) toastUndo(msg,async()=>{ for(const [col,id] of creati.reverse()){ const o=byId(col,id); if(o?.orig) try{ await AS.delete(o.orig.id); }catch(e3){} await delDoc(col,id); } render(); toast('Importazione annullata'); },15000); else toast(msg,6000); };
}
async function dicoOriginale(id){ if(isViewer()){ toast(VIEWER_MSG); return; } const o=byId('dico',id)?.orig; if(!o) return; try{ const r=await fetch(AS.url(o.id)); if(!r.ok) throw new Error('file non trovato'); const u=URL.createObjectURL(await r.blob()); const a=document.createElement('a'); a.href=u; a.download=o.nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(u),60000); }catch(e){ toast('Non riesco ad aprire il Word originale: '+(e&&e.message||e)); } }
document.addEventListener('click',e=>{ const b=e.target.closest?.('[data-dworig]'); if(b){ e.stopPropagation(); dicoOriginale(b.dataset.dworig); } },true);
document.addEventListener('change',e=>{ if(e.target.id!=='dicofile') return; const F=[...e.target.files]; e.target.value=''; if(F.length) importaDico(F); });
