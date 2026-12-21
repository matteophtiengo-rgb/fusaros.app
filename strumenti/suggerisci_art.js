/* Suggerimenti mentre si scrive nei componenti di un'analisi (codice o descrizione):
   prima gli articoli già nel listino (interno e Metel importato), poi il catalogo Metel. */
(()=>{
  const SEL='input[data-lsae$=":cod"],input[data-lsae$=":d"],input[data-an$=":cod"],input[data-an$=":d"]';
  const ok=(t)=>t&&t.matches&&t.matches(SEL)&&!t.disabled&&(t.dataset.lsae||/:(comp|mat):\d+:(cod|d)$/.test(t.dataset.an||''));
  let box=null, cur=null, voci=[], sel=-1, timer=0, seq=0;
  const chiudi=()=>{ seq++; clearTimeout(timer); if(box){ box.remove(); box=null; } cur=null; voci=[]; sel=-1; };
  const riga=(t)=>{ const m=(t.dataset.lsae||t.dataset.an).match(/(\d+):(cod|d)$/); return m?{i:m[1],k:m[2]}:null; };
  const campo=(t,k)=>{ const r=riga(t); if(!r) return null; const a=t.dataset.lsae?`input[data-lsae="${r.i}:${k}"]`:`input[data-an="${t.dataset.an.replace(/:(cod|d)$/,':'+k)}"]`; return document.querySelector(a); };
  const cerca=(q)=>{ const Q=Core.clean(q); const ws=q.toLowerCase().split(/\s+/).filter(Boolean);
    const loc=S.data.listino.filter(x=>lsTipo(x)==='mat'&&lsAllowed(x)&&(()=>{ const s=(String(x.cod||'')+' '+String(x.desc||'')).toLowerCase(); return ws.every(w=>s.includes(w))||(Q&&Core.clean(String(x.cod||'')).includes(Q)); })());
    const pt=(x)=>{ const c=Core.clean(String(x.cod||'')); return (c===Q?0:c.startsWith(Q)?1:2)+(lsReg(x)===LS_MET?0.5:0); };
    loc.sort((a,b)=>pt(a)-pt(b)||String(a.cod).localeCompare(String(b.cod),'it',{numeric:true}));
    return loc.slice(0,8).map(x=>({cod:x.cod||'',desc:x.desc||'',um:x.um||'pz',costo:String(x.costo||''),fonte:lsFonte(x),id:x.id})); };
  const posiziona=()=>{ if(!box||!cur) return; const r=cur.getBoundingClientRect(), vw=innerWidth, vh=innerHeight; const w=Math.min(Math.max(r.width,360),vw-16); let l=Math.min(Math.max(8,r.left),vw-w-8);
    const sotto=vh-r.bottom-8, sopra=r.top-8; const giu=sotto>=200||sotto>=sopra; box.style.left=l+'px'; box.style.width=w+'px';
    if(giu){ box.style.top=(r.bottom+4)+'px'; box.style.bottom='auto'; box.style.maxHeight=Math.max(120,Math.min(340,sotto))+'px'; } else { box.style.bottom=(vh-r.top+4)+'px'; box.style.top='auto'; box.style.maxHeight=Math.max(120,Math.min(340,sopra))+'px'; } };
  const mostra=(msg)=>{ if(!cur) return; if(!box){ box=document.createElement('div'); box.id='fz-sug'; box.setAttribute('role','listbox'); document.body.appendChild(box);
      box.addEventListener('mousedown',e=>e.preventDefault()); box.addEventListener('pointerdown',e=>e.preventDefault());
      box.addEventListener('click',e=>{ const b=e.target.closest('[data-sg]'); if(b) scegli(+b.dataset.sg); }); }
    const h=(s)=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
    let html='', ultimo='';
    voci.forEach((x,i)=>{ if(x.fonte!==ultimo){ ultimo=x.fonte; html+=`<div class="sg-t">${h(x.fonte)}</div>`; } html+=`<button type="button" class="sg-r${i===sel?' on':''}" role="option" data-sg="${i}"><span class="sg-c">${h(x.cod)}</span><span class="sg-d">${h(String(x.desc).slice(0,140))}</span><span class="sg-p">${h(x.um)} · ${h(x.costo||'—')} €</span></button>`; });
    if(msg) html+=`<div class="sg-m">${h(msg)}</div>`; if(!html) html='<div class="sg-m">Nessun articolo trovato</div>';
    box.innerHTML=html; posiziona(); const on=box.querySelector('.on'); if(on) on.scrollIntoView({block:'nearest'}); };
  const scegli=(n)=>{ const x=voci[n]; const t=cur; if(!x||!t) return; const set=(k,v)=>{ const e=campo(t,k)||(k==='cod'||k==='d'?null:document.querySelector(`input[data-an="${t.dataset.an.replace(/:(cod|d)$/,':'+k)}"],input[data-lsae="${riga(t).i}:${k}"]`)); if(e){ e.value=v; e.dispatchEvent(new Event('input',{bubbles:true})); } return e; };
    chiudi(); set('cod',x.cod); set('d',x.desc); set('um',x.um); const c=set('c',x.costo); const q=campo(t,'cod'); if(q) q.dispatchEvent(new Event('change',{bubbles:true}));
    const qt=document.querySelector(t.dataset.lsae?`input[data-lsae="${riga(t).i}:q"]`:`input[data-an="${t.dataset.an.replace(/:(cod|d)$/,':q')}"]`); if(qt) qt.focus(); };
  const avvia=(t)=>{ const q=t.value.trim(); cur=t; if(q.length<2){ chiudi(); return; } voci=cerca(q); sel=voci.length?0:-1; const mio=++seq; mostra(window.fzMetel?'Cerco nel catalogo Metel…':'');
    clearTimeout(timer); if(!window.fzMetel) return;
    timer=setTimeout(async()=>{ const prova=async(x)=>{ try{ return await catSearch(x,null,500); }catch(e1){ await new Promise(r=>setTimeout(r,600)); return await catSearch(x,null,500); } };
      try{ let r=await prova(q); if(mio!==seq||cur!==t) return;
        /* codice scritto come nel nostro listino (SIGLA.CODICE, es. SNR.OVA44012): nel catalogo Metel il codice è senza sigla */
        const m=q.match(/^[A-Za-z0-9]{2,4}\.(\S{4,})$/); if(!(r.rows||[]).length&&m){ r=await prova(m[1]); if(mio!==seq||cur!==t) return; }
        const gia=new Set(voci.map(x=>Core.clean(x.cod)));
        /* il catalogo restituisce fino a 500 righe: le ordino per pertinenza (es. «gri 25» trova GRI25 prima di «zigrinato … 25») */
        const ws=q.toLowerCase().split(/\s+/).filter(Boolean), jn=ws.join(''), esc=(z)=>z.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
        const pt=(x)=>{ const d=String(x.desc||'').toLowerCase(), dn=d.replace(/\s+/g,''); let p=0; if(dn.includes(jn)) p+=10; if(d.startsWith(jn)) p+=2; if(String(x.cod||'').toLowerCase().includes(jn)) p+=8; ws.forEach(w=>{ if(new RegExp('(^|[^a-z0-9])'+esc(w)).test(d)) p+=2; }); return p; };
        (r.rows||[]).map(catRec).filter(x=>!gia.has(Core.clean(x.cod))).map((x,i)=>({x,i,p:pt(x)})).sort((a,b)=>b.p-a.p||a.i-b.i).map(o=>o.x).slice(0,10).forEach(x=>voci.push({cod:x.cod,desc:x.desc,um:x.um||'pz',costo:x.costo,fonte:'Catalogo Metel'+(x.forn?' · '+x.forn:'')}));
        if(sel<0&&voci.length) sel=0; mostra(voci.length?'':'Nessun articolo trovato nel catalogo Metel per «'+q+'»: prova con meno parole o solo il codice'); }catch(_){ if(mio===seq) mostra('Catalogo Metel non raggiungibile in questo momento: riprova tra un attimo'); } },300); };
  document.addEventListener('input',e=>{ const t=e.target; if(e.isTrusted===false) return; if(ok(t)) avvia(t); },true);
  document.addEventListener('keydown',e=>{ if(!box||!cur) return; if(e.key==='Escape'){ chiudi(); return; } if(!voci.length) return;
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){ e.preventDefault(); sel=(sel+(e.key==='ArrowDown'?1:-1)+voci.length)%voci.length; mostra(''); } else if(e.key==='Enter'&&sel>=0){ e.preventDefault(); scegli(sel); } },true);
  document.addEventListener('focusout',e=>{ if(e.target===cur) setTimeout(()=>{ if(document.activeElement!==cur) chiudi(); },150); },true);
  addEventListener('resize',posiziona); document.addEventListener('scroll',e=>{ if(box&&!box.contains(e.target)) posiziona(); },true);
  const st=document.createElement('style'); st.textContent=`#fz-sug{position:fixed;z-index:100000;overflow:auto;background:var(--card,#fff);color:var(--text,#111);border:1px solid var(--line-2,#888);border-radius:var(--radius,10px);box-shadow:var(--shadow,0 8px 24px rgba(0,0,0,.35));padding:4px}
#fz-sug .sg-t{padding:6px 10px 4px;font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:var(--text-2,#666)}
#fz-sug .sg-r{display:grid;grid-template-columns:minmax(80px,auto) 1fr;gap:2px 10px;align-items:baseline;width:100%;min-height:44px;padding:8px 10px;text-align:left;background:transparent;color:inherit;border:0;border-radius:calc(var(--radius,10px) - 2px);font:inherit;cursor:pointer}
#fz-sug .sg-r:hover,#fz-sug .sg-r.on{background:var(--line,rgba(127,127,127,.22))}
#fz-sug .sg-c{font-weight:700;word-break:break-all}#fz-sug .sg-d{font-size:13px;overflow-wrap:anywhere}
#fz-sug .sg-p{grid-column:2;font-size:12px;color:var(--text-2,#666)}
#fz-sug .sg-m{padding:10px;font-size:13px;color:var(--text-2,#666)}`; document.head.appendChild(st);
})();
