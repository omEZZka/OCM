// Новогоднее оформление: снег на фоне, который постепенно наметает на кнопки, круг Лири, поле ввода и карточки.
// Снег сам по себе не осыпается: только если повернуть телефон, нажать на него или (очень нескоро) подует ветер.
(function(root){
/* Чистая логика наклона (tests/unit.js): снег осыпается только при сильном наклоне,
   который держится непрерывно дольше 3 секунд. Краткий наклон и тряска не считаются. */
const TILT={side:7.5,flip:-7,holdMs:3000,keepSide:6,keepFlip:-5.5};
function tiltStep(st,g,now){
  const x=g&&g.x,y=g&&g.y;
  if(x==null||y==null)return{st:{since:null,dir:0},shed:false,flip:false,side:false};
  const flip=y<=TILT.flip,side=Math.abs(x)>=TILT.side,dir=flip?'flip':side?(x>0?1:-1):0;
  if(!dir){
    // гистерезис: чуть отпустили, но наклон всё ещё большой — отсчёт не сбрасываем
    const keep=st.since!=null&&(Math.abs(x)>=TILT.keepSide||y<=TILT.keepFlip);
    return{st:keep?st:{since:null,dir:0},shed:false,flip:false,side:false};
  }
  const since=st.since!=null&&st.dir===dir?st.since:now;
  return{st:{since,dir},shed:now-since>=TILT.holdMs,flip,side};
}
if(typeof module!=='undefined'&&module.exports){module.exports={TILT,tiltStep};return}
const O=root.OCM,S=O.S;
const STEP=3;                                       // ширина столбика снега, px
const FAST=15000,SLOW=285000;                       // половина слоя за 15 с, вторая половина ещё ~5 минут
const WIND_AFTER=540000;                            // ветер только когда намело до предела и прошло 9 минут
const season=()=>{const d=new Date(),m=d.getMonth(),n=d.getDate();return window.__winter===true||m===11||(m===0&&n<=14)};
const wanted=()=>season()&&S.opts.winter!==false;
// [селектор, предельная высота слоя]
const TARGETS=[['.top-menu-btn',10],['.top-right-pill',10],['.liry-ring',10],['.liry-pill',6],['#composer .cbox',15],['.hub-card',11]];
const piles=new Map();                              // сугробы живут, даже пока кнопка скрыта
let cv=null,cx=null,W=0,H=0,visH=0,flakes=[],loose=[],boxes=[],wind=0,raf=0,last=0,age=0,tiltAt=0,drift=0,tilt={since:null,dir:0},lastMeasure=0;
const radCache=new WeakMap();
const rnd=(a,b)=>a+Math.random()*(b-a);
const flake=top=>({x:rnd(0,W),y:top?rnd(-H,0):rnd(0,H),r:rnd(1,2.7),v:rnd(16,38),p:rnd(0,6.28),s:rnd(.4,1.1)});
const viewH=()=>{const vv=window.visualViewport;return vv?vv.height+vv.offsetTop:window.innerHeight};
function size(){
  if(!cv)return;const d=Math.min(1.5,window.devicePixelRatio||1);
  W=window.innerWidth;H=window.innerHeight;visH=viewH();cv.width=W*d;cv.height=H*d;cx.setTransform(d,0,0,d,0,0);
  flakes=Array.from({length:Math.round(Math.min(64,W*H/5500))},()=>flake(false));
}
// верхний край скруглённого прямоугольника в точке x
const edge=(b,x)=>{const r=b.rad,dx=x<b.l+r?b.l+r-x:x>b.l+b.w-r?x-(b.l+b.w-r):0;return b.t+r-Math.sqrt(Math.max(0,r*r-dx*dx))};
function measure(){
  visH=viewH();
  const prev=boxes;boxes=[];
  for(const [q,max] of TARGETS){
    document.querySelectorAll(q).forEach((e,i)=>{
      const r=e.getBoundingClientRect();
      // только видимые верхние края: скрытое клавиатурой/композером и уехавшее за экран не рисуем
      if(r.width<20||r.height<12||r.bottom<0||r.top>=visH||r.right<0||r.left>W)return;
      if(e.checkVisibility&&!e.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))return;
      // верхний край перекрыт композером/шторкой — снега там быть не должно, canvas поверх всего
      const px=(Math.max(r.left,0)+Math.min(r.left+r.width,W))/2,py=r.top+6;
      if(py>=0&&py<visH){const hit=document.elementFromPoint(px,py);
        const cover=hit&&hit.closest&&hit.closest('#composer .cbox,.sheet,.lc-sheet,#pop');
        if(cover&&cover!==e&&!cover.contains(e))return}
      let rad=radCache.get(e);
      if(rad==null){rad=parseFloat(getComputedStyle(e).borderTopLeftRadius)||8;radCache.set(e,rad)}
      rad=Math.min(rad,r.width/2,r.height/2);
      const pad=rad*.3,x0=r.left+pad,n=Math.max(3,Math.floor((r.width-pad*2)/STEP)+1),key=q+'#'+i;
      let p=piles.get(key);
      if(!p||p.n!==n){
        const h=new Float32Array(n),top=new Float32Array(n);
        for(let k=0;k<n;k++){const u=k/(n-1);
          top[k]=Math.pow(Math.sin(Math.PI*(.04+.92*u)),.35)*max*(.82+.12*Math.sin(k*.83+i*2)+.08*Math.sin(k*2.3+q.length));
          if(p)h[k]=p.h[Math.min(p.n-1,Math.round(u*(p.n-1)))]}
        p={n,h,top};piles.set(key,p)}
      boxes.push({el:e,l:r.left,t:r.top,w:r.width,x0,rad,p});
    });
  }
  if(prev.length!==boxes.length)return true;
  for(let i=0;i<boxes.length;i++){const a=prev[i],b=boxes[i];
    if(a.el!==b.el||Math.abs(a.l-b.l)>.5||Math.abs(a.t-b.t)>.5||Math.abs(a.w-b.w)>.5)return true}
  return false;
}
function grow(dt){
  const ms=dt*1000;
  for(const b of boxes){const {h,top,n}=b.p;
    for(let k=0;k<n;k++){const T=top[k];if(h[k]<T)h[k]=Math.min(T,h[k]+T*.5*ms/(h[k]<T*.5?FAST:SLOW))}
  }
  drift=Math.min(1,drift+ms/SLOW);
}
// снежинка легла на кнопку
function land(f,prevY){
  for(const b of boxes){
    const k=Math.round((f.x-b.x0)/STEP);if(k<0||k>=b.p.n)continue;
    const top=edge(b,f.x)-b.p.h[k];
    if(prevY<=top&&f.y>top){
      for(let j=-1;j<=1;j++){const i=k+j;if(i>=0&&i<b.p.n)b.p.h[i]=Math.min(b.p.top[i],b.p.h[i]+(j?.35:.8))}
      return true}
  }
  return false;
}
function puff(x,y,vx,vy){if(loose.length<260)loose.push({x,y,vx:vx+rnd(-26,26),vy:vy+rnd(-34,8),r:rnd(1.3,3.2),a:1})}
// сдуть всё (ветер, переворот вверх ногами)
function blow(vx,vy){
  for(const b of boxes)for(let k=0;k<b.p.n;k+=2){const x=b.x0+k*STEP;if(b.p.h[k]>1)puff(x,edge(b,x)-rnd(0,b.p.h[k]),vx,vy)}
  for(const p of piles.values())p.h.fill(0);
  drift=0;age=0;
}
function frame(t){
  raf=requestAnimationFrame(frame);
  // Замеры раскладки тяжёлые (querySelectorAll/getBoundingClientRect/elementFromPoint),
  // поэтому обновляем их не чаще 4 раз в секунду, а не каждый кадр.
  const needMeasure=!lastMeasure||t-lastMeasure>=250||wind||loose.length;
  const moved=needMeasure?(lastMeasure=t,true,measure()):false;
  if(t-last<32&&!wind&&!loose.length)return;           // в покое 30 кадров в секунду хватает
  const dt=Math.min(.08,(t-last)/1000||.033);last=t;
  grow(dt);
  if(!wind){age+=dt*1000;if(age>WIND_AFTER){wind=5;blow(170,-30)}}
  else wind=Math.max(0,wind-dt);
  const gust=wind?Math.sin(Math.PI*(5-wind)/5)*260:0,dark=document.documentElement.dataset.theme!=='light';
  cx.clearRect(0,0,W,H);
  cx.fillStyle=dark?'rgba(226,234,244,.55)':'rgba(138,166,198,.5)';
  cx.beginPath();
  for(const f of flakes){
    const py=f.y;f.p+=dt*f.s;f.y+=f.v*dt*(1+gust/300);f.x+=(Math.sin(f.p)*9+gust*(.5+f.r/4))*dt;
    if(f.y>visH+4||(!wind&&land(f,py))){Object.assign(f,flake(true));f.y=-4}
    if(f.x>W+4)f.x=-4;else if(f.x<-4)f.x=W+4;
    cx.moveTo(f.x+f.r,f.y);cx.arc(f.x,f.y,f.r,0,6.29);
  }
  cx.fill();
  if(drift>.01){                                         // сугроб у нижнего края
    const hh=Math.min(1,drift*6)*4+drift*6;
    cx.beginPath();cx.moveTo(0,visH);for(let x=0;x<=W+12;x+=12)cx.lineTo(x,visH-hh*(1+.4*Math.sin(x*.047)+.25*Math.sin(x*.013+2)));cx.lineTo(W,visH);cx.closePath();
    cx.fillStyle=dark?'rgba(232,239,247,.8)':'rgba(214,226,240,.85)';cx.fill()}
  cx.fillStyle=dark?'#eef3f8':'#f6f9fe';cx.strokeStyle=dark?'rgba(255,255,255,.35)':'rgba(112,142,182,.72)';cx.lineWidth=1;
  const pushed=document.querySelector('#app.pushed');
  if(pushed){const al=pushed.getBoundingClientRect().left;if(al>0){cx.save();cx.beginPath();cx.rect(al,0,W-al,H);cx.clip()}}
  for(const b of boxes){const {h,n}=b.p;
    let k=0;
    while(k<n){
      while(k<n&&h[k]<.7)k++;
      let e=k;while(e<n&&h[e]>=.7)e++;
      if(e-k<2){k=e+1;continue}
      cx.beginPath();cx.moveTo(b.x0+k*STEP,edge(b,b.x0+k*STEP)+1);
      for(let i=k;i<e;i++){const x=b.x0+i*STEP,v=(h[Math.max(k,i-1)]+h[i]*2+h[Math.min(e-1,i+1)])/4;cx.lineTo(x,edge(b,x)-v*(i===k||i===e-1?.5:1))}
      for(let i=e-1;i>=k;i--){const x=b.x0+i*STEP;cx.lineTo(x,edge(b,x)+1.2+Math.max(0,Math.sin(x*.55))*Math.min(2,h[i]*.18))}
      cx.closePath();cx.fill();cx.stroke();
      k=e;
    }
  }
  if(pushed)cx.restore();
  if(loose.length){
    cx.fillStyle=dark?'#eef3f8':'rgba(150,176,206,.85)';
    loose=loose.filter(p=>{p.vy+=260*dt;p.vx+=gust*dt*1.6;p.x+=p.vx*dt;p.y+=p.vy*dt;p.a-=dt*.55;
      if(p.a<=0||p.y>visH+6||p.x>W+8||p.x<-8)return false;cx.globalAlpha=Math.min(1,p.a*1.6);cx.beginPath();cx.arc(p.x,p.y,p.r,0,6.29);cx.fill();return true});
    cx.globalAlpha=1;
  }
}
// нажали на снег — он осыпается именно в этом месте
function tap(e){
  if(!cv||(e.target.closest&&e.target.closest('.sh-root,.lc-drop-root,.mm')))return;
  const x=e.clientX,y=e.clientY;
  for(const b of boxes){
    const k=Math.round((x-b.x0)/STEP);if(k<-2||k>b.p.n+1)continue;
    const c=Math.max(0,Math.min(b.p.n-1,k)),top=edge(b,b.x0+c*STEP);
    if(y<top-b.p.h[c]-12||y>top+9||b.p.h[c]<1)continue;
    const R=8;                                          // ±24 px вокруг пальца
    for(let i=Math.max(0,c-R);i<=Math.min(b.p.n-1,c+R);i++){
      const cut=b.p.h[i]*Math.min(1,1.35*(1-Math.abs(i-c)/(R+1)));
      if(cut>1){const px=b.x0+i*STEP;puff(px,edge(b,px)-cut,(i-c)*7,-20);puff(px,edge(b,px)-cut*.4,(i-c)*5,0)}
      b.p.h[i]-=cut}
  }
}
// повернули телефон сильно и надолго — снег слетает в ту сторону, куда повернули
function motion(e){
  const g=e.accelerationIncludingGravity;if(!g||g.x==null||!cv)return;
  const r=tiltStep(tilt,g,Date.now());tilt=r.st;
  if(!r.shed)return;
  const now=Date.now();if(now-tiltAt<110)return;tiltAt=now;
  const vx=r.side?(g.x>0?-1:1)*120:0,vy=r.flip?-140:0,amount=r.flip?4:1.2+(Math.abs(g.x)-TILT.side)*.45;
  for(const b of boxes)for(let k=0;k<b.p.n;k++){
    const had=b.p.h[k];if(had<.2)continue;
    b.p.h[k]=Math.max(0,had-amount);
    if(Math.random()<.14){const x=b.x0+k*STEP;puff(x,edge(b,x)-had,vx,vy)}
  }
  drift=Math.max(0,drift-.03);age=0;
}
function stop(){cancelAnimationFrame(raf);raf=0;if(cv){cv.remove();cv=null;cx=null}loose=[];window.removeEventListener('devicemotion',motion);window.removeEventListener('pointerdown',tap,true)}
function start(){
  if(cv)return;
  cv=document.createElement('canvas');cv.id='winter';cv.setAttribute('aria-hidden','true');document.body.append(cv);
  cx=cv.getContext('2d');size();last=0;tilt={since:null,dir:0};
  window.addEventListener('devicemotion',motion,{passive:true});
  window.addEventListener('pointerdown',tap,{capture:true,passive:true});
  raf=requestAnimationFrame(frame);
}
function sync(){if(wanted()&&!document.hidden&&!matchMedia('(prefers-reduced-data: reduce)').matches)start();else stop()}
const resized=()=>{if(cv){size();measure()}};
window.addEventListener('resize',resized);
if(window.visualViewport){visualViewport.addEventListener('resize',resized);visualViewport.addEventListener('scroll',resized)}
document.addEventListener('visibilitychange',sync);
const fill=()=>{let a=0,n=0;for(const b of boxes)for(let k=0;k<b.p.n;k++){a+=b.p.h[k]/b.p.top[k];n++}return n?a/n:0};
O.winter={sync,season,state:()=>({on:!!cv,level:fill(),boxes:boxes.length,wind,tiltSince:tilt.since}),
  syncError:()=>{let m=0;for(const b of boxes){const r=b.el.getBoundingClientRect();m=Math.max(m,Math.abs(r.left-b.l),Math.abs(r.top-b.t))}return m},
  fill:v=>{measure();for(const b of boxes)for(let k=0;k<b.p.n;k++)b.p.h[k]=b.p.top[k]*v},shake:()=>blow(60,0)};
setTimeout(sync,900);
setInterval(sync,3600000);
})(typeof window!=='undefined'?window:globalThis);
