/* Ogni ridisegno della pagina (render) rimette la posizione in alto: qui si ricorda dove eri
   (pagina e riquadri con la propria barra di scorrimento) e la si rimette dopo il ridisegno. */
(()=>{ const _render=render;
  const scorrevoli=()=>[...document.querySelectorAll('body *')].filter(e=>e.scrollTop>0&&e.scrollHeight>e.clientHeight&&/(auto|scroll)/.test(getComputedStyle(e).overflowY));
  const chiave=e=>{ const sel=e.tagName.toLowerCase()+(e.id?'#'+e.id:'')+(e.className&&typeof e.className==='string'?'.'+e.className.trim().split(/\s+/).join('.'):''); const stessi=[...document.querySelectorAll(sel)]; return {sel,i:stessi.indexOf(e)}; };
  render=function(){ const y=window.scrollY, x=window.scrollX; let dentro=[]; try{ dentro=scorrevoli().filter(e=>!e.closest('.scrim')).map(e=>({...chiave(e),top:e.scrollTop})); }catch(_){}
    const r=_render.apply(this,arguments);
    const ripristina=()=>{ try{ dentro.forEach(k=>{ const e=document.querySelectorAll(k.sel)[k.i]; if(e&&Math.abs(e.scrollTop-k.top)>2) e.scrollTop=k.top; }); if(y>0&&Math.abs(window.scrollY-y)>2) window.scrollTo(x,y); }catch(_){} };
    ripristina(); requestAnimationFrame(ripristina); return r; };
})();
