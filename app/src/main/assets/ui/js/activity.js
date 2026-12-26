(() => {
  const O=window.OCM, h=O.h;
  O.imageGame=()=>{
    const size=16, cell=24;
    const canvas=h('canvas',{width:size*cell,height:size*cell,'aria-label':O.tr('Snake. Swipe to turn','Змейка. Проведите пальцем для поворота')});
    const ctx=canvas.getContext('2d'), score=h('b');
    const card=h('div',{class:'lc-play lc-gl'},h('header',null,O.tr('Drawing…','Рисую картинку…'),
      h('button',{class:'ibtn',onclick:()=>card.remove(),'aria-label':O.tr('Close','Закрыть')},O.icon('x'))),
      canvas,h('footer',null,O.tr('Swipe to turn','Проведите для поворота'),score));
    let body=[119,118,117,116], food=155, dx=1,dy=0,next,start;
    function draw(){
      ctx.clearRect(0,0,canvas.width,canvas.height);
      ctx.fillStyle=getComputedStyle(card).color;
      for(let pos=0;pos<size*size;pos++){
        const i=body.indexOf(pos),target=pos===food;
        ctx.globalAlpha=target?1:i<0?.24:1-.65*i/body.length;
        ctx.beginPath();
        ctx.arc(cell*(pos%size+.5),cell*(Math.floor(pos/size)+.5),target?7:i<0?1.5:9,0,2*Math.PI);
        if(target){ctx.lineWidth=2;ctx.strokeStyle=ctx.fillStyle;ctx.stroke()}else ctx.fill();
      }
      score.textContent=O.tr('Score ','Счёт ')+(body.length-4);
    }
    function step(){
      if(!card.isConnected)return;
      if(canvas.offsetWidth&&!document.hidden){
        if(next){[dx,dy]=next;next=null}
        const pos=(body[0]%size+dx+size)%size+size*((Math.floor(body[0]/size)+dy+size)%size);
        if(pos!==food)body.pop();
        if(body.includes(pos))body=[119,118,117,116];
        else body.unshift(pos);
        if(body.includes(food)){
          const empty=Array.from({length:size*size},(_,i)=>i).filter(i=>!body.includes(i));
          if(!empty.length){draw();return}
          food=empty[Math.floor(Math.random()*empty.length)];
        }
        draw();
      }
      setTimeout(step,165);
    }
    canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);start=[e.clientX,e.clientY]};
    canvas.onlostpointercapture=()=>start=null;
    canvas.onpointermove=e=>{
      if(!start)return;
      const x=e.clientX-start[0],y=e.clientY-start[1];
      if(Math.max(Math.abs(x),Math.abs(y))<14)return;
      if(Math.abs(x)>Math.abs(y)?!dx:!dy)next=dx?[0,Math.sign(y)]:[Math.sign(x),0];
      start=[e.clientX,e.clientY];
    };
    setTimeout(step,50);
    return card;
  };
  O.inlinePreview=(btn,path)=>{
    const target=path.startsWith('/')?path:O.S.dir+'/'+(path||'index.html');
    const url=O.native.preparePreview(target);
    if(!url)return O.openPreview(path);
    // скрипты включены, чтобы страницей и игрой можно было пользоваться прямо в чате (без доступа к нашему origin)
    const frame=h('iframe',{sandbox:'allow-scripts allow-forms allow-modals allow-pointer-lock',src:url,title:O.basename(target)});
    const panel=h('div',{class:'lc-preview'},h('header',null,O.icon('globe'),h('span',null,O.basename(target)),
      h('button',{class:'ibtn',title:O.tr('Refresh','Обновить'),onclick:()=>frame.src=url},O.icon('refresh')),
      h('button',{class:'ibtn',title:O.tr('Expand','Развернуть'),onclick:()=>O.openPreview(path)},O.icon('out')),
      h('button',{class:'ibtn',title:O.tr('Close','Закрыть'),onclick:()=>panel.remove()},O.icon('x'))),frame);
    if(btn.nextElementSibling?.classList.contains('lc-preview'))btn.nextElementSibling.remove();
    btn.after(panel);
  };
})();
