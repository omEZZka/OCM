(() => {
  const O=window.OCM, h=O.h;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const motion=()=>O.S.opts.anim!==false && !reduced.matches;
  // Animate from the currently displayed position even when a swipe is interrupted.
  O.mountTabs=bar=>{
    const lens=h('i',{class:'nav-lens','aria-hidden':true});
    bar.prepend(lens);
    let flight;
    const sync=animate=>{
      const active=bar.querySelector('.active');
      if(!active||!bar.offsetWidth)return;
      const x=active.offsetLeft+(active.offsetWidth-lens.offsetWidth)/2;
      const prev=lens.getBoundingClientRect().left-bar.getBoundingClientRect().left-bar.clientLeft;
      const dx=x-prev;
      if(flight)flight.cancel();
      lens.style.transform='translateX('+x+'px)';
      if(!animate||!motion()||Math.abs(dx)<1)return;
      const frame=(p,w,y,offset)=>({transform:'translateX('+(prev+p*dx)+'px) scale('+w+','+y+')',offset});
      flight=lens.animate([frame(0,1,1,0),frame(.16,1.28,.88,.18),frame(.72,1.17,.92,.4),
        frame(1.043,.92,1.07,.63),frame(.988,1.025,.99,.83),frame(1,1,1,1)],{duration:480,easing:'ease-out'});
      active.animate([{scale:'.84'},{scale:'1.12',offset:.57},{scale:'1'}],{duration:440});
    };
    new ResizeObserver(()=>sync(false)).observe(bar);
    O.moveLens=()=>sync(true);
    let start;
    bar.addEventListener('pointerdown',e=>{start=e.clientX});
    bar.addEventListener('pointercancel',()=>start=null);
    bar.addEventListener('pointerup',e=>{
      if(start!=null&&Math.abs(e.clientX-start)>22){
        const tab=document.elementFromPoint(e.clientX,e.clientY)?.closest('.glass-tab');
        if(tab){
          tab.click();
          const block=ev=>{ev.stopPropagation();ev.preventDefault()};
          bar.addEventListener('click',block,{once:true,capture:true});
          setTimeout(()=>bar.removeEventListener('click',block,true),70);
        }
      }
      start=null;
    });
  };
  // Клавиатура открыта: нижние вкладки прячем, чтобы чату оставалось место.
  let tall=0;
  const kb=()=>{tall=Math.max(tall,window.innerHeight);const a=document.activeElement;
    document.documentElement.classList.toggle('kb-open',window.innerHeight<tall*.75&&!!a&&/^(TEXTAREA|INPUT)$/.test(a.tagName))};
  window.addEventListener('resize',kb);document.addEventListener('focusout',()=>setTimeout(kb,120));
  window.addEventListener('orientationchange',()=>{tall=0});
  O.desktopTeaser=()=>{
    const s=O.sheet('',h('div',{class:'desktop-teaser'},
      h('div',{class:'dt-bar'},h('span',null,O.tr('Soon','Скоро')),
        h('button',{class:'ibtn','aria-label':O.tr('Close','Закрыть'),onclick:()=>s.close()},O.icon('x'))),
      h('div',{class:'dt-shot'},h('img',{src:'desktop.webp',alt:'Liry Code · Desktop'}),h('i',{'aria-hidden':'true'})),
      h('b',null,O.tr('Liry Code is coming to desktop','Liry Code скоро на компьютерах')),
      h('p',null,O.tr('The same agent, a bigger screen.','Тот же агент, только на большом экране.'))),
      {bare:true,onClose:()=>O.store.set('desktopSeen',true)});
    s.box.classList.add('teaser-sheet');
  };
})();
