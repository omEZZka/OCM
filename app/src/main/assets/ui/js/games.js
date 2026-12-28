// Liry Arcade: one sheet and one disposable game session.
(function(){
const O=window.OCM,h=O.h;
const cards=[
  ['chess','Шахматы','Игра за белых · история ходов',g=>O.chessGame(g)],
  ['pong','Пинг-понг','Веди ракетку пальцем · до 5 очков',pong],
  ['checkers','Шашки','Русские правила · обязательное взятие',checkers],
  ['tictactoe','Крестики-нолики','Собери три знака в ряд',ttt],
  ['billiards','Бильярд','Забей больше шаров, чем Лири',pool]
];
const clamp=(n,l,r)=>Math.max(l,Math.min(r,n)),pick=a=>a[Math.floor(Math.random()*a.length)];
const levels={},button=(text,onclick)=>h('button',{class:'btn sm',onclick},text);
let room,active,sound=false;
function show(title,content,game=false){
  active?.dispose();active=null;
  if(!room||room._closed||!room.root.isConnected){
    const sh=room=O.sheet(title,null,{full:true,onClose:()=>{
      if(room===sh){active?.dispose();active=null;room=null;}
    }});
    sh.box.classList.add('arcade-room');
    const close=sh.close;
    sh.close=()=>sh===room&&sh._game?O.openArcade():close();
    sh.box.querySelector('.sh-h button').setAttribute('aria-label','Назад');
  }
  room._game=game;room.box.querySelector('.sh-h b').textContent=title;
  room.body.replaceChildren(h('div',{class:'arcade'},content));room.body.scrollTop=0;
  return room;
}
O.openArcade=()=>show('Игровая комната Лири',h('div',null,
  h('div',{class:'arcade-mascot'},'☁️'),h('p',{class:'arcade-note'},'Привет! Во что сыграем?'),
  h('div',{class:'arcade-list'},cards.map(([id,title,desc])=>O.listRow('play',title,desc,O.icon('chevR'),()=>O.openArcadeGame(id))))));
O.openArcadeGame=id=>{
  const card=cards.find(a=>a[0]===id);
  if(!card)return O.toast('Игра не найдена');
  const level=levels[id]??1,reset=()=>O.openArcadeGame(id);
  const cv=h('canvas',{class:'arcade-board','aria-label':card[1]}),c=cv.getContext('2d');
  const stage=h('div',{class:'arcade-stage'},cv),note=h('div',{class:'arcade-note',role:'status'});
  const extra=h('div',{class:'arcade-extra'}),actions=h('div',{class:'arcade-actions'},button('Новая партия',reset));
  const mute=button('',()=>{sound=!sound;sync();if(sound)tone(540);else silence()});
  function sync(){mute.textContent=sound?'Звук ✓':'Звук ×';mute.setAttribute('aria-pressed',String(sound))}
  sync();
  const bar=h('div',{class:'arcade-levels'},['Легко','Средне','Сложно'].map((label,i)=>{
    const b=button(label,()=>{if(i!==level){levels[id]=i;reset()}});
    b.setAttribute('aria-pressed',String(i===level));return b;
  }),mute);
  const host=h('div',{class:'arcade-play'},h('div',null,bar,note),stage,h('div',{class:'arcade-foot'},extra,actions));
  show(card[1],host,true);
  let dead=false,raf=null,timer,audio,last,acc=0;
  function silence(){audio?.close?.();audio=null}
  function tone(freq=420){
    if(dead||!sound||!window.AudioContext)return;
    try{
      audio??=new window.AudioContext();
      const o=audio.createOscillator(),v=audio.createGain(),t=audio.currentTime;
      o.frequency.value=freq;v.gain.value=.045;v.gain.exponentialRampToValueAtTime(.001,t+.095);
      o.connect(v);v.connect(audio.destination);o.start();o.stop(t+.1);
    }catch{/* Optional Web Audio. */}
  }
  function cancel(){clearTimeout(timer);if(raf!==null)cancelAnimationFrame(raf);raf=null;last=null;acc=0}
  function dispose(){
    if(dead)return;dead=true;cancel();ro.disconnect();mo.disconnect();silence();
    document.removeEventListener('visibilitychange',visibility);
  }
  function visibility(){last=null;if(document.hidden)g.hide?.()}
  function paint(){
    if(dead||!cv.isConnected)return;
    const w=Math.round(cv.getBoundingClientRect().width*(window.devicePixelRatio||1));if(!w)return;
    if(cv.width!==w||cv.height!==w)cv.width=cv.height=w;
    c.setTransform(w/800,0,0,w/800,0,0);c.clearRect(0,0,800,800);g.draw(c);
  }
  function frame(now){
    raf=null;if(dead||!host.isConnected)return;
    if(!document.hidden){
      acc+=last==null?0:clamp((now-last)/1000,0,.08);last=now;
      while(acc>=1/120){acc-=1/120;if(!g.step(1/120)){last=null;acc=0;paint();return}}
      paint();
    }
    run();
  }
  function run(){if(!dead&&raf===null)raf=requestAnimationFrame(frame)}
  function point(e){const r=cv.getBoundingClientRect();return [(e.clientX-r.left)*800/r.width,(e.clientY-r.top)*800/r.height]}
  const g=active={level,cv,extra,actions,button,dispose,paint,run,cancel,tone,point,
    say:text=>note.textContent=text,
    later(fn){clearTimeout(timer);timer=setTimeout(()=>{if(!dead&&host.isConnected)fn()},300)},
    cell(n,fn){cv.onclick=e=>{const [x,y]=point(e);if(!dead&&x>=0&&y>=0&&x<800&&y<800)fn(Math.floor(y*n/800)*n+Math.floor(x*n/800))}},
    dot(x,y,r,color,ring=false){c.beginPath();c.arc(x,y,r,0,Math.PI*2);if(ring){c.lineWidth=7;c.strokeStyle=color;c.stroke()}else{c.fillStyle=color;c.fill()}},
    highlight(x,y,color='#ffd86a99'){c.fillStyle=color;c.fillRect(x-50,y-50,100,100)},
    grid(fn){for(let i=0;i<64;i++){
      const x=i%8,y=i>>3;c.fillStyle=(x+y)%2?'#867eaa':'#f2ebdf';c.fillRect(x*100,y*100,100,100);fn(i,x*100+50,y*100+50);
    }}
  };
  const ro=new ResizeObserver(()=>{
    const {width,height}=stage.getBoundingClientRect();if(width&&height)stage.style.setProperty('--side',Math.floor(Math.min(width,height))+'px');paint();
  }),mo=new MutationObserver(()=>{if(!host.isConnected)dispose()});
  mo.observe(document.documentElement,{childList:true,subtree:true});ro.observe(stage);
  document.addEventListener('visibilitychange',visibility);card[3](g);paint();return room;
};
const lines=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
const win=b=>lines.find(([i,j,k])=>b[i]&&b[i]===b[j]&&b[j]===b[k]);
function ticMove(b,level){
  const memo=new Map();
  function solve(mark,depth){
    const key=b.join('.')+mark;
    if(memo.has(key))return memo.get(key);
    let best=-Infinity,index;
    for(const i of [4,0,2,6,8,1,3,5,7])if(!b[i]){
      b[i]=mark;
      const score=win(b)?10-depth:b.every(Boolean)||depth>=[0,1,8][level]?0:-solve(mark==='O'?'X':'O',depth+1).best;
      b[i]='';if(score>best){best=score;index=i}
    }
    const answer={best,index};memo.set(key,answer);return answer;
  }
  return level?solve('O',0).index:pick(b.map((v,i)=>i).filter(i=>!b[i]));
}
function ttt(g){
  const b=Array(9).fill('');let line;
  g.say('Твой ход · X');
  g.cell(3,i=>{
    if(line||b[i])return;
    b[i]='X';if(!win(b)&&b.includes(''))b[ticMove(b,g.level)]='O';
    line=win(b);g.say(line?(b[line[0]]==='O'?'Лири победила':'Твоя победа!'):b.includes('')?'Твой ход · X':'Ничья · ещё раз?');
    g.tone(line?740:380);g.paint();
  });
  g.draw=c=>{
    const q=800/3;
    b.forEach((v,i)=>{
      const x=i%3*q,y=Math.floor(i/3)*q;
      c.fillStyle=line?.includes(i)?'#ffdc90':'#ebe7fa';c.fillRect(x+4,y+4,q-8,q-8);
      c.font='bold 174px system-ui';c.textAlign='center';c.textBaseline='middle';c.fillStyle=v==='X'?'#6547ba':'#157776';c.fillText(v,x+q/2,y+q/2+8);
    });
  };
}
// Signed men (+1 player, -1 Liry), kings have magnitude two. Captured
// pieces block diagonals until the whole turn is complete.
function turns(board,side){
  const jumps=[],quiet=[];
  function visit(b,from,path,taken){
    const p=b[from],king=Math.abs(p)===2;let continued=false;
    for(const dx of [-1,1])for(const dy of [-1,1]){
      let victim=-1;
      for(let d=1;d<=7;d++){
        const x=from%8+dx*d,y=(from>>3)+dy*d,to=y*8+x;
        if(x<0||x>7||y<0||y>7)break;
        if(b[to]){
          if(victim>=0||side*b[to]>0||taken.includes(to))break;
          victim=to;continue;
        }
        const next=b.slice();next[from]=0;next[to]=y===(side>0?0:7)?2*side:p;
        const steps=path.concat({from,to,b:next});
        if(victim>=0){continued=true;visit(next,to,steps,taken.concat(victim))}
        else if(!path.length&&(king||dy===-side))quiet.push({steps,b:next,taken});
        if(!king)break;
      }
    }
    if(!continued&&taken.length){const end=b.slice();taken.forEach(i=>end[i]=0);jumps.push({steps:path,b:end,taken})}
  }
  board.forEach((v,i)=>{if(v*side>0)visit(board,i,[],[])});return jumps.length?jumps:quiet;
}
function draughtAI(options,level){
  if(!level)return pick(options);
  let budget=3500;
  function value(b,side,d,a,z){
    if(!d||--budget<0)return side*b.reduce((s,p,i)=>s+(Math.abs(p)===2?p*160:p*100+(p>0?7-(i>>3):p<0?-(i>>3):0)),0);
    const list=turns(b,side);if(!list.length)return -10000-d;
    for(const m of list){a=Math.max(a,-value(m.b,-side,d-1,-z,-a));if(a>=z)break}
    return a;
  }
  let best=-Infinity,choice;
  for(const m of options){const v=-value(m.b,1,level===1?1:4,-Infinity,-best);if(v>best){choice=m;best=v}}
  return choice;
}
function checkers(g){
  let b=Array.from({length:64},(_,i)=>(i+(i>>3))%2?(i<24?-1:i>=40?1:0):0);
  let list,selected=-1,index=0,locked=false;
  const seen=new Map();
  function begin(side){
    list=turns(b,side);selected=-1;index=0;locked=true;g.paint();
    if(!list.length)return g.say(side===1?'Лири победила · нет ходов':'Твоя победа!');
    const key=b.join(',')+':'+side;seen.set(key,(seen.get(key)||0)+1);
    if(seen.get(key)>=3)return g.say('Ничья · повторение позиции');
    if(side===1){locked=false;g.say(list[0].taken.length?'Взятие обязательно':'Твой ход · белые');return}
    g.say('Лири думает…');g.later(()=>{
      const m=draughtAI(list,g.level);
      function animate(){b=m.steps[index++].b;g.tone(280);g.paint();if(index<m.steps.length)g.later(animate);else{b=m.b;begin(1)}}
      animate();
    });
  }
  g.cell(8,i=>{
    if(locked)return;
    const matches=list.filter(m=>m.steps[index].from===selected&&m.steps[index].to===i);
    if(!matches.length){if(!index)selected=b[i]>0?i:-1;g.paint();return}
    const m=matches[0];g.tone();
    if(index+1===m.steps.length){b=m.b;begin(-1);return}
    b=m.steps[index++].b;selected=i;list=matches;g.say('Продолжай взятие этой шашкой');g.paint();
  });
  g.draw=()=>g.grid((i,x,y)=>{
    if(selected===i)g.highlight(x,y);
    if(b[i]){
      g.dot(x,y,40,'#453858');g.dot(x,y-4,36,b[i]>0?'#fffaea':'#292442');
      g.dot(x,y-4,25,Math.abs(b[i])===2?'#f8b43a':'#958bab',true);
      if(Math.abs(b[i])===2)g.dot(x,y-4,12,'#f8b43a');
    }
    if(!locked&&list.some(m=>m.steps[index].from===selected&&m.steps[index].to===i))g.dot(x,y,15,'#baf6d8');
  });
  begin(1);
}
function pongStep(p,dt,level){
  // Track only incoming balls, with a reaction delay after each return.
  p.wait=Math.max(0,(p.wait||0)-dt);
  const speed=(p.vy<0&&!p.wait?[190,310,440][level]:0)*dt;
  p.ai=clamp(p.ai+clamp(p.x-p.ai,-speed,speed),95,705);
  p.x+=p.vx*dt;p.y+=p.vy*dt;
  if(p.x<15||p.x>785){p.x=clamp(p.x,15,785);p.vx*=-1}
  const up=p.vy<0,offset=p.x-(up?p.ai:p.player);
  if((up?p.y<=85&&p.y>=65:p.y>=715&&p.y<=735)&&Math.abs(offset)<=108){
    if(!up)p.wait=[.28,.18,.09][level];
    p.y=up?85:715;p.vy=(up?1:-1)*Math.min(900,Math.abs(p.vy)*1.055);
    p.vx=clamp(offset*5+p.vx*.25,-620,620);return 'hit';
  }
  if(p.y<0||p.y>800)return p.y<0?'player':'ai';
}
function pong(g){
  const p={x:400,y:400,ai:400,player:400},score={player:0,ai:0};let mode='serve';
  const control=button('Подача',()=>{
    if(mode==='live')return pause();
    if(mode==='serve'){p.vx=pick([-240,240]);p.vy=-[360,445,530][g.level]}
    mode='live';control.textContent='Пауза';say('Веди пальцем по полю');g.run();g.tone();
  });
  function say(s){g.say(`Ты ${score.player} : ${score.ai} Лири · ${s}`)}
  function pause(){if(mode==='live'){mode='paused';g.cancel();control.textContent='Продолжить';say('Пауза')}}
  g.hide=pause;g.actions.prepend(control);say('До 5 очков');
  g.cv.onpointerdown=e=>{g.cv.setPointerCapture?.(e.pointerId);g.cv.onpointermove(e)};
  g.cv.onpointermove=e=>{if(mode==='live'||mode==='serve'){p.player=clamp(g.point(e)[0],95,705);g.paint()}};
  g.step=dt=>{
    const event=pongStep(p,dt,g.level);
    if(event==='hit')g.tone(320);
    else if(event){
      const done=++score[event]===5;mode=done?'over':'serve';control.disabled=done;control.textContent=done?'Финиш':'Подача';
      say(done?(event==='ai'?'Лири победила':'Твоя победа!'):(event==='ai'?'Очко Лири':'Отлично!'));
      p.x=p.y=p.ai=400;g.tone(event==='ai'?180:700);return false;
    }
    return true;
  };
  g.draw=c=>{
    c.fillStyle='#25223f';c.fillRect(0,0,800,800);c.fillStyle='#635b86';
    for(let i=0;i<800;i+=40)c.fillRect(i,398,22,4);
    c.fillStyle='#ffae9d';c.fillRect(p.ai-95,50,190,20);
    c.fillStyle='#74ebd9';c.fillRect(p.player-95,730,190,20);g.dot(p.x,p.y,15,'#fff1ae');
  };
}
const pockets=[32,400,768].flatMap(x=>[32,768].map(y=>[x,y]));
const ball=(x,y,color)=>({x,y,color,vx:0,vy:0});
function poolStep(balls,dt){
  for(const a of balls){
    if(a.out)continue;
    a.x+=a.vx*dt;a.y+=a.vy*dt;
    if(pockets.some(([x,y])=>Math.hypot(a.x-x,a.y-y)<36)){a.out=true;a.vx=a.vy=0;continue}
    for(const k of ['x','y']){
      const v='v'+k;
      if(a[k]<52||a[k]>748){a[k]=clamp(a[k],52,748);a[v]=(a[k]===52?1:-1)*Math.abs(a[v])*.88}
      a[v]*=Math.exp(-1.55*dt);
    }
    if(Math.hypot(a.vx,a.vy)<9)a.vx=a.vy=0;
  }
  // Separate overlaps and exchange normal velocities only while approaching.
  for(let i=0;i<balls.length;i++)for(let j=i+1;j<balls.length;j++){
    const a=balls[i],b=balls[j];if(a.out||b.out)continue;
    const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);if(d>=40)continue;
    const nx=d?dx/d:1,ny=d?dy/d:0,shift=(40-d)/2;
    a.x-=nx*shift;a.y-=ny*shift;b.x+=nx*shift;b.y+=ny*shift;
    const impulse=Math.max(0,(a.vx-b.vx)*nx+(a.vy-b.vy)*ny)*.995;
    a.vx-=nx*impulse;a.vy-=ny*impulse;b.vx+=nx*impulse;b.vy+=ny*impulse;
  }
  return balls.some(a=>a.vx||a.vy);
}
function respawn(balls){
  for(let y=600;y>=100;y-=50)for(let x=400;x<=700;x+=50){
    if(balls.every(b=>b.out||Math.hypot(x-b.x,y-b.y)>42)){
      Object.assign(balls[0],{x,y,out:false,vx:0,vy:0});return;
    }
  }
}
function pool(g){
  const cue=ball(400,600,'#fffef4'),balls=[cue],scores=[0,0];
  ['#ffad48','#a895ff','#f16b82','#72dcff','#f9e46a'].forEach((color,i)=>balls.push(ball([400,379,421,358,442][i],[300,263,263,226,226][i],color)));
  let turn=0,busy=false,drag=null,angle=0,power=0,before=0;
  const count=()=>balls.slice(1).filter(b=>b.out).length;
  const say=s=>g.say(`Ты ${scores[0]} : ${scores[1]} Лири · ${s}`);
  function shoot(){
    busy=true;before=count();cue.vx=Math.cos(angle)*power*1900;cue.vy=Math.sin(angle)*power*1900;
    say(turn?'Лири бьёт':'Удар!');g.tone(220);g.run();
  }
  function aimAI(){
    let best=-Infinity;
    for(const b of balls.slice(1))if(!b.out)for(const [x,y] of pockets){
      const a=Math.atan2(y-b.y,x-b.x),dx=b.x-40*Math.cos(a)-cue.x,dy=b.y-40*Math.sin(a)-cue.y;
      const dir=Math.atan2(dy,dx),distance=Math.hypot(dx,dy)+Math.hypot(x-b.x,y-b.y);
      const quality=Math.cos(a-dir)-distance/2500;
      if(quality>best){best=quality;angle=dir;power=clamp(distance/1100+.2,.52,1)}
    }
    angle+=(Math.random()-.5)*[.46,.16,.035][g.level];shoot();
  }
  g.step=dt=>{
    if(poolStep(balls,dt))return true;
    busy=false;const scratch=cue.out,gain=count()-before;
    if(scratch)respawn(balls);
    scores[scratch?1-turn:turn]+=gain;
    if(count()===balls.length-1){busy=true;say((scratch?'Биток в лузе · ':'')+(scores[0]>scores[1]?'Твоя победа!':'Лири победила'));g.tone(700);return false}
    if(!gain||scratch)turn=1-turn;
    say((scratch?'Биток в лузе · ':gain?'В лузе! ':'')+(turn?'Лири целится…':'Твой удар'));
    if(turn)g.later(aimAI);return false;
  };
  say('Потяни назад и отпусти для удара');
  const cv=g.cv;
  cv.onpointerdown=e=>{
    if(turn||busy||drag)return;
    cv.setPointerCapture?.(e.pointerId);drag={id:e.pointerId,pos:g.point(e)};power=0;
  };
  cv.onpointermove=e=>{
    if(!drag||e.pointerId!==drag.id)return;
    const [x,y]=g.point(e),dx=drag.pos[0]-x,dy=drag.pos[1]-y;
    angle=Math.atan2(dy,dx);power=Math.min(1,Math.hypot(dx,dy)/300);say('Сила '+Math.round(power*100)+'%');g.paint();
  };
  cv.onpointercancel=()=>{drag=null;power=0;g.paint();say('Твой удар')};
  cv.onpointerup=e=>{
    if(!drag||drag.id!==e.pointerId)return;
    cv.onpointermove(e);drag=null;if(power>.035)shoot();else cv.onpointercancel();
  };
  g.draw=c=>{
    c.fillStyle='#654436';c.fillRect(0,0,800,800);c.fillStyle='#196755';c.fillRect(32,32,736,736);
    for(const [x,y] of pockets)g.dot(x,y,36,'#10242a');
    if(drag)for(let d=36;d<36+power*390;d+=18)g.dot(cue.x+Math.cos(angle)*d,cue.y+Math.sin(angle)*d,4,'#ffefbf');
    for(const b of balls)if(!b.out){g.dot(b.x,b.y+4,21,'#102a3444');g.dot(b.x,b.y,20,b.color);g.dot(b.x-6,b.y-7,6,'#ffffff99')}
  };
}
O.arcadeRules={turns,draughtAI,ticMove,win,pongStep,poolStep,respawn,ball};
})();
