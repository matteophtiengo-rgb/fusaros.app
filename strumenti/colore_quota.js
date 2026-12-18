/* Colore delle voci e dei capitoli «Da quotare»: complementare all'accento del tema, si aggiorna al cambio di tema o tavolozza. */
(()=>{
  const el=document.createElement('i'); el.style.cssText='position:absolute;width:0;height:0;color:var(--accent,#e08a4c)';
  const aggiorna=()=>{ try{
    document.body.appendChild(el); const m=getComputedStyle(el).color.match(/[\d.]+/g)||[224,138,76]; el.remove();
    let [r,g,b]=m.slice(0,3).map(Number); r/=255; g/=255; b/=255;
    const mx=Math.max(r,g,b), mn=Math.min(r,g,b); let hh=0; const d=mx-mn;
    if(d){ hh=mx===r?((g-b)/d)%6:mx===g?(b-r)/d+2:(r-g)/d+4; hh=(hh*60+360)%360; }
    const dark=(document.documentElement.getAttribute('data-theme')||'')!=='light';
    const H=Math.round((hh+180)%360), S=78, L=dark?62:44;
    const c=`hsl(${H} ${S}% ${L}%)`;
    if(document.documentElement.style.getPropertyValue('--quota')!==c) document.documentElement.style.setProperty('--quota',c);
  }catch(_){} };
  const avvia=()=>{ aggiorna(); new MutationObserver(aggiorna).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme','data-palette','data-look','class']}); setInterval(aggiorna,3000); };
  if(document.body) avvia(); else document.addEventListener('DOMContentLoaded',avvia);
})();
